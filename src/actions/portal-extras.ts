import "server-only";
import { sql, sqlOne } from "./db";
import type { PortalActor } from "@/lib/portal";

/* Read-side queries for messaging, resources, the calendar, recognition, and notifications. */

function iso(value: unknown): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

/* -------------------------------- Messaging -------------------------------- */

export type Conversation = { otherId: string; otherName: string; lastBody: string; lastAt: string; lastFromMe: boolean; unread: number };

export async function listConversations(memberId: string): Promise<Conversation[]> {
  const rows = await sql<{ other_id: string; other_name: string; body: string; created_at: unknown; sender_id: string; unread: number }>(
    `SELECT DISTINCT ON (t.other_id) t.other_id, m.full_name AS other_name, t.body, t.created_at, t.sender_id,
            (SELECT count(*)::int FROM portal_messages u WHERE u.recipient_id = $1 AND u.sender_id = t.other_id AND u.read_at IS NULL) AS unread
       FROM (SELECT CASE WHEN sender_id = $1 THEN recipient_id ELSE sender_id END AS other_id, body, created_at, sender_id
               FROM portal_messages WHERE sender_id = $1 OR recipient_id = $1) t
       JOIN members m ON m.id = t.other_id
      ORDER BY t.other_id, t.created_at DESC`,
    [memberId],
  );
  return rows
    .map((row) => ({ otherId: row.other_id, otherName: row.other_name, lastBody: row.body, lastAt: iso(row.created_at), lastFromMe: row.sender_id === memberId, unread: Number(row.unread) }))
    .sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

export type ChatMessage = { id: string; fromMe: boolean; body: string; createdAt: string; read: boolean };

export async function getThread(memberId: string, otherId: string): Promise<{ otherName: string; messages: ChatMessage[] } | null> {
  const other = await sqlOne<{ full_name: string }>("SELECT full_name FROM members WHERE id = $1 AND status = 'active'", [otherId]);
  if (!other) return null;
  const rows = await sql<{ id: string; sender_id: string; body: string; created_at: unknown; read_at: unknown }>(
    `SELECT id, sender_id, body, created_at, read_at FROM (
       SELECT id, sender_id, body, created_at, read_at FROM portal_messages
        WHERE (sender_id = $1 AND recipient_id = $2) OR (sender_id = $2 AND recipient_id = $1)
        ORDER BY created_at DESC LIMIT 200) t ORDER BY created_at`,
    [memberId, otherId],
  );
  return {
    otherName: other.full_name,
    messages: rows.map((row) => ({ id: row.id, fromMe: row.sender_id === memberId, body: row.body, createdAt: iso(row.created_at), read: row.read_at !== null })),
  };
}

export async function unreadCounts(memberId: string | null): Promise<{ messages: number; notifications: number }> {
  if (!memberId) return { messages: 0, notifications: 0 };
  const row = await sqlOne<{ m: number; n: number }>(
    `SELECT (SELECT count(*)::int FROM portal_messages WHERE recipient_id = $1 AND read_at IS NULL) AS m,
            (SELECT count(*)::int FROM portal_notifications WHERE member_id = $1 AND read_at IS NULL) AS n`,
    [memberId],
  );
  return { messages: Number(row?.m ?? 0), notifications: Number(row?.n ?? 0) };
}

/* ------------------------------- Notifications ------------------------------ */

export type NotificationItem = { id: string; kind: string; title: string; body: string; href: string; createdAt: string; read: boolean };

export async function listNotifications(memberId: string, limit = 60): Promise<NotificationItem[]> {
  const rows = await sql<{ id: string; kind: string; title: string; body: string; href: string; created_at: unknown; read_at: unknown }>(
    "SELECT id, kind, title, body, href, created_at, read_at FROM portal_notifications WHERE member_id = $1 ORDER BY created_at DESC LIMIT $2",
    [memberId, limit],
  );
  return rows.map((row) => ({ id: row.id, kind: row.kind, title: row.title, body: row.body, href: row.href, createdAt: iso(row.created_at), read: row.read_at !== null }));
}

/* -------------------------------- Resources -------------------------------- */

export type ResourceItem = {
  id: string;
  title: string;
  url: string;
  description: string;
  category: string;
  departmentName: string | null;
  pinned: boolean;
  createdByName: string;
  createdAt: string;
};

export async function listResources(actor: PortalActor): Promise<ResourceItem[]> {
  const rows = await sql<{ id: string; title: string; url: string; description: string; category: string; department_name: string | null; pinned: boolean; created_by_name: string; created_at: unknown }>(
    `SELECT r.id, r.title, r.url, r.description, r.category, d.name AS department_name, r.pinned, r.created_by_name, r.created_at
       FROM portal_resources r LEFT JOIN departments d ON d.id = r.department_id
      WHERE r.department_id IS NULL OR $1::boolean OR r.department_id::text = ANY($2::text[])
      ORDER BY r.pinned DESC, r.created_at DESC LIMIT 300`,
    [actor.isLead, [...actor.departmentIds]],
  );
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    url: row.url,
    description: row.description,
    category: row.category,
    departmentName: row.department_name,
    pinned: row.pinned,
    createdByName: row.created_by_name,
    createdAt: iso(row.created_at),
  }));
}

/* --------------------------------- Calendar -------------------------------- */

export type CalendarEvent = { id: string; title: string; kind: string; status: string; startsAt: string; durationMinutes: number; departmentName: string | null; location: string };

/** Meetings starting in [from, to) that the actor may see. */
export async function listCalendarEvents(actor: PortalActor, from: string, to: string): Promise<CalendarEvent[]> {
  const rows = await sql<{ id: string; title: string; kind: string; status: string; starts_at: unknown; duration_minutes: number; department_name: string | null; location: string }>(
    `SELECT m.id, m.title, m.kind, m.status, m.starts_at, m.duration_minutes, d.name AS department_name, m.location
       FROM portal_meetings m LEFT JOIN departments d ON d.id = m.department_id
      WHERE m.starts_at >= $1::timestamptz AND m.starts_at < $2::timestamptz AND m.status <> 'cancelled'
        AND (m.department_id IS NULL OR $3::boolean OR m.department_id::text = ANY($4::text[]))
      ORDER BY m.starts_at`,
    [from, to, actor.isLead, [...actor.departmentIds]],
  );
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    kind: row.kind,
    status: row.status,
    startsAt: iso(row.starts_at),
    durationMinutes: Number(row.duration_minutes),
    departmentName: row.department_name,
    location: row.location,
  }));
}

export type CalendarTask = { id: string; title: string; dueDate: string };

export async function listCalendarDeadlines(memberId: string | null, from: string, to: string): Promise<CalendarTask[]> {
  if (!memberId) return [];
  const rows = await sql<{ id: string; title: string; due_date: unknown }>(
    `SELECT t.id, t.title, t.due_date FROM portal_tasks t JOIN portal_task_assignees a ON a.task_id = t.id
      WHERE a.member_id = $1 AND a.status <> 'done' AND t.archived_at IS NULL AND t.due_date >= $2::date AND t.due_date < $3::date ORDER BY t.due_date`,
    [memberId, from.slice(0, 10), to.slice(0, 10)],
  );
  return rows.map((row) => ({ id: row.id, title: row.title, dueDate: iso(row.due_date).slice(0, 10) || String(row.due_date).slice(0, 10) }));
}

/* ------------------------------- Recognition ------------------------------- */

export const HOUR_MILESTONES = [10, 25, 50, 100, 250] as const;

export type LeaderRow = { memberId: string; name: string; department: string; hours: number };
export type KudosItem = { id: string; fromName: string; toId: string; toName: string; message: string; createdAt: string };
export type MyHourEntry = { id: string; date: string | null; description: string; hours: number };

export async function getRecognition(memberId: string | null) {
  const [leaders, kudos, mine, myTotal, received] = await Promise.all([
    sql<{ member_id: string; full_name: string; department: string; hours: string }>(
      `SELECT v.member_id, m.full_name, d.name AS department, sum(v.hours)::text AS hours
         FROM volunteer_hours v JOIN members m ON m.id = v.member_id JOIN departments d ON d.id = m.department_id
        WHERE m.status = 'active' AND v.hours IS NOT NULL
        GROUP BY v.member_id, m.full_name, d.name HAVING sum(v.hours) > 0
        ORDER BY sum(v.hours) DESC, lower(m.full_name) LIMIT 10`,
    ),
    sql<{ id: string; from_name: string; to_id: string; to_name: string; message: string; created_at: unknown }>(
      `SELECT k.id, k.from_name, k.to_id, m.full_name AS to_name, k.message, k.created_at
         FROM portal_kudos k JOIN members m ON m.id = k.to_id ORDER BY k.created_at DESC LIMIT 30`,
    ),
    memberId
      ? sql<{ id: string; service_date: unknown; description: string; hours: string }>(
          "SELECT id, service_date, description, hours::text FROM volunteer_hours WHERE member_id = $1 AND hours IS NOT NULL ORDER BY service_date DESC NULLS LAST, created_at DESC LIMIT 8",
          [memberId],
        )
      : Promise.resolve([]),
    memberId ? sqlOne<{ total: string | null }>("SELECT sum(hours)::text AS total FROM volunteer_hours WHERE member_id = $1", [memberId]) : Promise.resolve(null),
    memberId ? sqlOne<{ n: number }>("SELECT count(*)::int AS n FROM portal_kudos WHERE to_id = $1", [memberId]) : Promise.resolve(null),
  ]);
  const total = Number(myTotal?.total ?? 0);
  const reached = HOUR_MILESTONES.filter((milestone) => total >= milestone);
  const next = HOUR_MILESTONES.find((milestone) => total < milestone) ?? null;
  return {
    leaders: leaders.map<LeaderRow>((row) => ({ memberId: row.member_id, name: row.full_name, department: row.department, hours: Number(row.hours) })),
    kudos: kudos.map<KudosItem>((row) => ({ id: row.id, fromName: row.from_name, toId: row.to_id, toName: row.to_name, message: row.message, createdAt: iso(row.created_at) })),
    mine: mine.map<MyHourEntry>((row) => ({ id: row.id, date: row.service_date ? iso(row.service_date).slice(0, 10) : null, description: row.description, hours: Number(row.hours) })),
    total,
    reached,
    next,
    kudosReceived: Number(received?.n ?? 0),
  };
}

/* ---------------------------------- Home ---------------------------------- */

export async function getHomeExtras(memberId: string | null) {
  if (!memberId) return { notifications: [] as NotificationItem[], conversations: [] as Conversation[], kudos: [] as KudosItem[] };
  const [notifications, conversations, kudos] = await Promise.all([
    listNotifications(memberId, 5),
    listConversations(memberId),
    sql<{ id: string; from_name: string; to_id: string; to_name: string; message: string; created_at: unknown }>(
      `SELECT k.id, k.from_name, k.to_id, m.full_name AS to_name, k.message, k.created_at
         FROM portal_kudos k JOIN members m ON m.id = k.to_id ORDER BY k.created_at DESC LIMIT 3`,
    ),
  ]);
  return {
    notifications,
    conversations: conversations.filter((c) => c.unread > 0).slice(0, 4),
    kudos: kudos.map<KudosItem>((row) => ({ id: row.id, fromName: row.from_name, toId: row.to_id, toName: row.to_name, message: row.message, createdAt: iso(row.created_at) })),
  };
}
