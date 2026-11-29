import "server-only";
import { withTransaction, type Queryable } from "@/lib/server/db";
import { emitRealtime } from "@/lib/server/realtime";
import { cleanDate, cleanFreeText, cleanLine, isUuid } from "@/lib/validation";
import { ActionError } from "./shared";

/* Input helpers for the portal actions: every one throws an ActionError with a
   user-facing message, which the action's catch block turns into a result. */

export function line(value: unknown, max: number, label: string, required = false): string {
  const result = cleanLine(value, max, label, required);
  if (!result.ok) throw new ActionError(result.error, "invalid");
  return result.value;
}

export function longText(value: unknown, max: number, label: string, required = false): string {
  const result = cleanFreeText(value, max, label);
  if (!result.ok) throw new ActionError(result.error, "invalid");
  const trimmed = result.value.trim();
  if (required && trimmed.length === 0) throw new ActionError(`${label} is required.`, "invalid");
  return trimmed;
}

export function uuid(value: unknown, label = "item"): string {
  if (!isUuid(value)) throw new ActionError(`That ${label} could not be found.`, "not_found");
  return value.toLowerCase();
}

export function optionalUuid(value: unknown, label = "item"): string | null {
  return value === null || value === undefined || value === "" ? null : uuid(value, label);
}

export function oneOf<T extends string>(value: unknown, allowed: readonly T[], label: string): T {
  if (typeof value !== "string" || !(allowed as readonly string[]).includes(value)) {
    throw new ActionError(`Choose a valid ${label}.`, "invalid");
  }
  return value as T;
}

export function dateOrNull(value: unknown, label: string): string | null {
  const result = cleanDate(value, label);
  if (!result.ok) throw new ActionError(result.error, "invalid");
  return result.value;
}

/** "YYYY-MM-DDTHH:mm" from a datetime-local input, read as chapter (New York) time. Returns "YYYY-MM-DD HH:mm:00". */
export function localDateTime(value: unknown, label: string): string {
  const match = typeof value === "string" ? /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(value) : null;
  if (!match || Number(match[2]) > 23 || Number(match[3]) > 59) throw new ActionError(`${label} must be a valid date and time.`, "invalid");
  dateOrNull(match[1], label);
  return `${match[1]} ${match[2]}:${match[3]}:00`;
}

export function idList(value: unknown, max: number, label: string): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > max) throw new ActionError(`Too many ${label} were chosen.`, "invalid");
  return [...new Set(value.map((entry) => uuid(entry, "member")))];
}

/** Keeps only ids of active members, so a forged id can never reach another table. */
export async function activeMemberIds(tx: Queryable, ids: readonly string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await tx.query<{ id: string }>("SELECT id FROM members WHERE status = 'active' AND id::text = ANY($1::text[])", [[...ids]]);
  return rows.map((row) => row.id);
}

/** Tells every open portal page to re-fetch (no content is sent). */
export async function ping(tx: Queryable) {
  await emitRealtime(tx, ["portal"]);
}

export async function inPortalTransaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
  return withTransaction(async (tx) => {
    const result = await fn(tx);
    await ping(tx);
    return result;
  });
}

export type NotifyInput = { kind: "message" | "kudos" | "announcement" | "meeting" | "task" | "resource"; title: string; body?: string; href: string };

/** Puts one line in each person's notification inbox (inside the caller's transaction). */
export async function notifyMembers(tx: Queryable, memberIds: readonly string[], input: NotifyInput) {
  if (memberIds.length === 0) return;
  await tx.query(
    `INSERT INTO portal_notifications (member_id, kind, title, body, href)
     SELECT unnest($1::uuid[]), $2, left($3, 200), left($4, 400), $5`,
    [[...new Set(memberIds)], input.kind, input.title, input.body ?? "", input.href],
  );
}

/** Every active member except one (usually the person who caused the notification). */
export async function notifyEveryone(tx: Queryable, exceptId: string | null, input: NotifyInput) {
  const rows = await tx.query<{ id: string }>("SELECT id FROM members WHERE status = 'active' AND ($1::uuid IS NULL OR id <> $1::uuid)", [exceptId]);
  await notifyMembers(tx, rows.map((row) => row.id), input);
}
