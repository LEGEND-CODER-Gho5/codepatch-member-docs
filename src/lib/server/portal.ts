import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { getViewer } from "./auth";
import { loadMemberRef, recordAudit, type AuditInput } from "./audit";
import { sql, sqlOne, type Queryable } from "./db";
import { getSettings } from "./settings";
import { ActionError } from "@/actions/shared";
import type { PortalActor, PortalRole } from "@/lib/portal";

/*
 * The member portal sits on the same sessions as the documentation pages: a
 * visitor needs the chapter password (site session, with the policies
 * accepted) AND their personal password (member session), or the
 * administrator session. Nothing here trusts the browser: the actor is
 * rebuilt from the session on every request, and the portal role is read from
 * the database each time, so taking a lead's role away takes effect at once.
 */

export const getPortalActor = cache(async (): Promise<PortalActor | null> => {
  const viewer = await getViewer();
  if (!viewer.configured) return null;

  if (viewer.member) {
    const row = await sqlOne<{ portal_role: PortalRole; full_name: string }>(
      "SELECT portal_role, full_name FROM members WHERE id = $1 AND status = 'active'",
      [viewer.member.id],
    );
    if (row) {
      const departments = await sql<{ id: string }>(
        `SELECT department_id AS id FROM members WHERE id = $1
         UNION SELECT department_id FROM member_departments WHERE member_id = $1`,
        [viewer.member.id],
      );
      return {
        type: "member",
        memberId: viewer.member.id,
        name: row.full_name,
        role: row.portal_role,
        // Members and leads have the same permissions; only the President is above them.
        isLead: true,
        isPresident: row.portal_role === "president",
        isAdmin: viewer.admin,
        departmentIds: departments.map((department) => department.id),
      };
    }
  }
  if (viewer.admin) {
    const settings = await getSettings();
    return {
      type: "admin",
      memberId: null,
      name: settings?.admin_display_name || "Administrator",
      role: "lead",
      isLead: true,
      isPresident: false,
      isAdmin: true,
      departmentIds: [],
    };
  }
  return null;
});

/** Page guard: chapter password + policies, then a member (or administrator) session. */
export async function requirePortalPage(): Promise<PortalActor> {
  const viewer = await getViewer();
  if (!viewer.siteAccess) redirect("/login?next=/live");
  if (viewer.rulesPending) redirect("/welcome?next=/live");
  const actor = await getPortalActor();
  if (!actor) redirect("/live/login");
  return actor;
}

export async function requirePortalLeadPage(): Promise<PortalActor> {
  const actor = await requirePortalPage();
  if (!actor.isLead) redirect("/live");
  return actor;
}

/** Action guard: null when there is no valid portal session. */
export async function getPortalActionActor(): Promise<PortalActor | null> {
  const viewer = await getViewer();
  if (!viewer.siteAccess || viewer.rulesPending) return null;
  return getPortalActor();
}

export async function getPortalLeadActor(): Promise<PortalActor | null> {
  const actor = await getPortalActionActor();
  return actor?.isLead ? actor : null;
}

/** President-only actions (the administrator also passes). */
export async function getPortalPresidentActor(): Promise<PortalActor | null> {
  const actor = await getPortalActionActor();
  return actor && (actor.isPresident || actor.isAdmin) ? actor : null;
}

/** Actions that act as a person (RSVP, join, vote, raise a hand) need a member, not the bare administrator. */
export async function getPortalMemberActor(): Promise<(PortalActor & { memberId: string }) | null> {
  const actor = await getPortalActionActor();
  return actor && actor.memberId ? (actor as PortalActor & { memberId: string }) : null;
}

/* ------------------------------- Rate limits ------------------------------- */

export const actorKey = (actor: PortalActor) => actor.memberId ?? "admin";

/**
 * Allows at most `max` actions per `windowSeconds` for one person and bucket;
 * the next one throws a friendly error. The ledger lives in the database, so
 * the limit holds across server instances.
 */
export async function throttle(actor: PortalActor, bucket: string, max: number, windowSeconds: number): Promise<void> {
  const key = actorKey(actor);
  const row = await sqlOne<{ n: number }>(
    `SELECT count(*)::int AS n FROM portal_rate_events
      WHERE actor_key = $1 AND bucket = $2 AND created_at > now() - make_interval(secs => $3)`,
    [key, bucket, windowSeconds],
  );
  if ((row?.n ?? 0) >= max) throw new ActionError("You're doing that too quickly. Please wait a moment and try again.", "invalid");
  await sql("INSERT INTO portal_rate_events (actor_key, bucket) VALUES ($1, $2)", [key, bucket]);
  if (Math.random() < 0.02) await sql("DELETE FROM portal_rate_events WHERE created_at < now() - interval '1 day'");
}

/* ---------------------------------- Audit ---------------------------------- */

/**
 * Writes a portal change to the append-only Edit History (visible to the
 * administrator under "Member portal"), in the caller's transaction.
 */
export async function portalAudit(
  tx: Queryable,
  actor: PortalActor,
  input: Omit<AuditInput, "actor" | "realtime" | "member"> & { realtime?: AuditInput["realtime"] },
) {
  const member = actor.memberId ? await loadMemberRef(tx, actor.memberId) : null;
  return recordAudit(tx, {
    ...input,
    actor: { type: actor.type, id: actor.memberId ?? "admin", name: actor.name },
    member,
    realtime: input.realtime ?? ["portal"],
  });
}

export { ActionError };
