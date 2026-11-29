"use server";

import { getPortalLeadActor, getPortalMemberActor, portalAudit, throttle } from "@/lib/server/portal";
import { TASK_PRIORITIES, TASK_STATUSES } from "@/lib/portal";
import type { Queryable } from "@/lib/server/db";
import type { ActionResult } from "@/lib/types";
import { ActionError, handleActionError, UNAUTHORIZED } from "./shared";
import { activeMemberIds, dateOrNull, idList, inPortalTransaction, line, longText, oneOf, optionalUuid, uuid } from "./portal-shared";

const MAX_ASSIGNEES = 1000;

export type TaskInput = {
  title: string;
  description?: string;
  priority?: string;
  dueDate?: string | null;
  /** Individual members, plus optionally a whole department or everyone. */
  assigneeIds?: string[];
  departmentId?: string | null;
  everyone?: boolean;
};

async function resolveAssignees(tx: Queryable, input: TaskInput): Promise<string[]> {
  const chosen = new Set(await activeMemberIds(tx, idList(input.assigneeIds, MAX_ASSIGNEES, "people")));
  const departmentId = optionalUuid(input.departmentId, "department");
  if (departmentId) {
    const rows = await tx.query<{ id: string }>(
      `SELECT id FROM members WHERE status = 'active'
          AND (department_id = $1 OR id IN (SELECT member_id FROM member_departments WHERE department_id = $1))`,
      [departmentId],
    );
    for (const row of rows) chosen.add(row.id);
  }
  if (input.everyone === true) {
    for (const row of await tx.query<{ id: string }>("SELECT id FROM members WHERE status = 'active'")) chosen.add(row.id);
  }
  if (chosen.size === 0) throw new ActionError("Choose at least one person, a department, or everyone to assign this to.", "invalid");
  if (chosen.size > MAX_ASSIGNEES) throw new ActionError("That is too many people for one task.", "invalid");
  return [...chosen];
}

/** A lead creates a task and assigns it to people, a department, or the whole chapter. */
export async function createTaskAction(input: TaskInput): Promise<ActionResult<{ taskId: string; assigned: number }>> {
  try {
    const actor = await getPortalLeadActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "task.create", 40, 3600);
    const title = line(input?.title, 200, "Title", true);
    const description = longText(input?.description, 4000, "Description");
    const priority = oneOf(input?.priority ?? "normal", TASK_PRIORITIES, "priority");
    const dueDate = dateOrNull(input?.dueDate, "Due date");
    const result = await inPortalTransaction(async (tx) => {
      const assignees = await resolveAssignees(tx, input);
      const [task] = await tx.query<{ id: string }>(
        `INSERT INTO portal_tasks (title, description, priority, due_date, created_by_id, created_by_name)
         VALUES ($1, $2, $3, $4::date, $5::uuid, $6) RETURNING id`,
        [title, description, priority, dueDate, actor.memberId, actor.name],
      );
      await tx.query(
        "INSERT INTO portal_task_assignees (task_id, member_id) SELECT $1::uuid, unnest($2::uuid[])",
        [task.id, assignees],
      );
      await portalAudit(tx, actor, {
        action: "created",
        entityType: "portal_task",
        recordId: task.id,
        summary: `Created portal task "${title}" for ${assignees.length} ${assignees.length === 1 ? "person" : "people"}`,
        next: { title, priority, dueDate, assigned: assignees.length },
      });
      return { taskId: task.id, assigned: assignees.length };
    });
    return { ok: true, data: result };
  } catch (error) {
    return handleActionError(error, "createTask");
  }
}

export async function updateTaskAction(input: {
  taskId: string;
  title: string;
  description?: string;
  priority?: string;
  dueDate?: string | null;
}): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalLeadActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "task.write", 120, 3600);
    const taskId = uuid(input?.taskId, "task");
    const title = line(input?.title, 200, "Title", true);
    const description = longText(input?.description, 4000, "Description");
    const priority = oneOf(input?.priority ?? "normal", TASK_PRIORITIES, "priority");
    const dueDate = dateOrNull(input?.dueDate, "Due date");
    await inPortalTransaction(async (tx) => {
      const [before] = await tx.query<{ title: string; description: string; priority: string; due_date: string | null }>(
        "SELECT title, description, priority, due_date FROM portal_tasks WHERE id = $1 AND archived_at IS NULL FOR UPDATE",
        [taskId],
      );
      if (!before) throw new ActionError("That task no longer exists.", "not_found");
      await tx.query(
        "UPDATE portal_tasks SET title = $2, description = $3, priority = $4, due_date = $5::date, updated_at = now() WHERE id = $1",
        [taskId, title, description, priority, dueDate],
      );
      await portalAudit(tx, actor, {
        action: "edited",
        entityType: "portal_task",
        recordId: taskId,
        summary: `Edited portal task "${title}"`,
        previous: { title: before.title, description: before.description, priority: before.priority, dueDate: before.due_date },
        next: { title, description, priority, dueDate },
      });
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "updateTask");
  }
}

/** Replaces who a task is assigned to; people who stay keep their progress. */
export async function setTaskAssigneesAction(input: { taskId: string } & Pick<TaskInput, "assigneeIds" | "departmentId" | "everyone">): Promise<ActionResult<{ assigned: number }>> {
  try {
    const actor = await getPortalLeadActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "task.write", 120, 3600);
    const taskId = uuid(input?.taskId, "task");
    const assigned = await inPortalTransaction(async (tx) => {
      const [task] = await tx.query<{ title: string }>("SELECT title FROM portal_tasks WHERE id = $1 AND archived_at IS NULL FOR UPDATE", [taskId]);
      if (!task) throw new ActionError("That task no longer exists.", "not_found");
      const assignees = await resolveAssignees(tx, { title: task.title, ...input });
      await tx.query("DELETE FROM portal_task_assignees WHERE task_id = $1 AND NOT (member_id = ANY($2::uuid[]))", [taskId, assignees]);
      await tx.query(
        "INSERT INTO portal_task_assignees (task_id, member_id) SELECT $1::uuid, unnest($2::uuid[]) ON CONFLICT DO NOTHING",
        [taskId, assignees],
      );
      await portalAudit(tx, actor, {
        action: "edited",
        entityType: "portal_task",
        recordId: taskId,
        summary: `Changed who "${task.title}" is assigned to (${assignees.length})`,
        next: { assigned: assignees.length },
      });
      return assignees.length;
    });
    return { ok: true, data: { assigned } };
  } catch (error) {
    return handleActionError(error, "setTaskAssignees");
  }
}

export async function archiveTaskAction(input: { taskId: string }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalLeadActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "task.write", 120, 3600);
    const taskId = uuid(input?.taskId, "task");
    await inPortalTransaction(async (tx) => {
      const [task] = await tx.query<{ title: string }>(
        "UPDATE portal_tasks SET archived_at = now(), updated_at = now() WHERE id = $1 AND archived_at IS NULL RETURNING title",
        [taskId],
      );
      if (!task) throw new ActionError("That task no longer exists.", "not_found");
      await portalAudit(tx, actor, {
        action: "deleted",
        entityType: "portal_task",
        recordId: taskId,
        summary: `Removed portal task "${task.title}"`,
        previous: { title: task.title },
      });
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "archiveTask");
  }
}

/** A member updates only their own progress on a task assigned to them. */
export async function setMyTaskStatusAction(input: { taskId: string; status: string; note?: string }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalMemberActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "task.progress", 200, 3600);
    const taskId = uuid(input?.taskId, "task");
    const status = oneOf(input?.status, TASK_STATUSES, "status");
    const note = input?.note === undefined ? null : longText(input.note, 1000, "Note");
    await inPortalTransaction(async (tx) => {
      // The member id comes from the session, so only the signed-in member's own row can change.
      const rows = await tx.query(
        `UPDATE portal_task_assignees a
            SET status = $3,
                completed_at = CASE WHEN $3 = 'done' THEN coalesce(a.completed_at, now()) ELSE NULL END,
                note = coalesce($4, a.note),
                updated_at = now()
           FROM portal_tasks t
          WHERE a.task_id = $1 AND a.member_id = $2 AND t.id = a.task_id AND t.archived_at IS NULL
          RETURNING a.task_id`,
        [taskId, actor.memberId, status, note],
      );
      if (rows.length === 0) throw new ActionError("That task is not assigned to you.", "not_found");
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "setMyTaskStatus");
  }
}
