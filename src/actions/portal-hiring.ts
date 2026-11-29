"use server";

import {
  canManageReferral,
  canTransition,
  CHECKLIST_KEYS,
  ONBOARDING_CHECKLIST,
  REFERRAL_STAGES,
  STAGE_LABELS,
  type ReferralStage,
} from "@/lib/portal";
import type { Queryable } from "@/lib/server/db";
import {
  getPortalLeadActor,
  getPortalMemberActor,
  getPortalPresidentActor,
  portalAudit,
  throttle,
} from "@/lib/server/portal";
import type { PortalActor } from "@/lib/portal";
import type { ActionResult } from "@/lib/types";
import { cleanEmail } from "@/lib/validation";
import { ActionError, handleActionError, UNAUTHORIZED } from "./shared";
import { inPortalTransaction, line, localDateTime, longText, oneOf, optionalUuid, uuid } from "./portal-shared";

/*
 * Hiring and referrals. Any member can refer someone and any member works the
 * pipeline together (interviews included), but never on a referral they made
 * themselves. Opening positions and erasing candidate data are President-only. Candidates are people outside the chapter, so only the minimum is
 * kept (name, optional email, why), the email is shown only to those working the
 * referral, and a lead can erase a candidate's details once the decision is made.
 */

type ReferralRow = {
  id: string;
  referrer_id: string | null;
  candidate_name: string;
  stage: ReferralStage;
  version: number;
  checklist: Record<string, unknown> | string;
};

async function lockReferral(tx: Queryable, id: string): Promise<ReferralRow> {
  const [row] = await tx.query<ReferralRow>(
    "SELECT id, referrer_id, candidate_name, stage, version, checklist FROM portal_referrals WHERE id = $1 FOR UPDATE",
    [id],
  );
  if (!row) throw new ActionError("That referral could not be found.", "not_found");
  return row;
}

/** Leads work referrals, except their own. The administrator always may. */
function mustManage(actor: PortalActor, row: ReferralRow) {
  if (!canManageReferral(actor, { referrerId: row.referrer_id })) {
    throw new ActionError(
      actor.isLead ? "You referred this person, so another lead needs to review it." : "Only leads can work on referrals.",
      "unauthorized",
    );
  }
}

async function addEvent(
  tx: Queryable,
  actor: PortalActor,
  referralId: string,
  event: { kind: string; fromStage?: ReferralStage | null; toStage?: ReferralStage | null; body?: string },
) {
  await tx.query(
    `INSERT INTO portal_referral_events (referral_id, kind, actor_type, actor_id, actor_name, from_stage, to_stage, body)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [referralId, event.kind, actor.type, actor.memberId ?? "admin", actor.name, event.fromStage ?? null, event.toStage ?? null, event.body ?? ""],
  );
}

/* ------------------------------- Referring -------------------------------- */

export async function submitReferralAction(input: {
  candidateName: string;
  candidateEmail?: string;
  openingId?: string | null;
  departmentId?: string | null;
  relationship?: string;
  reason?: string;
}): Promise<ActionResult<{ referralId: string }>> {
  try {
    const actor = await getPortalMemberActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "referral.submit", 8, 3600);
    const candidateName = line(input?.candidateName, 120, "Candidate's name", true);
    const email = cleanEmail(input?.candidateEmail);
    if (!email.ok) throw new ActionError(email.error, "invalid");
    const openingId = optionalUuid(input?.openingId, "opening");
    const departmentId = optionalUuid(input?.departmentId, "department");
    const relationship = line(input?.relationship, 200, "How you know them");
    const reason = longText(input?.reason, 2000, "Why they would be a good fit");
    const referralId = await inPortalTransaction(async (tx) => {
      if (openingId) {
        const [opening] = await tx.query<{ id: string }>("SELECT id FROM portal_openings WHERE id = $1 AND status = 'open'", [openingId]);
        if (!opening) throw new ActionError("That opening is no longer open.", "conflict");
      }
      if (departmentId) {
        const [department] = await tx.query<{ id: string }>("SELECT id FROM departments WHERE id = $1", [departmentId]);
        if (!department) throw new ActionError("That department could not be found.", "not_found");
      }
      const [duplicate] = await tx.query<{ id: string }>(
        `SELECT id FROM portal_referrals
          WHERE stage IN ('referred', 'screening', 'interview', 'offer', 'hired')
            AND (lower(candidate_name) = lower($1) OR ($2::text IS NOT NULL AND lower(candidate_email) = $2))
          LIMIT 1`,
        [candidateName, email.value],
      );
      if (duplicate) throw new ActionError("Someone has already referred this person. A lead is already looking at it.", "conflict");
      const [row] = await tx.query<{ id: string }>(
        `INSERT INTO portal_referrals (referrer_id, referrer_name, opening_id, candidate_name, candidate_email, interest_department_id, relationship, reason)
         VALUES ($1::uuid, $2, $3::uuid, $4, $5, $6::uuid, $7, $8) RETURNING id`,
        [actor.memberId, actor.name, openingId, candidateName, email.value, departmentId, relationship, reason],
      );
      await addEvent(tx, actor, row.id, { kind: "created", toStage: "referred", body: "Referred by " + actor.name });
      await portalAudit(tx, actor, {
        action: "created",
        entityType: "portal_referral",
        recordId: row.id,
        summary: `Referred ${candidateName} for the chapter`,
        next: { candidate: candidateName, stage: "referred" },
      });
      return row.id;
    });
    return { ok: true, data: { referralId } };
  } catch (error) {
    return handleActionError(error, "submitReferral");
  }
}

/** The referrer can withdraw their referral until an interview is held. */
export async function withdrawReferralAction(input: { referralId: string }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalMemberActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "referral.write", 30, 3600);
    const id = uuid(input?.referralId, "referral");
    await inPortalTransaction(async (tx) => {
      const row = await lockReferral(tx, id);
      if (row.referrer_id !== actor.memberId) throw new ActionError("That referral could not be found.", "not_found");
      if (row.stage !== "referred" && row.stage !== "screening") throw new ActionError("This referral is already too far along to withdraw. Ask a lead.", "conflict");
      await tx.query("UPDATE portal_referrals SET stage = 'withdrawn', stage_changed_at = now(), updated_at = now(), version = version + 1 WHERE id = $1", [id]);
      await addEvent(tx, actor, id, { kind: "stage", fromStage: row.stage, toStage: "withdrawn", body: "Withdrawn by the referrer" });
      await portalAudit(tx, actor, {
        action: "edited",
        entityType: "portal_referral",
        recordId: id,
        summary: `Withdrew their referral of ${row.candidate_name}`,
        previous: { stage: row.stage },
        next: { stage: "withdrawn" },
      });
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "withdrawReferral");
  }
}

/* ------------------------------ Working a referral ------------------------------ */

export async function moveReferralStageAction(input: {
  referralId: string;
  toStage: string;
  expectedVersion: number;
  note?: string;
}): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalLeadActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "referral.write", 120, 3600);
    const id = uuid(input?.referralId, "referral");
    const toStage = oneOf(input?.toStage, REFERRAL_STAGES, "stage");
    const note = longText(input?.note, 2000, "Note");
    await inPortalTransaction(async (tx) => {
      const row = await lockReferral(tx, id);
      mustManage(actor, row);
      if (Number(input?.expectedVersion) !== row.version) {
        throw new ActionError("Someone else just changed this referral. Reload to see the latest before deciding.", "conflict");
      }
      if (!canTransition(row.stage, toStage)) {
        throw new ActionError(`A referral can't go from "${STAGE_LABELS[row.stage]}" to "${STAGE_LABELS[toStage]}".`, "invalid");
      }
      await tx.query(
        "UPDATE portal_referrals SET stage = $2, stage_changed_at = now(), updated_at = now(), version = version + 1 WHERE id = $1",
        [id, toStage],
      );
      await addEvent(tx, actor, id, { kind: "stage", fromStage: row.stage, toStage, body: note });
      await portalAudit(tx, actor, {
        action: "edited",
        entityType: "portal_referral",
        recordId: id,
        summary: `Moved referral of ${row.candidate_name} from ${STAGE_LABELS[row.stage]} to ${STAGE_LABELS[toStage]}`,
        previous: { stage: row.stage },
        next: { stage: toStage },
        notification:
          toStage === "hired"
            ? {
                type: "portal.hired",
                description: `${row.candidate_name} was marked hired in the member portal. Create their member account so they can sign in.`,
                link: "/admin/members",
              }
            : null,
      });
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "moveReferralStage");
  }
}

export async function addReferralNoteAction(input: { referralId: string; body: string }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalLeadActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "referral.write", 120, 3600);
    const id = uuid(input?.referralId, "referral");
    const body = longText(input?.body, 3000, "Note", true);
    await inPortalTransaction(async (tx) => {
      const row = await lockReferral(tx, id);
      mustManage(actor, row);
      await addEvent(tx, actor, id, { kind: "note", body });
      await tx.query("UPDATE portal_referrals SET updated_at = now() WHERE id = $1", [id]);
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "addReferralNote");
  }
}

export async function assignReferralAction(input: { referralId: string; leadId: string | null }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalLeadActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "referral.write", 120, 3600);
    const id = uuid(input?.referralId, "referral");
    const leadId = optionalUuid(input?.leadId, "lead");
    await inPortalTransaction(async (tx) => {
      const row = await lockReferral(tx, id);
      mustManage(actor, row);
      let name: string | null = null;
      if (leadId) {
        const [lead] = await tx.query<{ full_name: string }>(
          "SELECT full_name FROM members WHERE id = $1 AND status = 'active'",
          [leadId],
        );
        if (!lead) throw new ActionError("Choose an active member to review this referral.", "invalid");
        if (leadId === row.referrer_id) throw new ActionError("A referral can't be reviewed by the member who made it.", "invalid");
        name = lead.full_name;
      }
      await tx.query("UPDATE portal_referrals SET assigned_to_id = $2::uuid, assigned_to_name = $3, updated_at = now() WHERE id = $1", [id, leadId, name]);
      await addEvent(tx, actor, id, { kind: "assigned", body: name ? `Assigned to ${name}` : "Unassigned" });
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "assignReferral");
  }
}

export async function scheduleInterviewAction(input: { referralId: string; at: string | null }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalLeadActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "referral.write", 120, 3600);
    const id = uuid(input?.referralId, "referral");
    const at = input?.at ? localDateTime(input.at, "Interview time") : null;
    await inPortalTransaction(async (tx) => {
      const row = await lockReferral(tx, id);
      mustManage(actor, row);
      const [saved] = await tx.query<{ label: string | null }>(
        `UPDATE portal_referrals SET interview_at = ($2::timestamp AT TIME ZONE 'America/New_York'), updated_at = now() WHERE id = $1
         RETURNING to_char(interview_at AT TIME ZONE 'America/New_York', 'Mon DD, YYYY HH12:MI AM') AS label`,
        [id, at],
      );
      await addEvent(tx, actor, id, { kind: "interview", body: at ? `Interview set for ${saved?.label ?? at} (ET)` : "Interview time cleared" });
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "scheduleInterview");
  }
}

export async function toggleChecklistAction(input: { referralId: string; key: string; done: boolean }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalLeadActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "referral.write", 200, 3600);
    const id = uuid(input?.referralId, "referral");
    const key = oneOf(input?.key, CHECKLIST_KEYS as readonly string[], "item");
    await inPortalTransaction(async (tx) => {
      const row = await lockReferral(tx, id);
      mustManage(actor, row);
      if (row.stage !== "hired") throw new ActionError("Onboarding starts once someone is marked hired.", "conflict");
      const current = (typeof row.checklist === "string" ? JSON.parse(row.checklist) : row.checklist) as Record<string, unknown>;
      if (input.done === true) current[key] = { at: new Date().toISOString(), by: actor.name };
      else delete current[key];
      await tx.query("UPDATE portal_referrals SET checklist = $2::jsonb, updated_at = now() WHERE id = $1", [id, JSON.stringify(current)]);
      const label = ONBOARDING_CHECKLIST.find((item) => item.key === key)?.label ?? key;
      await addEvent(tx, actor, id, { kind: "checklist", body: `${input.done === true ? "Done" : "Reopened"}: ${label}` });
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "toggleChecklist");
  }
}

/** Erases a candidate's contact details and reasons once the decision is made. */
export async function eraseCandidateDetailsAction(input: { referralId: string }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalPresidentActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "referral.write", 60, 3600);
    const id = uuid(input?.referralId, "referral");
    await inPortalTransaction(async (tx) => {
      const row = await lockReferral(tx, id);
      mustManage(actor, row);
      if (["referred", "screening", "interview", "offer"].includes(row.stage)) {
        throw new ActionError("Finish the decision first. Details can be erased once someone is hired, declined, or withdrawn.", "conflict");
      }
      await tx.query(
        `UPDATE portal_referrals
            SET candidate_email = NULL, relationship = '', reason = '', interview_at = NULL,
                candidate_name = CASE WHEN stage = 'hired' THEN candidate_name ELSE 'Erased candidate' END,
                erased_at = now(), updated_at = now(), version = version + 1
          WHERE id = $1`,
        [id],
      );
      await tx.query("DELETE FROM portal_referral_events WHERE referral_id = $1 AND kind = 'note'", [id]);
      await addEvent(tx, actor, id, { kind: "erased", body: "Candidate's contact details, reasons, and notes were erased" });
      await portalAudit(tx, actor, {
        action: "edited",
        entityType: "portal_referral",
        recordId: id,
        summary: "Erased a candidate's personal details from a referral",
        next: { erased: true },
      });
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "eraseCandidateDetails");
  }
}

/* ---------------------------------- Openings ---------------------------------- */

export async function createOpeningAction(input: { title: string; description?: string; departmentId?: string | null }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalPresidentActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "opening", 20, 3600);
    const title = line(input?.title, 160, "Title", true);
    const description = longText(input?.description, 3000, "Description");
    const departmentId = optionalUuid(input?.departmentId, "department");
    await inPortalTransaction(async (tx) => {
      const [row] = await tx.query<{ id: string }>(
        "INSERT INTO portal_openings (title, description, department_id, created_by_name) VALUES ($1, $2, $3::uuid, $4) RETURNING id",
        [title, description, departmentId, actor.name],
      );
      await portalAudit(tx, actor, {
        action: "created",
        entityType: "portal_opening",
        recordId: row.id,
        summary: `Opened a position: ${title}`,
        next: { title },
      });
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "createOpening");
  }
}

export async function setOpeningStatusAction(input: { openingId: string; open: boolean }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalPresidentActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "opening", 60, 3600);
    const id = uuid(input?.openingId, "opening");
    const open = input?.open === true;
    await inPortalTransaction(async (tx) => {
      const [row] = await tx.query<{ title: string }>(
        "UPDATE portal_openings SET status = $2, closed_at = CASE WHEN $2 = 'closed' THEN now() ELSE NULL END WHERE id = $1 RETURNING title",
        [id, open ? "open" : "closed"],
      );
      if (!row) throw new ActionError("That opening could not be found.", "not_found");
      await portalAudit(tx, actor, {
        action: "edited",
        entityType: "portal_opening",
        recordId: id,
        summary: `${open ? "Reopened" : "Closed"} the position: ${row.title}`,
        next: { status: open ? "open" : "closed" },
      });
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "setOpeningStatus");
  }
}
