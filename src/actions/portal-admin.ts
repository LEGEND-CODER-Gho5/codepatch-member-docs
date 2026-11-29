"use server";

import { getAdminActor } from "@/lib/server/auth";
import { loadMemberRef, recordAudit } from "@/lib/server/audit";
import { withTransaction } from "@/lib/server/db";
import type { ActionResult } from "@/lib/types";
import { fail, handleActionError, UNAUTHORIZED } from "./shared";
import { oneOf, uuid } from "./portal-shared";

/**
 * Members and leads share the same portal permissions. Only the administrator
 * decides who is President (one at a time): the President has the highest portal
 * permissions. The role is checked against the database on every request, so
 * removing it ends access immediately.
 */
export async function setPortalRoleAction(input: { memberId: string; role: string }): Promise<ActionResult<null>> {
  try {
    const actor = await getAdminActor();
    if (!actor) return UNAUTHORIZED;
    const memberId = uuid(input?.memberId, "member");
    const role = oneOf(input?.role, ["member", "president"] as const, "role");
    await withTransaction(async (tx) => {
      const [current] = await tx.query<{ portal_role: string; status: string }>(
        "SELECT portal_role, status FROM members WHERE id = $1 FOR UPDATE",
        [memberId],
      );
      if (!current || current.status !== "active") throw Object.assign(new Error("not found"), { notFound: true });
      if (current.portal_role === role) return;
      // Only one President at a time: naming a new one steps the previous one down.
      if (role === "president") await tx.query("UPDATE members SET portal_role = 'member', updated_at = now() WHERE portal_role = 'president' AND id <> $1", [memberId]);
      await tx.query("UPDATE members SET portal_role = $2, updated_at = now() WHERE id = $1", [memberId, role]);
      const ref = await loadMemberRef(tx, memberId);
      await recordAudit(tx, {
        actor,
        member: ref,
        action: "edited",
        entityType: "portal_role",
        recordId: memberId,
        summary: role === "president" ? "Made a member the portal President" : "Removed the portal President role",
        previous: { portal_role: current.portal_role },
        next: { portal_role: role },
        realtime: ["portal", "member"],
      });
    });
    return { ok: true, data: null };
  } catch (error) {
    if ((error as { notFound?: boolean } | null)?.notFound) return fail("That member could not be found.", "not_found");
    return handleActionError(error, "setPortalRole");
  }
}
