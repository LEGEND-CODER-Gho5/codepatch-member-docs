"use server";

import {
  canCreateMeeting,
  canJoinMeeting,
  canRunMeeting,
  canUseMeetingDepartment,
  canSeeMeeting,
  cleanJoinUrl,
  MAX_AGENDA_ITEMS,
  MAX_POLL_OPTIONS,
  MEETING_KINDS,
  RSVP_RESPONSES,
  TASK_PRIORITIES,
  type PortalActor,
} from "@/lib/portal";
import type { Queryable } from "@/lib/server/db";
import { getPortalMemberActor, getPortalActionActor, portalAudit, throttle } from "@/lib/server/portal";
import type { ActionResult } from "@/lib/types";
import { ActionError, handleActionError, UNAUTHORIZED } from "./shared";
import {
  activeMemberIds,
  dateOrNull,
  idList,
  inPortalTransaction,
  line,
  localDateTime,
  longText,
  oneOf,
  optionalUuid,
  notifyMembers,
  uuid,
} from "./portal-shared";

type MeetingRow = {
  id: string;
  title: string;
  status: "scheduled" | "live" | "ended" | "cancelled";
  department_id: string | null;
  host_id: string | null;
  notes_version: number;
  current_agenda_id: string | null;
};

/** Loads and locks a meeting the actor is allowed to see; anything else "does not exist". */
async function loadMeeting(tx: Queryable, actor: PortalActor, id: string): Promise<MeetingRow> {
  const [row] = await tx.query<MeetingRow>(
    "SELECT id, title, status, department_id, host_id, notes_version, current_agenda_id FROM portal_meetings WHERE id = $1 FOR UPDATE",
    [id],
  );
  if (!row || !canSeeMeeting(actor, { departmentId: row.department_id })) throw new ActionError("That meeting could not be found.", "not_found");
  return row;
}

function mustRun(actor: PortalActor, meeting: MeetingRow) {
  if (!canRunMeeting(actor, { hostId: meeting.host_id })) throw new ActionError("Only the host or the President can do that.", "unauthorized");
}

/* --------------------------------- Scheduling --------------------------------- */

export type MeetingInput = {
  title: string;
  kind?: string;
  description?: string;
  departmentId?: string | null;
  location?: string;
  joinUrl?: string;
  startsAt: string;
  durationMinutes?: number | string;
  hostId?: string | null;
  agenda?: { title: string; minutes?: number | string }[];
};

function parseAgenda(value: unknown): { title: string; minutes: number }[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > MAX_AGENDA_ITEMS) throw new ActionError(`An agenda can have at most ${MAX_AGENDA_ITEMS} items.`, "invalid");
  return value
    .map((entry) => {
      const title = line((entry as { title?: unknown })?.title, 200, "Agenda item");
      const minutes = Number((entry as { minutes?: unknown })?.minutes ?? 5);
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > 240) throw new ActionError("Agenda minutes must be a whole number from 1 to 240.", "invalid");
      return { title, minutes };
    })
    .filter((entry) => entry.title !== "");
}

function parseMeeting(input: MeetingInput) {
  const title = line(input?.title, 160, "Title", true);
  const kind = oneOf(input?.kind ?? "meeting", MEETING_KINDS, "type");
  const description = longText(input?.description, 3000, "Description");
  const departmentId = optionalUuid(input?.departmentId, "department");
  const location = line(input?.location, 200, "Location");
  // The built-in video room is automatic; an outside link is only kept for older meetings that already have one.
  const joinUrl = input?.joinUrl === undefined ? undefined : cleanJoinUrl(input.joinUrl);
  if (joinUrl === null) throw new ActionError("The call link must be a secure https:// web address.", "invalid");
  const startsAt = localDateTime(input?.startsAt, "Start time");
  const duration = Number(input?.durationMinutes ?? 60);
  if (!Number.isInteger(duration) || duration < 5 || duration > 720) throw new ActionError("Length must be between 5 and 720 minutes.", "invalid");
  return { title, kind, description, departmentId, location, joinUrl, startsAt, duration, agenda: parseAgenda(input?.agenda), hostId: optionalUuid(input?.hostId, "host") };
}

async function resolveHost(tx: Queryable, actor: PortalActor, hostId: string | null): Promise<{ id: string | null; name: string }> {
  const id = hostId ?? actor.memberId;
  if (!id) return { id: null, name: actor.name };
  const [host] = await tx.query<{ full_name: string }>("SELECT full_name FROM members WHERE id = $1 AND status = 'active'", [id]);
  if (!host) throw new ActionError("Choose an active member as the host.", "invalid");
  return { id, name: host.full_name };
}

async function checkDepartment(tx: Queryable, departmentId: string | null) {
  if (!departmentId) return;
  const [row] = await tx.query("SELECT 1 FROM departments WHERE id = $1", [departmentId]);
  if (!row) throw new ActionError("That department could not be found.", "not_found");
}

export async function createMeetingAction(input: MeetingInput): Promise<ActionResult<{ meetingId: string }>> {
  try {
    const actor = await getPortalActionActor();
    if (!actor || !canCreateMeeting(actor)) return UNAUTHORIZED;
    await throttle(actor, "meeting.create", 30, 3600);
    const data = parseMeeting(input);
    if (!canUseMeetingDepartment(actor, data.departmentId)) throw new ActionError("You can only limit a meeting to your own department.", "unauthorized");
    const meetingId = await inPortalTransaction(async (tx) => {
      await checkDepartment(tx, data.departmentId);
      // Members always host their own meetings; only leads can name someone else.
      const host = await resolveHost(tx, actor, actor.isLead ? data.hostId : null);
      const [row] = await tx.query<{ id: string }>(
        `INSERT INTO portal_meetings (title, kind, description, department_id, location, join_url, starts_at, duration_minutes, host_id, host_name, created_by_name)
         VALUES ($1, $2, $3, $4::uuid, $5, $6, ($7::timestamp AT TIME ZONE 'America/New_York'), $8, $9::uuid, $10, $11) RETURNING id`,
        [data.title, data.kind, data.description, data.departmentId, data.location, data.joinUrl ?? "", data.startsAt, data.duration, host.id, host.name, actor.name],
      );
      for (const [index, item] of data.agenda.entries()) {
        await tx.query("INSERT INTO portal_meeting_agenda (meeting_id, position, title, minutes) VALUES ($1, $2, $3, $4)", [row.id, index, item.title, item.minutes]);
      }
      await portalAudit(tx, actor, {
        action: "created",
        entityType: "portal_meeting",
        recordId: row.id,
        summary: `Scheduled ${data.kind} "${data.title}"`,
        next: { title: data.title, kind: data.kind, startsAt: data.startsAt, host: host.name },
      });
      return row.id;
    });
    return { ok: true, data: { meetingId } };
  } catch (error) {
    return handleActionError(error, "createMeeting");
  }
}

export async function updateMeetingAction(input: MeetingInput & { meetingId: string }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalActionActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "meeting.write", 60, 3600);
    const meetingId = uuid(input?.meetingId, "meeting");
    const data = parseMeeting(input);
    await inPortalTransaction(async (tx) => {
      const meeting = await loadMeeting(tx, actor, meetingId);
      mustRun(actor, meeting);
      if (meeting.status !== "scheduled") throw new ActionError("Only a meeting that hasn't started can be edited.", "conflict");
      if (!canUseMeetingDepartment(actor, data.departmentId)) throw new ActionError("You can only limit a meeting to your own department.", "unauthorized");
      await checkDepartment(tx, data.departmentId);
      const host = await resolveHost(tx, actor, actor.isLead ? (data.hostId ?? meeting.host_id) : meeting.host_id);
      await tx.query(
        `UPDATE portal_meetings
            SET title = $2, kind = $3, description = $4, department_id = $5::uuid, location = $6, join_url = coalesce($7::text, join_url),
                starts_at = ($8::timestamp AT TIME ZONE 'America/New_York'), duration_minutes = $9, host_id = $10::uuid, host_name = $11, updated_at = now()
          WHERE id = $1`,
        [meetingId, data.title, data.kind, data.description, data.departmentId, data.location, data.joinUrl ?? null, data.startsAt, data.duration, host.id, host.name],
      );
      if (input.agenda !== undefined) {
        await tx.query("DELETE FROM portal_meeting_agenda WHERE meeting_id = $1", [meetingId]);
        for (const [index, item] of data.agenda.entries()) {
          await tx.query("INSERT INTO portal_meeting_agenda (meeting_id, position, title, minutes) VALUES ($1, $2, $3, $4)", [meetingId, index, item.title, item.minutes]);
        }
      }
      await portalAudit(tx, actor, {
        action: "edited",
        entityType: "portal_meeting",
        recordId: meetingId,
        summary: `Edited ${data.kind} "${data.title}"`,
        previous: { title: meeting.title },
        next: { title: data.title, startsAt: data.startsAt },
      });
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "updateMeeting");
  }
}

export async function cancelMeetingAction(input: { meetingId: string }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalActionActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "meeting.write", 60, 3600);
    const meetingId = uuid(input?.meetingId, "meeting");
    await inPortalTransaction(async (tx) => {
      const meeting = await loadMeeting(tx, actor, meetingId);
      mustRun(actor, meeting);
      if (meeting.status !== "scheduled") throw new ActionError("Only a meeting that hasn't started can be cancelled.", "conflict");
      await tx.query("UPDATE portal_meetings SET status = 'cancelled', updated_at = now() WHERE id = $1", [meetingId]);
      await portalAudit(tx, actor, {
        action: "deleted",
        entityType: "portal_meeting",
        recordId: meetingId,
        summary: `Cancelled "${meeting.title}"`,
        previous: { title: meeting.title },
      });
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "cancelMeeting");
  }
}

export async function rsvpAction(input: { meetingId: string; response: string | null }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalMemberActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "meeting.rsvp", 120, 3600);
    const meetingId = uuid(input?.meetingId, "meeting");
    const response = input?.response === null ? null : oneOf(input?.response, RSVP_RESPONSES, "answer");
    await inPortalTransaction(async (tx) => {
      const meeting = await loadMeeting(tx, actor, meetingId);
      if (meeting.status !== "scheduled" && meeting.status !== "live") throw new ActionError("This meeting is over.", "conflict");
      if (response === null) await tx.query("DELETE FROM portal_meeting_rsvps WHERE meeting_id = $1 AND member_id = $2", [meetingId, actor.memberId]);
      else {
        await tx.query(
          `INSERT INTO portal_meeting_rsvps (meeting_id, member_id, response) VALUES ($1, $2, $3)
           ON CONFLICT (meeting_id, member_id) DO UPDATE SET response = EXCLUDED.response, updated_at = now()`,
          [meetingId, actor.memberId, response],
        );
      }
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "rsvp");
  }
}

/* --------------------------------- Live room --------------------------------- */

export async function startMeetingAction(input: { meetingId: string }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalActionActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "meeting.run", 200, 3600);
    const meetingId = uuid(input?.meetingId, "meeting");
    await inPortalTransaction(async (tx) => {
      const meeting = await loadMeeting(tx, actor, meetingId);
      mustRun(actor, meeting);
      if (meeting.status !== "scheduled") throw new ActionError("This meeting has already started or ended.", "conflict");
      const [first] = await tx.query<{ id: string }>("SELECT id FROM portal_meeting_agenda WHERE meeting_id = $1 ORDER BY position, id LIMIT 1", [meetingId]);
      await tx.query(
        "UPDATE portal_meetings SET status = 'live', started_at = now(), current_agenda_id = $2::uuid, agenda_started_at = CASE WHEN $2::uuid IS NULL THEN NULL ELSE now() END, updated_at = now() WHERE id = $1",
        [meetingId, first?.id ?? null],
      );
      if (first) await tx.query("UPDATE portal_meeting_agenda SET status = 'current', started_at = now() WHERE id = $1", [first.id]);
      // The host is in the room from the start.
      if (actor.memberId) {
        await tx.query(
          "INSERT INTO portal_meeting_attendance (meeting_id, member_id) VALUES ($1, $2) ON CONFLICT (meeting_id, member_id) DO UPDATE SET left_at = NULL",
          [meetingId, actor.memberId],
        );
      }
      await portalAudit(tx, actor, {
        action: "edited",
        entityType: "portal_meeting",
        recordId: meetingId,
        summary: `Started "${meeting.title}"`,
        previous: { status: "scheduled" },
        next: { status: "live" },
      });
      // Tell everyone who may be in the room that it is open.
      const invited = await tx.query<{ id: string }>(
        `SELECT m.id FROM members m
          WHERE m.status = 'active' AND ($1::uuid IS NULL OR m.id <> $1::uuid)
            AND ($2::uuid IS NULL OR m.portal_role = 'president' OR m.department_id = $2::uuid
                 OR EXISTS (SELECT 1 FROM member_departments md WHERE md.member_id = m.id AND md.department_id = $2::uuid))`,
        [actor.memberId, meeting.department_id ?? null],
      );
      await notifyMembers(tx, invited.map((row) => row.id), { kind: "meeting", title: `${meeting.title} is live`, body: "Tap to join the room.", href: `/live/room/${meetingId}` });
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "startMeeting");
  }
}

export async function joinMeetingAction(input: { meetingId: string }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalMemberActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "meeting.join", 60, 600);
    const meetingId = uuid(input?.meetingId, "meeting");
    await inPortalTransaction(async (tx) => {
      const meeting = await loadMeeting(tx, actor, meetingId);
      if (!canJoinMeeting(actor, { departmentId: meeting.department_id, status: meeting.status })) throw new ActionError("This meeting isn't live right now.", "conflict");
      await tx.query(
        `INSERT INTO portal_meeting_attendance (meeting_id, member_id) VALUES ($1, $2)
         ON CONFLICT (meeting_id, member_id) DO UPDATE SET left_at = NULL`,
        [meetingId, actor.memberId],
      );
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "joinMeeting");
  }
}

export async function leaveMeetingAction(input: { meetingId: string }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalMemberActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "meeting.join", 60, 600);
    const meetingId = uuid(input?.meetingId, "meeting");
    await inPortalTransaction(async (tx) => {
      await loadMeeting(tx, actor, meetingId);
      await tx.query("UPDATE portal_meeting_attendance SET left_at = now() WHERE meeting_id = $1 AND member_id = $2 AND left_at IS NULL", [meetingId, actor.memberId]);
      await tx.query("DELETE FROM portal_meeting_hands WHERE meeting_id = $1 AND member_id = $2", [meetingId, actor.memberId]);
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "leaveMeeting");
  }
}

/** The host checks someone in (or out) by hand, for people who attend without the portal open. */
export async function setAttendanceAction(input: { meetingId: string; memberId: string; present: boolean }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalActionActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "meeting.run", 400, 3600);
    const meetingId = uuid(input?.meetingId, "meeting");
    const memberId = uuid(input?.memberId, "member");
    await inPortalTransaction(async (tx) => {
      const meeting = await loadMeeting(tx, actor, meetingId);
      mustRun(actor, meeting);
      if (meeting.status !== "live") throw new ActionError("Attendance can be taken while the meeting is live.", "conflict");
      const [member] = await activeMemberIds(tx, [memberId]);
      if (!member) throw new ActionError("That member could not be found.", "not_found");
      if (input.present === true) {
        await tx.query(
          `INSERT INTO portal_meeting_attendance (meeting_id, member_id, added_by_host) VALUES ($1, $2, true)
           ON CONFLICT (meeting_id, member_id) DO UPDATE SET left_at = NULL`,
          [meetingId, memberId],
        );
      } else {
        await tx.query("UPDATE portal_meeting_attendance SET left_at = now() WHERE meeting_id = $1 AND member_id = $2 AND left_at IS NULL", [meetingId, memberId]);
        await tx.query("DELETE FROM portal_meeting_hands WHERE meeting_id = $1 AND member_id = $2", [meetingId, memberId]);
      }
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "setAttendance");
  }
}

export async function addAgendaItemAction(input: { meetingId: string; title: string; minutes?: number | string }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalActionActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "meeting.run", 400, 3600);
    const meetingId = uuid(input?.meetingId, "meeting");
    const [item] = parseAgenda([{ title: input?.title, minutes: input?.minutes ?? 5 }]);
    if (!item) throw new ActionError("Agenda item is required.", "invalid");
    await inPortalTransaction(async (tx) => {
      const meeting = await loadMeeting(tx, actor, meetingId);
      mustRun(actor, meeting);
      if (meeting.status === "ended" || meeting.status === "cancelled") throw new ActionError("This meeting is over.", "conflict");
      const [count] = await tx.query<{ n: number; next: number }>("SELECT count(*)::int AS n, coalesce(max(position), -1) + 1 AS next FROM portal_meeting_agenda WHERE meeting_id = $1", [meetingId]);
      if (count.n >= MAX_AGENDA_ITEMS) throw new ActionError(`An agenda can have at most ${MAX_AGENDA_ITEMS} items.`, "invalid");
      await tx.query("INSERT INTO portal_meeting_agenda (meeting_id, position, title, minutes) VALUES ($1, $2, $3, $4)", [meetingId, count.next, item.title, item.minutes]);
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "addAgendaItem");
  }
}

/** Moves the live meeting to an agenda item (the previous one is marked done) and restarts the timer. */
export async function setCurrentAgendaItemAction(input: { meetingId: string; itemId: string | null }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalActionActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "meeting.run", 400, 3600);
    const meetingId = uuid(input?.meetingId, "meeting");
    const itemId = optionalUuid(input?.itemId, "agenda item");
    await inPortalTransaction(async (tx) => {
      const meeting = await loadMeeting(tx, actor, meetingId);
      mustRun(actor, meeting);
      if (meeting.status !== "live") throw new ActionError("The agenda can be run while the meeting is live.", "conflict");
      if (itemId) {
        const [item] = await tx.query("SELECT 1 FROM portal_meeting_agenda WHERE id = $1 AND meeting_id = $2", [itemId, meetingId]);
        if (!item) throw new ActionError("That agenda item could not be found.", "not_found");
      }
      await tx.query("UPDATE portal_meeting_agenda SET status = 'done', done_at = now() WHERE meeting_id = $1 AND status = 'current'", [meetingId]);
      if (itemId) await tx.query("UPDATE portal_meeting_agenda SET status = 'current', started_at = now(), done_at = NULL WHERE id = $1", [itemId]);
      await tx.query("UPDATE portal_meetings SET current_agenda_id = $2::uuid, agenda_started_at = CASE WHEN $2::uuid IS NULL THEN NULL ELSE now() END, updated_at = now() WHERE id = $1", [meetingId, itemId]);
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "setCurrentAgendaItem");
  }
}

export async function raiseHandAction(input: { meetingId: string; topic?: string }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalMemberActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "meeting.hand", 40, 600);
    const meetingId = uuid(input?.meetingId, "meeting");
    const topic = line(input?.topic, 140, "Topic");
    await inPortalTransaction(async (tx) => {
      const meeting = await loadMeeting(tx, actor, meetingId);
      if (!canJoinMeeting(actor, { departmentId: meeting.department_id, status: meeting.status })) throw new ActionError("This meeting isn't live right now.", "conflict");
      const [here] = await tx.query("SELECT 1 FROM portal_meeting_attendance WHERE meeting_id = $1 AND member_id = $2 AND left_at IS NULL", [meetingId, actor.memberId]);
      if (!here) throw new ActionError("Join the meeting first.", "conflict");
      await tx.query(
        `INSERT INTO portal_meeting_hands (meeting_id, member_id, topic) VALUES ($1, $2, $3)
         ON CONFLICT (meeting_id, member_id) DO UPDATE SET topic = EXCLUDED.topic`,
        [meetingId, actor.memberId, topic],
      );
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "raiseHand");
  }
}

/** Members lower their own hand; the host or a lead can lower anyone's. */
export async function lowerHandAction(input: { meetingId: string; memberId?: string | null }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalActionActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "meeting.hand", 120, 600);
    const meetingId = uuid(input?.meetingId, "meeting");
    const target = optionalUuid(input?.memberId, "member") ?? actor.memberId;
    if (!target) return UNAUTHORIZED;
    await inPortalTransaction(async (tx) => {
      const meeting = await loadMeeting(tx, actor, meetingId);
      if (target !== actor.memberId) mustRun(actor, meeting);
      await tx.query("DELETE FROM portal_meeting_hands WHERE meeting_id = $1 AND member_id = $2", [meetingId, target]);
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "lowerHand");
  }
}

/* ----------------------------------- Polls ------------------------------------ */

export async function createPollAction(input: { meetingId: string; question: string; options: string[]; anonymous?: boolean }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalActionActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "meeting.poll", 40, 3600);
    const meetingId = uuid(input?.meetingId, "meeting");
    const question = line(input?.question, 200, "Question", true);
    if (!Array.isArray(input?.options)) throw new ActionError("Add at least two options.", "invalid");
    const options = input.options.map((option) => line(option, 100, "Option")).filter((option) => option !== "");
    if (options.length < 2 || options.length > MAX_POLL_OPTIONS || new Set(options.map((o) => o.toLowerCase())).size !== options.length) {
      throw new ActionError(`A poll needs between 2 and ${MAX_POLL_OPTIONS} different options.`, "invalid");
    }
    await inPortalTransaction(async (tx) => {
      const meeting = await loadMeeting(tx, actor, meetingId);
      mustRun(actor, meeting);
      if (meeting.status !== "live") throw new ActionError("Polls can be run while the meeting is live.", "conflict");
      await tx.query(
        "INSERT INTO portal_meeting_polls (meeting_id, question, options, anonymous, created_by_name) VALUES ($1, $2, $3::jsonb, $4, $5)",
        [meetingId, question, JSON.stringify(options), input.anonymous !== false, actor.name],
      );
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "createPoll");
  }
}

export async function votePollAction(input: { pollId: string; option: number }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalMemberActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "meeting.vote", 120, 600);
    const pollId = uuid(input?.pollId, "poll");
    const option = Number(input?.option);
    await inPortalTransaction(async (tx) => {
      const [poll] = await tx.query<{ meeting_id: string; options: string[] | string; status: string }>(
        "SELECT meeting_id, options, status FROM portal_meeting_polls WHERE id = $1 FOR UPDATE",
        [pollId],
      );
      if (!poll) throw new ActionError("That poll could not be found.", "not_found");
      const meeting = await loadMeeting(tx, actor, poll.meeting_id);
      const options = typeof poll.options === "string" ? (JSON.parse(poll.options) as string[]) : poll.options;
      if (poll.status !== "open" || meeting.status !== "live") throw new ActionError("This poll is closed.", "conflict");
      if (!Number.isInteger(option) || option < 0 || option >= options.length) throw new ActionError("Choose one of the options.", "invalid");
      const [here] = await tx.query("SELECT 1 FROM portal_meeting_attendance WHERE meeting_id = $1 AND member_id = $2 AND left_at IS NULL", [meeting.id, actor.memberId]);
      if (!here) throw new ActionError("Join the meeting to vote.", "conflict");
      await tx.query(
        `INSERT INTO portal_meeting_votes (poll_id, member_id, option_index) VALUES ($1, $2, $3)
         ON CONFLICT (poll_id, member_id) DO UPDATE SET option_index = EXCLUDED.option_index, voted_at = now()`,
        [pollId, actor.memberId, option],
      );
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "votePoll");
  }
}

export async function closePollAction(input: { pollId: string }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalActionActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "meeting.poll", 100, 3600);
    const pollId = uuid(input?.pollId, "poll");
    await inPortalTransaction(async (tx) => {
      const [poll] = await tx.query<{ meeting_id: string }>("SELECT meeting_id FROM portal_meeting_polls WHERE id = $1 FOR UPDATE", [pollId]);
      if (!poll) throw new ActionError("That poll could not be found.", "not_found");
      const meeting = await loadMeeting(tx, actor, poll.meeting_id);
      mustRun(actor, meeting);
      await tx.query("UPDATE portal_meeting_polls SET status = 'closed' WHERE id = $1", [pollId]);
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "closePoll");
  }
}

/* ------------------------------ Notes and follow-up ------------------------------ */

/** Shared notes: the host and leads edit; everyone sees them live. A stale save is refused, not merged blindly. */
export async function saveNotesAction(input: { meetingId: string; notes: string; expectedVersion: number }): Promise<ActionResult<{ version: number }>> {
  try {
    const actor = await getPortalActionActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "meeting.notes", 600, 3600);
    const meetingId = uuid(input?.meetingId, "meeting");
    const notes = longText(input?.notes, 50000, "Notes");
    const version = await inPortalTransaction(async (tx) => {
      const meeting = await loadMeeting(tx, actor, meetingId);
      mustRun(actor, meeting);
      if (meeting.status !== "live" && meeting.status !== "ended") throw new ActionError("Notes can be taken once the meeting starts.", "conflict");
      if (Number(input?.expectedVersion) !== meeting.notes_version) {
        throw new ActionError("Someone else saved the notes first. Your text is kept below; copy it, then reload.", "conflict");
      }
      const [row] = await tx.query<{ notes_version: number }>(
        "UPDATE portal_meetings SET notes = $2, notes_version = notes_version + 1, notes_updated_by = $3, updated_at = now() WHERE id = $1 RETURNING notes_version",
        [meetingId, notes, actor.name],
      );
      return row.notes_version;
    });
    return { ok: true, data: { version } };
  } catch (error) {
    return handleActionError(error, "saveNotes");
  }
}

/** Captures an action item from the meeting as a real task for the people named. */
export async function addActionItemAction(input: {
  meetingId: string;
  title: string;
  assigneeIds: string[];
  dueDate?: string | null;
  priority?: string;
}): Promise<ActionResult<{ taskId: string }>> {
  try {
    const actor = await getPortalActionActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "meeting.run", 400, 3600);
    const meetingId = uuid(input?.meetingId, "meeting");
    const title = line(input?.title, 200, "Action item", true);
    const dueDate = dateOrNull(input?.dueDate, "Due date");
    const priority = oneOf(input?.priority ?? "normal", TASK_PRIORITIES, "priority");
    const requested = idList(input?.assigneeIds, 100, "people");
    const taskId = await inPortalTransaction(async (tx) => {
      const meeting = await loadMeeting(tx, actor, meetingId);
      mustRun(actor, meeting);
      if (meeting.status !== "live" && meeting.status !== "ended") throw new ActionError("Action items can be added once the meeting starts.", "conflict");
      const assignees = await activeMemberIds(tx, requested);
      if (assignees.length === 0) throw new ActionError("Choose who the action item is for.", "invalid");
      const [task] = await tx.query<{ id: string }>(
        `INSERT INTO portal_tasks (title, priority, due_date, meeting_id, created_by_id, created_by_name)
         VALUES ($1, $2, $3::date, $4, $5::uuid, $6) RETURNING id`,
        [title, priority, dueDate, meetingId, actor.memberId, actor.name],
      );
      await tx.query("INSERT INTO portal_task_assignees (task_id, member_id) SELECT $1::uuid, unnest($2::uuid[])", [task.id, assignees]);
      await portalAudit(tx, actor, {
        action: "created",
        entityType: "portal_task",
        recordId: task.id,
        summary: `Added action item "${title}" from "${meeting.title}" for ${assignees.length} ${assignees.length === 1 ? "person" : "people"}`,
        next: { title, meeting: meeting.title, assigned: assignees.length },
      });
      return task.id;
    });
    return { ok: true, data: { taskId } };
  } catch (error) {
    return handleActionError(error, "addActionItem");
  }
}

export async function endMeetingAction(input: { meetingId: string; summary?: string }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalActionActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "meeting.run", 200, 3600);
    const meetingId = uuid(input?.meetingId, "meeting");
    const summary = longText(input?.summary, 5000, "Summary");
    await inPortalTransaction(async (tx) => {
      const meeting = await loadMeeting(tx, actor, meetingId);
      mustRun(actor, meeting);
      if (meeting.status !== "live") throw new ActionError("This meeting isn't live.", "conflict");
      await tx.query("UPDATE portal_meeting_agenda SET status = 'done', done_at = now() WHERE meeting_id = $1 AND status = 'current'", [meetingId]);
      await tx.query("UPDATE portal_meeting_attendance SET left_at = now() WHERE meeting_id = $1 AND left_at IS NULL", [meetingId]);
      await tx.query("DELETE FROM portal_meeting_hands WHERE meeting_id = $1", [meetingId]);
      await tx.query("UPDATE portal_meeting_polls SET status = 'closed' WHERE meeting_id = $1 AND status = 'open'", [meetingId]);
      await tx.query(
        "UPDATE portal_meetings SET status = 'ended', ended_at = now(), summary = $2, current_agenda_id = NULL, agenda_started_at = NULL, updated_at = now() WHERE id = $1",
        [meetingId, summary],
      );
      const [counts] = await tx.query<{ n: number }>("SELECT count(*)::int AS n FROM portal_meeting_attendance WHERE meeting_id = $1", [meetingId]);
      await portalAudit(tx, actor, {
        action: "edited",
        entityType: "portal_meeting",
        recordId: meetingId,
        summary: `Ended "${meeting.title}" (${counts.n} attended)`,
        previous: { status: "live" },
        next: { status: "ended", attended: counts.n },
      });
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "endMeeting");
  }
}

/* --------------------------- Member notes and chat --------------------------- */

/** Any member who can see the meeting adds a note (while live or after) or a chat message (while live). */
export async function addMeetingPostAction(input: { meetingId: string; kind: string; body: string }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalMemberActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "meeting.post", 120, 600);
    const meetingId = uuid(input?.meetingId, "meeting");
    const kind = oneOf(input?.kind, ["note", "chat"] as const, "kind");
    const body = longText(input?.body, kind === "chat" ? 1000 : 2000, kind === "chat" ? "Message" : "Note", true);
    await inPortalTransaction(async (tx) => {
      const meeting = await loadMeeting(tx, actor, meetingId);
      if (kind === "chat" && meeting.status !== "live") throw new ActionError("Chat is open while the meeting is live.", "conflict");
      if (kind === "note" && meeting.status !== "live" && meeting.status !== "ended") throw new ActionError("Notes can be taken once the meeting starts.", "conflict");
      await tx.query("INSERT INTO portal_meeting_posts (meeting_id, kind, member_id, member_name, body) VALUES ($1, $2, $3, $4, $5)", [meetingId, kind, actor.memberId, actor.name, body]);
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "addMeetingPost");
  }
}

/** Authors remove their own notes and messages; the host or the President can remove anyone's. */
export async function deleteMeetingPostAction(input: { postId: string }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalMemberActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "meeting.post", 120, 600);
    const postId = uuid(input?.postId, "post");
    await inPortalTransaction(async (tx) => {
      const [post] = await tx.query<{ meeting_id: string; member_id: string | null }>("SELECT meeting_id, member_id FROM portal_meeting_posts WHERE id = $1", [postId]);
      if (!post) throw new ActionError("That message could not be found.", "not_found");
      const meeting = await loadMeeting(tx, actor, post.meeting_id);
      if (post.member_id !== actor.memberId) mustRun(actor, meeting);
      await tx.query("DELETE FROM portal_meeting_posts WHERE id = $1", [postId]);
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "deleteMeetingPost");
  }
}
