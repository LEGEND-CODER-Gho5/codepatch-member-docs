import "server-only";
import { timingSafeEqual } from "node:crypto";
import { isInterviewStage, parseGuestToken } from "@/lib/portal";
import { sqlOne } from "./db";
import { hmacTag } from "./jitsi";

/*
 * Interview rooms and guest links.
 *
 * Every referral has one interview room (a Jitsi room named from the referral id).
 * Members join from the portal. A candidate joins from a guest link with no account:
 *   /interview/<referral id>.<link version>.<signature>
 * The signature is an HMAC under the server's room secret, so a link can't be forged
 * or guessed, and nothing secret is stored. A link works only while the referral's
 * stored version matches, its expiry hasn't passed, and the candidate is still in the
 * process. Revoking a link bumps the version and clears the expiry.
 */

export type InterviewState = {
  id: string;
  candidateName: string;
  stage: string;
  open: boolean;
  linkVersion: number;
  linkActive: boolean;
  linkExpiresAt: string | null;
  erased: boolean;
};

/** The room key handed to the video layer. Never the bare referral id. */
export const interviewRoomKey = (referralId: string) => `interview:${referralId}`;

export function guestTokenFor(referralId: string, version: number): string {
  return `${referralId}.${version}.${hmacTag(`interview-guest:${referralId}:${version}`)}`;
}

export async function loadInterview(id: string): Promise<InterviewState | null> {
  const row = await sqlOne<{
    id: string;
    candidate_name: string;
    stage: string;
    interview_open: boolean;
    guest_link_version: number;
    guest_link_expires_at: Date | string | null;
    link_active: boolean;
    erased_at: Date | string | null;
  }>(
    `SELECT id, candidate_name, stage, interview_open, guest_link_version, guest_link_expires_at, erased_at,
            (guest_link_expires_at IS NOT NULL AND guest_link_expires_at > now()) AS link_active
       FROM portal_referrals WHERE id = $1`,
    [id],
  );
  if (!row) return null;
  return {
    id: row.id,
    candidateName: row.candidate_name,
    stage: row.stage,
    open: row.interview_open === true,
    linkVersion: Number(row.guest_link_version),
    linkActive: row.link_active === true && Number(row.guest_link_version) > 0,
    linkExpiresAt: row.guest_link_expires_at ? new Date(row.guest_link_expires_at).toISOString() : null,
    erased: row.erased_at !== null,
  };
}

/** The referral a guest link opens, or null when the link is forged, revoked, expired, or the interview is over. */
export async function resolveGuestToken(token: unknown): Promise<InterviewState | null> {
  const parsed = parseGuestToken(token);
  if (!parsed) return null;
  const expected = hmacTag(`interview-guest:${parsed.id}:${parsed.version}`);
  const a = Buffer.from(parsed.tag);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const state = await loadInterview(parsed.id);
  if (!state || state.linkVersion !== parsed.version || !state.linkActive || !isInterviewStage(state.stage)) return null;
  return state;
}
