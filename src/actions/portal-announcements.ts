"use server";

import { getPortalLeadActor, portalAudit, throttle } from "@/lib/server/portal";
import type { ActionResult } from "@/lib/types";
import { ActionError, handleActionError, UNAUTHORIZED } from "./shared";
import { inPortalTransaction, line, longText, notifyEveryone, uuid } from "./portal-shared";

export async function postAnnouncementAction(input: { title: string; body?: string; pinned?: boolean }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalLeadActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "announcement", 20, 3600);
    const title = line(input?.title, 160, "Title", true);
    const body = longText(input?.body, 5000, "Message");
    const pinned = input?.pinned === true;
    await inPortalTransaction(async (tx) => {
      const [row] = await tx.query<{ id: string }>(
        "INSERT INTO portal_announcements (title, body, pinned, author_id, author_name) VALUES ($1, $2, $3, $4::uuid, $5) RETURNING id",
        [title, body, pinned, actor.memberId, actor.name],
      );
      await portalAudit(tx, actor, {
        action: "created",
        entityType: "portal_announcement",
        recordId: row.id,
        summary: `Posted announcement "${title}"`,
        next: { title, pinned },
      });
      await notifyEveryone(tx, actor.memberId, { kind: "announcement", title: `New announcement: ${title}`, body: body.slice(0, 200), href: "/live/announcements" });
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "postAnnouncement");
  }
}

export async function setAnnouncementPinnedAction(input: { id: string; pinned: boolean }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalLeadActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "announcement", 60, 3600);
    const id = uuid(input?.id, "announcement");
    await inPortalTransaction(async (tx) => {
      const rows = await tx.query("UPDATE portal_announcements SET pinned = $2, updated_at = now() WHERE id = $1 RETURNING id", [id, input?.pinned === true]);
      if (rows.length === 0) throw new ActionError("That announcement no longer exists.", "not_found");
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "pinAnnouncement");
  }
}

export async function deleteAnnouncementAction(input: { id: string }): Promise<ActionResult<null>> {
  try {
    const actor = await getPortalLeadActor();
    if (!actor) return UNAUTHORIZED;
    await throttle(actor, "announcement", 60, 3600);
    const id = uuid(input?.id, "announcement");
    await inPortalTransaction(async (tx) => {
      const [row] = await tx.query<{ title: string }>("DELETE FROM portal_announcements WHERE id = $1 RETURNING title", [id]);
      if (!row) throw new ActionError("That announcement no longer exists.", "not_found");
      await portalAudit(tx, actor, {
        action: "deleted",
        entityType: "portal_announcement",
        recordId: id,
        summary: `Deleted announcement "${row.title}"`,
        previous: { title: row.title },
      });
    });
    return { ok: true, data: null };
  } catch (error) {
    return handleActionError(error, "deleteAnnouncement");
  }
}
