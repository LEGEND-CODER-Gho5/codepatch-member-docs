"use server";

import { getPortalLeadActor, getPortalMemberActor, portalAudit, throttle } from "@/lib/server/portal";
import type { ActionResult } from "@/lib/types";
import { ActionError, handleActionError, UNAUTHORIZED } from "./shared";
import { inPortalTransaction, line, longText, notifyMembers, oneOf, optionalUuid, uuid } from "./portal-shared";

/* ------------------------------- Messaging -------------------------------- */

export async function sendMessageAction(input: { toId: string; body: string }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalMemberActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "message", 60, 600);
    const toId = uuid(input?.toId, "member");
    const body = longText(input?.body, 2000, "Message", true);
    if (toId === actor.memberId) throw new ActionError("You can't message yourself.", "invalid");
    await inPortalTransaction(async (tx) => {
      const [to] = await tx.query<{ id: string }>("SELECT id FROM members WHERE id = $1 AND status = 'active'", [toId]);
      if (!to) throw new ActionError("That member could not be found.", "not_found");
      await tx.query("INSERT INTO portal_messages (sender_id, recipient_id, body) VALUES ($1, $2, $3)", [actor.memberId, toId, body]);
      await notifyMembers(tx, [toId], { kind: "message", title: `Message from ${actor.name}`, body: body.slice(0, 140), href: `/live/messages?with=${actor.memberId}` });
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "sendMessage");
  }
}

export async function markThreadReadAction(input: { withId: string }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalMemberActor();
    if (!actor) return UNAUTHORIZED;
    const withId = uuid(input?.withId, "member");
    await inPortalTransaction(async (tx) => {
      await tx.query("UPDATE portal_messages SET read_at = now() WHERE recipient_id = $1 AND sender_id = $2 AND read_at IS NULL", [actor.memberId, withId]);
      await tx.query("UPDATE portal_notifications SET read_at = now() WHERE member_id = $1 AND kind = 'message' AND href = $2 AND read_at IS NULL", [actor.memberId, `/live/messages?with=${withId}`]);
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "markThreadRead");
  }
}

/* ------------------------------ Notifications ------------------------------ */

export async function markNotificationsReadAction(input: { id?: string }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalMemberActor();
    if (!actor) return UNAUTHORIZED;
    const id = optionalUuid(input?.id, "notification");
    await inPortalTransaction(async (tx) => {
      await tx.query("UPDATE portal_notifications SET read_at = now() WHERE member_id = $1 AND read_at IS NULL AND ($2::uuid IS NULL OR id = $2::uuid)", [actor.memberId, id]);
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "markNotificationsRead");
  }
}

/* -------------------------------- Recognition ------------------------------ */

export async function giveKudosAction(input: { toId: string; message: string }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalMemberActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "kudos", 10, 3600);
    const toId = uuid(input?.toId, "member");
    const message = longText(input?.message, 300, "Message", true);
    if (toId === actor.memberId) throw new ActionError("Kudos are for other people. Pick a teammate.", "invalid");
    await inPortalTransaction(async (tx) => {
      const [to] = await tx.query<{ id: string }>("SELECT id FROM members WHERE id = $1 AND status = 'active'", [toId]);
      if (!to) throw new ActionError("That member could not be found.", "not_found");
      await tx.query("INSERT INTO portal_kudos (from_id, from_name, to_id, message) VALUES ($1, $2, $3, $4)", [actor.memberId, actor.name, toId, message]);
      await notifyMembers(tx, [toId], { kind: "kudos", title: `${actor.name} gave you kudos`, body: message.slice(0, 200), href: "/live/recognition" });
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "giveKudos");
  }
}

/* --------------------------------- Resources ------------------------------- */

const CATEGORIES = ["document", "link", "video", "tool", "other"] as const;

function cleanUrl(value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new ActionError("Enter a full web address that starts with https://", "invalid");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new ActionError("Only web addresses (http or https) can be shared.", "invalid");
  if (parsed.username || parsed.password) throw new ActionError("Web addresses with a login inside them can't be shared.", "invalid");
  if (parsed.href.length > 500) throw new ActionError("That web address is too long.", "invalid");
  return parsed.href;
}

export async function addResourceAction(input: { title: string; url: string; description?: string; category: string; departmentId?: string | null; pinned?: boolean }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalLeadActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "resource", 30, 3600);
    const title = line(input?.title, 160, "Title", true);
    const url = cleanUrl(input?.url);
    const description = longText(input?.description, 1000, "Description");
    const category = oneOf(input?.category, CATEGORIES, "category");
    const departmentId = optionalUuid(input?.departmentId, "department");
    await inPortalTransaction(async (tx) => {
      const [row] = await tx.query<{ id: string }>(
        "INSERT INTO portal_resources (title, url, description, category, department_id, pinned, created_by_id, created_by_name) VALUES ($1, $2, $3, $4, $5::uuid, $6, $7::uuid, $8) RETURNING id",
        [title, url, description, category, departmentId, input?.pinned === true, actor.memberId, actor.name],
      );
      await portalAudit(tx, actor, { action: "created", entityType: "portal_resource", recordId: row.id, summary: `Shared resource "${title}"`, next: { title, url, category } });
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "addResource");
  }
}

export async function setResourcePinnedAction(input: { id: string; pinned: boolean }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalLeadActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "resource", 60, 3600);
    const id = uuid(input?.id, "resource");
    await inPortalTransaction(async (tx) => {
      const rows = await tx.query("UPDATE portal_resources SET pinned = $2 WHERE id = $1 RETURNING id", [id, input?.pinned === true]);
      if (rows.length === 0) throw new ActionError("That resource no longer exists.", "not_found");
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "pinResource");
  }
}

export async function deleteResourceAction(input: { id: string }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalLeadActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "resource", 60, 3600);
    const id = uuid(input?.id, "resource");
    await inPortalTransaction(async (tx) => {
      const [row] = await tx.query<{ title: string }>("DELETE FROM portal_resources WHERE id = $1 RETURNING title", [id]);
      if (!row) throw new ActionError("That resource no longer exists.", "not_found");
      await portalAudit(tx, actor, { action: "deleted", entityType: "portal_resource", recordId: id, summary: `Removed resource "${row.title}"`, previous: { title: row.title } });
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "deleteResource");
  }
}
