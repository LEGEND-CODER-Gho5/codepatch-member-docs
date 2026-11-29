/**
 * Member portal (/live): constants, types, and the pure permission rules.
 *
 * This file must stay free of imports (like migrations.ts) so `npm run
 * test:portal` can load it directly with Node.js. Every rule that decides who
 * may see or change something lives here, and the server actions call these
 * same functions after resolving the actor from the session, never from
 * anything the browser sends.
 */

/* --------------------------------- Actors --------------------------------- */

/** "lead" is a legacy value: leads and members have identical permissions. Only the President differs. */
export type PortalRole = "member" | "lead" | "president";

/** Who is acting, resolved on the server from the session cookies. */
export type PortalActor = {
  /** "member" for anyone signed in with a personal password; "admin" for the administrator alone. */
  type: "member" | "admin";
  /** The member's id; null for the administrator without a member session. */
  memberId: string | null;
  name: string;
  /** The portal role stored for the member (the administrator counts as a lead). */
  role: PortalRole;
  /** Every signed-in member (and the administrator): may manage tasks, hiring, announcements, and meetings. */
  isLead: boolean;
  /** The one President: highest portal permissions (sees every department, runs any meeting, erases candidate data, opens positions). */
  isPresident: boolean;
  isAdmin: boolean;
  /** Main plus other departments of the member. */
  departmentIds: readonly string[];
};

/* ---------------------------------- Tasks --------------------------------- */

export const TASK_STATUSES = ["todo", "in_progress", "done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_STATUS_LABELS: Record<TaskStatus, string> = { todo: "To do", in_progress: "In progress", done: "Done" };

export const TASK_PRIORITIES = ["low", "normal", "high"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = { low: "Low", normal: "Normal", high: "High" };

/* -------------------------------- Hiring ---------------------------------- */

export const REFERRAL_STAGES = ["referred", "screening", "interview", "offer", "hired", "declined", "withdrawn"] as const;
export type ReferralStage = (typeof REFERRAL_STAGES)[number];
export const STAGE_LABELS: Record<ReferralStage, string> = {
  referred: "Referred",
  screening: "Screening",
  interview: "Interview",
  offer: "Offer",
  hired: "Hired",
  declined: "Not moving forward",
  withdrawn: "Withdrawn",
};
/** Stages that are still in progress, in pipeline order. */
export const ACTIVE_STAGES: readonly ReferralStage[] = ["referred", "screening", "interview", "offer"];

const TRANSITIONS: Record<ReferralStage, readonly ReferralStage[]> = {
  referred: ["screening", "declined", "withdrawn"],
  screening: ["interview", "referred", "declined", "withdrawn"],
  interview: ["offer", "screening", "declined", "withdrawn"],
  offer: ["hired", "interview", "declined", "withdrawn"],
  hired: [],
  declined: ["screening"],
  withdrawn: ["screening"],
};

export function allowedStages(from: ReferralStage): readonly ReferralStage[] {
  return TRANSITIONS[from] ?? [];
}

export function canTransition(from: ReferralStage, to: ReferralStage): boolean {
  return allowedStages(from).includes(to);
}

export const ONBOARDING_CHECKLIST = [
  { key: "welcome", label: "Welcome message sent" },
  { key: "account", label: "Member account created by the administrator" },
  { key: "policies", label: "Policies and procedures accepted" },
  { key: "department", label: "Introduced to their department lead" },
  { key: "buddy", label: "Buddy assigned" },
  { key: "first_task", label: "First task assigned" },
] as const;
export type ChecklistKey = (typeof ONBOARDING_CHECKLIST)[number]["key"];
export const CHECKLIST_KEYS: readonly string[] = ONBOARDING_CHECKLIST.map((item) => item.key);

type ReferralLike = { referrerId: string | null };

/**
 * Who may work a referral (move it, add notes, assign it, see the candidate's
 * contact details). Leads and the administrator, but never a lead on their own
 * referral: a second lead (or the administrator) has to decide.
 */
export function canManageReferral(actor: Pick<PortalActor, "isLead" | "isAdmin" | "memberId">, referral: ReferralLike): boolean {
  if (!actor.isLead) return false;
  if (actor.isAdmin && actor.memberId === null) return true;
  return !(actor.memberId !== null && referral.referrerId === actor.memberId);
}

/** The referrer sees their own referrals (name and stage only); leads see all. */
export function canViewReferral(actor: Pick<PortalActor, "isLead" | "memberId">, referral: ReferralLike): boolean {
  return actor.isLead || (actor.memberId !== null && referral.referrerId === actor.memberId);
}

/* -------------------------------- Meetings -------------------------------- */

export const MEETING_KINDS = ["meeting", "event", "workshop", "social"] as const;
export type MeetingKind = (typeof MEETING_KINDS)[number];
export const MEETING_KIND_LABELS: Record<MeetingKind, string> = {
  meeting: "Meeting",
  event: "Event",
  workshop: "Workshop",
  social: "Social",
};

export const MEETING_STATUSES = ["scheduled", "live", "ended", "cancelled"] as const;
export type MeetingStatus = (typeof MEETING_STATUSES)[number];

export const RSVP_RESPONSES = ["going", "maybe", "no"] as const;
export type RsvpResponse = (typeof RSVP_RESPONSES)[number];
export const RSVP_LABELS: Record<RsvpResponse, string> = { going: "Going", maybe: "Maybe", no: "Can't make it" };

export const MAX_POLL_OPTIONS = 8;
export const MAX_AGENDA_ITEMS = 30;

/**
 * Meetings for one department are visible to that department's members, leads,
 * and the administrator; meetings with no department are visible to everyone.
 */
export function canSeeMeeting(
  actor: Pick<PortalActor, "isAdmin" | "isPresident" | "departmentIds">,
  meeting: { departmentId: string | null },
): boolean {
  return meeting.departmentId === null || actor.isAdmin || actor.isPresident || actor.departmentIds.includes(meeting.departmentId);
}

/** Only the President (and the administrator) act on everything; everyone else acts as a member. */
export function hasPresidentAccess(actor: Pick<PortalActor, "isAdmin" | "isPresident">): boolean {
  return actor.isAdmin || actor.isPresident;
}

/** Any signed-in member, any lead, or the administrator may schedule a meeting (and then hosts it). */
export function canCreateMeeting(actor: Pick<PortalActor, "isLead" | "memberId">): boolean {
  return actor.isLead || actor.memberId !== null;
}

/** The President may pick any department; everyone else only their own (or "everyone"). */
export function canUseMeetingDepartment(actor: Pick<PortalActor, "isAdmin" | "isPresident" | "departmentIds">, departmentId: string | null): boolean {
  return departmentId === null || actor.isAdmin || actor.isPresident || actor.departmentIds.includes(departmentId);
}

/** The host, the President, or the administrator runs a live meeting. */
export function canRunMeeting(actor: Pick<PortalActor, "isAdmin" | "isPresident" | "memberId">, meeting: { hostId: string | null }): boolean {
  return actor.isAdmin || actor.isPresident || (actor.memberId !== null && meeting.hostId === actor.memberId);
}

/** Members join or leave only a meeting that is live and that they may see. */
export function canJoinMeeting(
  actor: Pick<PortalActor, "isAdmin" | "isPresident" | "departmentIds" | "memberId">,
  meeting: { departmentId: string | null; status: string },
): boolean {
  return actor.memberId !== null && meeting.status === "live" && canSeeMeeting(actor, meeting);
}

/* ------------------------------ Text and links ----------------------------- */

/**
 * A video-call or location link: https only, no embedded credentials, no
 * localhost or raw IP addresses, at most 500 characters. Returns the normalized
 * address, "" for an empty value, or null when the value is not acceptable.
 */
export function cleanJoinUrl(value: unknown): string | "" | null {
  if (value === null || value === undefined) return "";
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (text === "") return "";
  if (text.length > 500 || /[\u0000-\u001F\u007F\s]/.test(text)) return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (!host.includes(".") || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return null;
  }
  // Raw IPv4 / IPv6 addresses are never meeting links.
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith("[")) return null;
  return url.toString();
}

export function pollResults(optionCount: number, votes: readonly number[]): number[] {
  const counts = Array.from({ length: optionCount }, () => 0);
  for (const vote of votes) if (Number.isInteger(vote) && vote >= 0 && vote < optionCount) counts[vote] += 1;
  return counts;
}

/** Minutes left in an agenda item (negative once it runs over). */
export function agendaRemainingSeconds(startedAtMs: number, plannedMinutes: number, nowMs: number): number {
  return Math.round(plannedMinutes * 60 - (nowMs - startedAtMs) / 1000);
}

/* -------------------------------- Interviews -------------------------------- */

/** An interview room can be opened while the candidate is still in the process. */
export function isInterviewStage(stage: string): boolean {
  return (ACTIVE_STAGES as readonly string[]).includes(stage);
}

export const GUEST_LINK_DAYS = 14;

/** "<referral id>.<link version>.<32 hex signature>". Returns null for anything else. */
export function parseGuestToken(value: unknown): { id: string; version: number; tag: string } | null {
  if (typeof value !== "string") return null;
  const match = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([1-9]\d{0,5})\.([0-9a-f]{32})$/.exec(value);
  return match ? { id: match[1], version: Number(match[2]), tag: match[3] } : null;
}
