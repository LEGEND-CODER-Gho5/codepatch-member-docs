"use server";

import { randomUUID } from "node:crypto";
import { GUEST_LINK_DAYS, isInterviewStage } from "@/lib/portal";
import { sql } from "@/lib/server/db";
import { guestTokenFor, interviewRoomKey, resolveGuestToken } from "@/lib/server/interview";
import { createJitsiSession } from "@/lib/server/jitsi";
import { getPortalMemberActor, portalAudit, throttle } from "@/lib/server/portal";
import type { Queryable } from "@/lib/server/db";
import type { ActionResult } from "@/lib/types";
import { ActionError, fail, handleActionError, UNAUTHORIZED } from "./shared";
import { inPortalTransaction, line, uuid } from "./portal-shared";

/*
 * Interviews happen on the platform. Any member can open the room, join it, end
 * it, and create or revoke the candidate's guest link. The candidate joins from
 * the link without an account and is never a moderator.
 */

async function lockInterview(tx: Queryable, id: string): Promise<{ id: string; candidate_name: string; stage: string; interview_open: boolean }> {
  const [row] = await tx.query<{ id: string; candidate_name: string; stage: string; interview_open: boolean }>(
    "SELECT id, candidate_name, stage, interview_open FROM portal_referrals WHERE id = $1 FOR UPDATE",
    [id],
  );
  if (!row) throw new ActionError("That referral could not be found.", "not_found");
  if (!isInterviewStage(row.stage)) throw new ActionError("Interviews are only for candidates who are still in the hiring process.", "conflict");
  return row;
}

async function logEvent(tx: Queryable, actorId: string, actorName: string, referralId: string, body: string) {
  await tx.query(
    "INSERT INTO portal_referral_events (referral_id, kind, actor_type, actor_id, actor_name, body) VALUES ($1, 'interview', 'member', $2, $3, $4)",
    [referralId, actorId, actorName, body],
  );
}

/** A member entering the room opens it, so a waiting candidate is let in. */
export async function openInterviewAction(input: { referralId: string }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalMemberActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "interview.run", 120, 3600);
    const id = uuid(input?.referralId, "referral");
    await inPortalTransaction(async (tx) => {
      const row = await lockInterview(tx, id);
      if (row.interview_open) return;
      await tx.query("UPDATE portal_referrals SET interview_open = true, updated_at = now() WHERE id = $1", [id]);
      await logEvent(tx, actor.memberId, actor.name, id, `${actor.name} opened the interview room`);
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "openInterview");
  }
}

export async function endInterviewAction(input: { referralId: string }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalMemberActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "interview.run", 120, 3600);
    const id = uuid(input?.referralId, "referral");
    await inPortalTransaction(async (tx) => {
      const [row] = await tx.query<{ interview_open: boolean }>("SELECT interview_open FROM portal_referrals WHERE id = $1 FOR UPDATE", [id]);
      if (!row) throw new ActionError("That referral could not be found.", "not_found");
      if (!row.interview_open) return;
      await tx.query("UPDATE portal_referrals SET interview_open = false, updated_at = now() WHERE id = $1", [id]);
      await logEvent(tx, actor.memberId, actor.name, id, `${actor.name} closed the interview room`);
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "endInterview");
  }
}

/** Makes a fresh guest link (any older one stops working) that is good for two weeks. Returns its path. */
export async function createGuestLinkAction(input: { referralId: string }): Promise<ActionResult<{ path: string }>> {
  try {
    const actor = await getPortalMemberActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "interview.link", 30, 3600);
    const id = uuid(input?.referralId, "referral");
    const path = await inPortalTransaction(async (tx) => {
      const row = await lockInterview(tx, id);
      const [saved] = await tx.query<{ guest_link_version: number }>(
        `UPDATE portal_referrals
            SET guest_link_version = guest_link_version + 1, guest_link_expires_at = now() + make_interval(days => $2), updated_at = now()
          WHERE id = $1 RETURNING guest_link_version`,
        [id, GUEST_LINK_DAYS],
      );
      await logEvent(tx, actor.memberId, actor.name, id, `${actor.name} created a guest interview link`);
      await portalAudit(tx, actor, {
        action: "created",
        entityType: "portal_referral",
        recordId: id,
        summary: `Created a guest interview link for ${row.candidate_name}`,
        next: { guestLink: true },
      });
      return `/interview/${guestTokenFor(id, Number(saved.guest_link_version))}`;
    });
    return { ok: true, data: { path } };
  } catch (error) {
    return handleActionError(error, "createGuestLink");
  }
}

export async function revokeGuestLinkAction(input: { referralId: string }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalMemberActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "interview.link", 30, 3600);
    const id = uuid(input?.referralId, "referral");
    await inPortalTransaction(async (tx) => {
      const [row] = await tx.query<{ candidate_name: string }>("SELECT candidate_name FROM portal_referrals WHERE id = $1 FOR UPDATE", [id]);
      if (!row) throw new ActionError("That referral could not be found.", "not_found");
      await tx.query(
        "UPDATE portal_referrals SET guest_link_version = guest_link_version + 1, guest_link_expires_at = NULL, interview_open = false, updated_at = now() WHERE id = $1",
        [id],
      );
      await logEvent(tx, actor.memberId, actor.name, id, `${actor.name} revoked the guest interview link`);
      await portalAudit(tx, actor, {
        action: "edited",
        entityType: "portal_referral",
        recordId: id,
        summary: `Revoked the guest interview link for ${row.candidate_name}`,
        next: { guestLink: false },
      });
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "revokeGuestLink");
  }
}

export type GuestSession = { domain: string; scriptUrl: string; roomName: string; jwt: string | null; displayName: string };

/**
 * The candidate's entry point. No account: the signed link is the credential. The
 * candidate waits until a member has opened the room, then receives a room-bound
 * session as a non-moderator. Attempts are capped per interview.
 */
export async function guestInterviewSessionAction(input: { token: string; name: string }): Promise<ActionResult<{ status: "waiting" } | { status: "ready"; session: GuestSession }>> {
  try {
    const state = await resolveGuestToken(input?.token);
    if (!state) return fail("This interview link has expired or isn't valid. Ask your contact for a new one.", "not_found");
    const name = line(input?.name, 60, "Your name", true);
    const key = `guest:${state.id}`;
    const [recent] = await sql<{ n: number }>("SELECT count(*)::int AS n FROM portal_rate_events WHERE actor_key = $1 AND bucket = 'interview.guest' AND created_at > now() - interval '10 minutes'", [key]);
    if ((recent?.n ?? 0) >= 200) return fail("Too many attempts. Please wait a few minutes and try again.", "invalid");
    await sql("INSERT INTO portal_rate_events (actor_key, bucket) VALUES ($1, 'interview.guest')", [key]);
    if (!state.open) return { ok: true, data: { status: "waiting" } };
    const session = createJitsiSession(interviewRoomKey(state.id), { id: `guest-${randomUUID()}`, name, moderator: false });
    return {
      ok: true,
      data: { status: "ready", session: { domain: session.domain, scriptUrl: session.scriptUrl, roomName: session.roomName, jwt: session.jwt, displayName: session.displayName } },
    };
  } catch (error) {
    return handleActionError(error, "guestInterviewSession");
  }
}
