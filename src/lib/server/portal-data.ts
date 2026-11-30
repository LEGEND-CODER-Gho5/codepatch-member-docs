import "server-only";
import { sql, sqlOne } from "./db";
import { memberCode, todayInAppTimeZone } from "@/lib/format";
import {
  canManageReferral,
  type MeetingKind,
  type MeetingStatus,
  type PortalActor,
  type ReferralStage,
  type RsvpResponse,
  type TaskPriority,
  type TaskStatus,
} from "@/lib/portal";

/* Read-side queries for the member portal. Every function takes the resolved actor and
   filters on it, so a page can never be handed rows its viewer may not see. */

function iso(value: unknown): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}
const isoOrNull = (value: unknown) => (value ? iso(value) : null);
function asJson<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined) return fallback;
  return (typeof value === "string" ? JSON.parse(value) : value) as T;
}
const departmentFilter = (actor: PortalActor) => ({ lead: actor.isAdmin || actor.isPresident, ids: [...actor.departmentIds] });

/* --------------------------------- Options --------------------------------- */

export type MemberOption = { id: string; fullName: string; departmentName: string; departmentId: string };
export type DepartmentOption = { id: string; name: string };

export async function listMemberOptions(): Promise<MemberOption[]> {
  const rows = await sql<{ id: string; full_name: string; department_name: string; department_id: string }>(
    `SELECT m.id, m.full_name, d.name AS department_name, m.department_id
       FROM members m JOIN departments d ON d.id = m.department_id
      WHERE m.status = 'active' ORDER BY lower(m.full_name)`,
  );
  return rows.map((row) => ({ id: row.id, fullName: row.full_name, departmentName: row.department_name, departmentId: row.department_id }));
}

export async function listDepartmentOptions(): Promise<DepartmentOption[]> {
  return sql<DepartmentOption>("SELECT id, name FROM departments ORDER BY sort_order, lower(name)");
}

/* ---------------------------------- Tasks ---------------------------------- */

export type MyTask = {
  id: string;
  title: string;
  description: string;
  priority: TaskPriority;
  dueDate: string | null;
  meetingId: string | null;
  meetingTitle: string | null;
  createdByName: string;
  createdAt: string;
  status: TaskStatus;
  note: string;
  completedAt: string | null;
};

export async function listMyTasks(memberId: string): Promise<MyTask[]> {
  const rows = await sql<Record<string, unknown>>(
    `SELECT t.id, t.title, t.description, t.priority, t.due_date, t.meeting_id, mt.title AS meeting_title,
            t.created_by_name, t.created_at, a.status, a.note, a.completed_at
       FROM portal_task_assignees a
       JOIN portal_tasks t ON t.id = a.task_id
       LEFT JOIN portal_meetings mt ON mt.id = t.meeting_id
      WHERE a.member_id = $1 AND t.archived_at IS NULL
      ORDER BY (a.status = 'done'), t.due_date NULLS LAST, t.created_at DESC
      LIMIT 300`,
    [memberId],
  );
  return rows.map((row) => ({
    id: String(row.id),
    title: String(row.title),
    description: String(row.description),
    priority: row.priority as TaskPriority,
    dueDate: (row.due_date as string | null) ?? null,
    meetingId: (row.meeting_id as string | null) ?? null,
    meetingTitle: (row.meeting_title as string | null) ?? null,
    createdByName: String(row.created_by_name),
    createdAt: iso(row.created_at),
    status: row.status as TaskStatus,
    note: String(row.note),
    completedAt: isoOrNull(row.completed_at),
  }));
}

export type TeamTask = {
  id: string;
  title: string;
  description: string;
  priority: TaskPriority;
  dueDate: string | null;
  meetingId: string | null;
  createdByName: string;
  createdAt: string;
  assignees: { memberId: string; name: string; status: TaskStatus; completedAt: string | null }[];
};

export async function listTeamTasks(limit = 200): Promise<TeamTask[]> {
  const rows = await sql<Record<string, unknown>>(
    `SELECT t.id, t.title, t.description, t.priority, t.due_date, t.meeting_id, t.created_by_name, t.created_at,
            coalesce(json_agg(json_build_object('memberId', a.member_id, 'name', m.full_name, 'status', a.status, 'completedAt', a.completed_at)
                              ORDER BY m.full_name) FILTER (WHERE a.member_id IS NOT NULL), '[]'::json) AS assignees
       FROM portal_tasks t
       LEFT JOIN portal_task_assignees a ON a.task_id = t.id
       LEFT JOIN members m ON m.id = a.member_id
      WHERE t.archived_at IS NULL
      GROUP BY t.id
      ORDER BY t.created_at DESC
      LIMIT ${Math.max(1, Math.min(500, Math.floor(limit)))}`,
  );
  return rows.map((row) => ({
    id: String(row.id),
    title: String(row.title),
    description: String(row.description),
    priority: row.priority as TaskPriority,
    dueDate: (row.due_date as string | null) ?? null,
    meetingId: (row.meeting_id as string | null) ?? null,
    createdByName: String(row.created_by_name),
    createdAt: iso(row.created_at),
    assignees: asJson<{ memberId: string; name: string; status: TaskStatus; completedAt: string | null }[]>(row.assignees, []),
  }));
}

/* ------------------------------ Announcements ------------------------------ */

export type Announcement = { id: string; title: string; body: string; pinned: boolean; authorName: string; authorId: string | null; createdAt: string };

export async function listAnnouncements(limit = 30): Promise<Announcement[]> {
  const rows = await sql<Record<string, unknown>>(
    `SELECT id, title, body, pinned, author_id, author_name, created_at
       FROM portal_announcements ORDER BY pinned DESC, created_at DESC LIMIT ${Math.max(1, Math.min(100, Math.floor(limit)))}`,
  );
  return rows.map((row) => ({
    id: String(row.id),
    title: String(row.title),
    body: String(row.body),
    pinned: row.pinned === true,
    authorId: (row.author_id as string | null) ?? null,
    authorName: String(row.author_name),
    createdAt: iso(row.created_at),
  }));
}

/* ---------------------------------- Roster ---------------------------------- */

export type RosterMember = {
  id: string;
  code: string;
  fullName: string;
  positionName: string;
  departmentName: string;
  otherDepartmentNames: string[];
  role: "member" | "president";
  since: string | null;
  online: boolean;
  inMeeting: boolean;
  /** Only filled in for leads and the administrator. */
  email: string | null;
};

export async function listRoster(actor: PortalActor): Promise<RosterMember[]> {
  const rows = await sql<Record<string, unknown>>(
    `SELECT m.id, m.member_number, m.full_name, m.email, m.portal_role, m.start_date,
            p.name AS position_name, d.name AS department_name,
            EXISTS (SELECT 1 FROM sessions s WHERE s.member_id = m.id AND s.kind = 'member'
                       AND s.expires_at > now() AND s.last_seen_at > now() - interval '5 minutes') AS online,
            EXISTS (SELECT 1 FROM portal_meeting_attendance a JOIN portal_meetings pm ON pm.id = a.meeting_id
                     WHERE a.member_id = m.id AND a.left_at IS NULL AND pm.status = 'live') AS in_meeting
       FROM members m
       JOIN positions p ON p.id = m.position_id
       JOIN departments d ON d.id = m.department_id
      WHERE m.status = 'active'
      ORDER BY p.sort_order, lower(m.full_name)`,
  );
  const others = await sql<{ member_id: string; name: string }>(
    `SELECT md.member_id, d.name FROM member_departments md JOIN departments d ON d.id = md.department_id
      ORDER BY d.sort_order, lower(d.name)`,
  );
  const byMember = new Map<string, string[]>();
  for (const row of others) byMember.set(row.member_id, [...(byMember.get(row.member_id) ?? []), row.name]);
  return rows.map((row) => ({
    id: String(row.id),
    code: memberCode(Number(row.member_number)),
    fullName: String(row.full_name),
    positionName: String(row.position_name),
    departmentName: String(row.department_name),
    otherDepartmentNames: byMember.get(String(row.id)) ?? [],
    role: row.portal_role === "president" ? "president" : "member",
    since: (row.start_date as string | null) ?? null,
    online: row.online === true,
    inMeeting: row.in_meeting === true,
    email: actor.isLead ? ((row.email as string | null) ?? null) : null,
  }));
}

/* --------------------------------- Meetings --------------------------------- */

export type MeetingListItem = {
  id: string;
  title: string;
  kind: MeetingKind;
  status: MeetingStatus;
  startsAt: string;
  durationMinutes: number;
  departmentName: string | null;
  location: string;
  hostName: string;
  going: number;
  attended: number;
  myRsvp: RsvpResponse | null;
};

export async function listMeetings(actor: PortalActor, limit = 120): Promise<MeetingListItem[]> {
  const filter = departmentFilter(actor);
  const rows = await sql<Record<string, unknown>>(
    `SELECT m.id, m.title, m.kind, m.status, m.starts_at, m.duration_minutes, m.location, m.host_name, d.name AS department_name,
            (SELECT count(*)::int FROM portal_meeting_rsvps r WHERE r.meeting_id = m.id AND r.response = 'going') AS going,
            (SELECT count(*)::int FROM portal_meeting_attendance a WHERE a.meeting_id = m.id) AS attended,
            (SELECT r.response FROM portal_meeting_rsvps r WHERE r.meeting_id = m.id AND r.member_id = $1::uuid) AS my_rsvp
       FROM portal_meetings m LEFT JOIN departments d ON d.id = m.department_id
      WHERE m.department_id IS NULL OR $2::boolean OR m.department_id::text = ANY($3::text[])
      ORDER BY m.starts_at DESC
      LIMIT ${Math.max(1, Math.min(300, Math.floor(limit)))}`,
    [actor.memberId, filter.lead, filter.ids],
  );
  return rows.map((row) => ({
    id: String(row.id),
    title: String(row.title),
    kind: row.kind as MeetingKind,
    status: row.status as MeetingStatus,
    startsAt: iso(row.starts_at),
    durationMinutes: Number(row.duration_minutes),
    departmentName: (row.department_name as string | null) ?? null,
    location: String(row.location),
    hostName: String(row.host_name),
    going: Number(row.going),
    attended: Number(row.attended),
    myRsvp: (row.my_rsvp as RsvpResponse | null) ?? null,
  }));
}

export type AgendaItem = {
  id: string;
  position: number;
  title: string;
  minutes: number;
  status: "pending" | "current" | "done";
  startedAt: string | null;
};
export type PollView = {
  id: string;
  question: string;
  options: string[];
  anonymous: boolean;
  status: "open" | "closed";
  counts: number[];
  total: number;
  myVote: number | null;
  /** Non-anonymous polls only: who chose what. */
  voters: { name: string; option: number }[];
};
export type MeetingPost = { id: string; kind: "note" | "chat"; memberId: string | null; name: string; body: string; createdAt: string };

export type MeetingDetail = {
  id: string;
  title: string;
  kind: MeetingKind;
  status: MeetingStatus;
  description: string;
  departmentId: string | null;
  departmentName: string | null;
  location: string;
  joinUrl: string;
  startsAt: string;
  durationMinutes: number;
  hostId: string | null;
  hostName: string;
  createdByName: string;
  startedAt: string | null;
  endedAt: string | null;
  currentAgendaId: string | null;
  notes: string;
  notesVersion: number;
  notesUpdatedBy: string | null;
  summary: string;
  serverNow: string;
  agenda: AgendaItem[];
  rsvps: { memberId: string; name: string; response: RsvpResponse }[];
  attendance: { memberId: string; name: string; joinedAt: string; leftAt: string | null }[];
  hands: { memberId: string; name: string; topic: string; raisedAt: string }[];
  polls: PollView[];
  actionItems: { id: string; title: string; dueDate: string | null; assignees: { name: string; status: TaskStatus }[] }[];
  posts: MeetingPost[];
  myRsvp: RsvpResponse | null;
  iAmIn: boolean;
  myHandUp: boolean;
};

export async function getMeeting(actor: PortalActor, id: string): Promise<MeetingDetail | null> {
  const row = await sqlOne<Record<string, unknown>>(
    `SELECT m.*, d.name AS department_name, now() AS server_now
       FROM portal_meetings m LEFT JOIN departments d ON d.id = m.department_id WHERE m.id = $1`,
    [id],
  );
  if (!row) return null;
  const departmentId = (row.department_id as string | null) ?? null;
  // Department-only meetings are invisible (not just locked) to everyone else.
  if (departmentId !== null && !actor.isAdmin && !actor.isPresident && !actor.departmentIds.includes(departmentId)) return null;

  const [agenda, rsvps, attendance, hands, polls, votes, tasks] = await Promise.all([
    sql<Record<string, unknown>>(
      "SELECT id, position, title, minutes, status, started_at FROM portal_meeting_agenda WHERE meeting_id = $1 ORDER BY position, id",
      [id],
    ),
    sql<Record<string, unknown>>(
      `SELECT r.member_id, m.full_name, r.response FROM portal_meeting_rsvps r JOIN members m ON m.id = r.member_id
        WHERE r.meeting_id = $1 ORDER BY lower(m.full_name)`,
      [id],
    ),
    sql<Record<string, unknown>>(
      `SELECT a.member_id, m.full_name, a.joined_at, a.left_at FROM portal_meeting_attendance a JOIN members m ON m.id = a.member_id
        WHERE a.meeting_id = $1 ORDER BY a.joined_at`,
      [id],
    ),
    sql<Record<string, unknown>>(
      `SELECT h.member_id, m.full_name, h.topic, h.raised_at FROM portal_meeting_hands h JOIN members m ON m.id = h.member_id
        WHERE h.meeting_id = $1 ORDER BY h.raised_at`,
      [id],
    ),
    sql<Record<string, unknown>>(
      "SELECT id, question, options, anonymous, status FROM portal_meeting_polls WHERE meeting_id = $1 ORDER BY created_at, id",
      [id],
    ),
    sql<Record<string, unknown>>(
      `SELECT v.poll_id, v.member_id, v.option_index, m.full_name
         FROM portal_meeting_votes v JOIN portal_meeting_polls p ON p.id = v.poll_id JOIN members m ON m.id = v.member_id
        WHERE p.meeting_id = $1`,
      [id],
    ),
    sql<Record<string, unknown>>(
      `SELECT t.id, t.title, t.due_date,
              coalesce(json_agg(json_build_object('name', m.full_name, 'status', a.status) ORDER BY m.full_name)
                       FILTER (WHERE a.member_id IS NOT NULL), '[]'::json) AS assignees
         FROM portal_tasks t
         LEFT JOIN portal_task_assignees a ON a.task_id = t.id
         LEFT JOIN members m ON m.id = a.member_id
        WHERE t.meeting_id = $1 AND t.archived_at IS NULL GROUP BY t.id ORDER BY t.created_at`,
      [id],
    ),
  ]);

  const posts = await sql<Record<string, unknown>>(
    "SELECT id, kind, member_id, member_name, body, created_at FROM portal_meeting_posts WHERE meeting_id = $1 ORDER BY created_at, id LIMIT 1000",
    [id],
  );

  const me = actor.memberId;
  return {
    id: String(row.id),
    title: String(row.title),
    kind: row.kind as MeetingKind,
    status: row.status as MeetingStatus,
    description: String(row.description),
    departmentId,
    departmentName: (row.department_name as string | null) ?? null,
    location: String(row.location),
    joinUrl: String(row.join_url),
    startsAt: iso(row.starts_at),
    durationMinutes: Number(row.duration_minutes),
    hostId: (row.host_id as string | null) ?? null,
    hostName: String(row.host_name),
    createdByName: String(row.created_by_name),
    startedAt: isoOrNull(row.started_at),
    endedAt: isoOrNull(row.ended_at),
    currentAgendaId: (row.current_agenda_id as string | null) ?? null,
    notes: String(row.notes),
    notesVersion: Number(row.notes_version),
    notesUpdatedBy: (row.notes_updated_by as string | null) ?? null,
    summary: String(row.summary),
    serverNow: iso(row.server_now),
    posts: posts.map((item) => ({
      id: String(item.id),
      kind: item.kind === "chat" ? "chat" : "note",
      memberId: (item.member_id as string | null) ?? null,
      name: String(item.member_name),
      body: String(item.body),
      createdAt: iso(item.created_at),
    })),
    agenda: agenda.map((item) => ({
      id: String(item.id),
      position: Number(item.position),
      title: String(item.title),
      minutes: Number(item.minutes),
      status: item.status as AgendaItem["status"],
      startedAt: isoOrNull(item.started_at),
    })),
    rsvps: rsvps.map((item) => ({ memberId: String(item.member_id), name: String(item.full_name), response: item.response as RsvpResponse })),
    attendance: attendance.map((item) => ({
      memberId: String(item.member_id),
      name: String(item.full_name),
      joinedAt: iso(item.joined_at),
      leftAt: isoOrNull(item.left_at),
    })),
    hands: hands.map((item) => ({
      memberId: String(item.member_id),
      name: String(item.full_name),
      topic: String(item.topic),
      raisedAt: iso(item.raised_at),
    })),
    polls: polls.map((poll) => {
      const options = asJson<string[]>(poll.options, []);
      const mine = votes.filter((vote) => vote.poll_id === poll.id);
      const counts = options.map((_, index) => mine.filter((vote) => Number(vote.option_index) === index).length);
      const anonymous = poll.anonymous === true;
      return {
        id: String(poll.id),
        question: String(poll.question),
        options,
        anonymous,
        status: poll.status as "open" | "closed",
        counts,
        total: mine.length,
        myVote: me ? (mine.find((vote) => vote.member_id === me)?.option_index as number | undefined) ?? null : null,
        voters: anonymous ? [] : mine.map((vote) => ({ name: String(vote.full_name), option: Number(vote.option_index) })),
      };
    }),
    actionItems: tasks.map((task) => ({
      id: String(task.id),
      title: String(task.title),
      dueDate: (task.due_date as string | null) ?? null,
      assignees: asJson<{ name: string; status: TaskStatus }[]>(task.assignees, []),
    })),
    myRsvp: me ? ((rsvps.find((item) => item.member_id === me)?.response as RsvpResponse | undefined) ?? null) : null,
    iAmIn: me ? attendance.some((item) => item.member_id === me && !item.left_at) : false,
    myHandUp: me ? hands.some((item) => item.member_id === me) : false,
  };
}

/* ---------------------------------- Hiring ---------------------------------- */

export type Opening = {
  id: string;
  title: string;
  departmentId: string | null;
  departmentName: string | null;
  description: string;
  status: "open" | "closed";
  createdByName: string;
  createdAt: string;
};

export async function listOpenings(actor: PortalActor): Promise<Opening[]> {
  const rows = await sql<Record<string, unknown>>(
    `SELECT o.id, o.title, o.department_id, d.name AS department_name, o.description, o.status, o.created_by_name, o.created_at
       FROM portal_openings o LEFT JOIN departments d ON d.id = o.department_id
      WHERE o.status = 'open' OR $1::boolean
      ORDER BY (o.status = 'open') DESC, o.created_at DESC LIMIT 100`,
    [actor.isLead],
  );
  return rows.map((row) => ({
    id: String(row.id),
    title: String(row.title),
    departmentId: (row.department_id as string | null) ?? null,
    departmentName: (row.department_name as string | null) ?? null,
    description: String(row.description),
    status: row.status as "open" | "closed",
    createdByName: String(row.created_by_name),
    createdAt: iso(row.created_at),
  }));
}

export type ReferralSummary = {
  id: string;
  referrerId: string | null;
  referrerName: string;
  candidateName: string;
  /** Only for people allowed to work the referral. */
  candidateEmail: string | null;
  openingTitle: string | null;
  interestDepartment: string | null;
  stage: ReferralStage;
  assignedToName: string | null;
  interviewAt: string | null;
  erased: boolean;
  checklistDone: number;
  stageChangedAt: string;
  createdAt: string;
  /** The viewer may move this referral, add notes, and see contact details. */
  canManage: boolean;
};

type ReferralRow = Record<string, unknown>;

const REFERRAL_SELECT = `
  SELECT r.id, r.referrer_id, r.referrer_name, r.candidate_name, r.candidate_email, r.stage, r.assigned_to_name, r.interview_at,
         r.erased_at, r.checklist, r.stage_changed_at, r.created_at, r.relationship, r.reason, r.version, r.opening_id,
         o.title AS opening_title, d.name AS interest_department
    FROM portal_referrals r
    LEFT JOIN portal_openings o ON o.id = r.opening_id
    LEFT JOIN departments d ON d.id = r.interest_department_id`;

function mapReferral(actor: PortalActor, row: ReferralRow): ReferralSummary {
  const referrerId = (row.referrer_id as string | null) ?? null;
  const canManage = canManageReferral(actor, { referrerId });
  return {
    id: String(row.id),
    referrerId,
    referrerName: String(row.referrer_name),
    candidateName: String(row.candidate_name),
    candidateEmail: canManage ? ((row.candidate_email as string | null) ?? null) : null,
    openingTitle: (row.opening_title as string | null) ?? null,
    interestDepartment: (row.interest_department as string | null) ?? null,
    stage: row.stage as ReferralStage,
    assignedToName: (row.assigned_to_name as string | null) ?? null,
    interviewAt: isoOrNull(row.interview_at),
    erased: Boolean(row.erased_at),
    checklistDone: Object.keys(asJson<Record<string, unknown>>(row.checklist, {})).length,
    stageChangedAt: iso(row.stage_changed_at),
    createdAt: iso(row.created_at),
    canManage,
  };
}

/** Leads see every referral; members see only the ones they made. */
export async function listReferrals(actor: PortalActor): Promise<ReferralSummary[]> {
  const rows = await sql<ReferralRow>(
    `${REFERRAL_SELECT}
      WHERE $1::boolean OR r.referrer_id = $2::uuid
      ORDER BY r.updated_at DESC LIMIT 400`,
    [actor.isLead, actor.memberId],
  );
  return rows.map((row) => mapReferral(actor, row));
}

export type ReferralEvent = {
  id: string;
  kind: string;
  actorName: string;
  fromStage: ReferralStage | null;
  toStage: ReferralStage | null;
  body: string;
  createdAt: string;
};
export type ReferralDetail = ReferralSummary & {
  relationship: string;
  reason: string;
  version: number;
  checklist: Record<string, { at: string; by: string }>;
  /** The history and internal notes: leads and the administrator only. */
  events: ReferralEvent[];
};

export async function getReferral(actor: PortalActor, id: string): Promise<ReferralDetail | null> {
  const row = await sqlOne<ReferralRow>(`${REFERRAL_SELECT} WHERE r.id = $1`, [id]);
  if (!row) return null;
  const referrerId = (row.referrer_id as string | null) ?? null;
  // Neither a lead nor the referrer: the referral does not exist as far as this person can tell.
  if (!actor.isLead && !(actor.memberId !== null && referrerId === actor.memberId)) return null;
  const summary = mapReferral(actor, row);
  const events = actor.isLead
    ? await sql<Record<string, unknown>>(
        `SELECT id, kind, actor_name, from_stage, to_stage, body, created_at
           FROM portal_referral_events WHERE referral_id = $1 ORDER BY created_at DESC, id DESC LIMIT 200`,
        [id],
      )
    : [];
  return {
    ...summary,
    relationship: summary.canManage || summary.referrerId === actor.memberId ? String(row.relationship) : "",
    reason: summary.canManage || summary.referrerId === actor.memberId ? String(row.reason) : "",
    version: Number(row.version),
    checklist: summary.canManage ? asJson<Record<string, { at: string; by: string }>>(row.checklist, {}) : {},
    events: events.map((event) => ({
      id: String(event.id),
      kind: String(event.kind),
      actorName: String(event.actor_name),
      fromStage: (event.from_stage as ReferralStage | null) ?? null,
      toStage: (event.to_stage as ReferralStage | null) ?? null,
      body: String(event.body),
      createdAt: iso(event.created_at),
    })),
  };
}

/* -------------------------------- Dashboard --------------------------------- */

export type DashboardData = {
  myTasks: MyTask[];
  taskCounts: { open: number; overdue: number; doneThisWeek: number; done: number };
  live: MeetingListItem[];
  upcoming: MeetingListItem[];
  announcements: Announcement[];
  clubStats: { activeMembers: number; departments: number; online: number };
  myHours: number;
  lead: { newReferrals: number; inPipeline: number; hiredToOnboard: number; overdueTeamTasks: number } | null;
};

export async function getDashboard(actor: PortalActor): Promise<DashboardData> {
  const today = todayInAppTimeZone();
  const [myTasks, meetings, announcements, club, hours, lead] = await Promise.all([
    actor.memberId ? listMyTasks(actor.memberId) : Promise.resolve([] as MyTask[]),
    listMeetings(actor, 60),
    listAnnouncements(5),
    sqlOne<{ active: number; departments: number; online: number }>(
      `SELECT (SELECT count(*)::int FROM members WHERE status = 'active') AS active,
              (SELECT count(*)::int FROM departments) AS departments,
              (SELECT count(DISTINCT s.member_id)::int FROM sessions s JOIN members m ON m.id = s.member_id
                WHERE s.kind = 'member' AND m.status = 'active' AND s.expires_at > now()
                  AND s.last_seen_at > now() - interval '5 minutes') AS online`,
    ),
    actor.memberId
      ? sqlOne<{ total: number }>("SELECT coalesce(sum(hours), 0) AS total FROM volunteer_hours WHERE member_id = $1", [actor.memberId])
      : Promise.resolve(null),
    actor.isLead
      ? sqlOne<{ new_referrals: number; in_pipeline: number; to_onboard: number; overdue: number }>(
          `SELECT (SELECT count(*)::int FROM portal_referrals WHERE stage = 'referred') AS new_referrals,
                  (SELECT count(*)::int FROM portal_referrals WHERE stage IN ('referred', 'screening', 'interview', 'offer')) AS in_pipeline,
                  (SELECT count(*)::int FROM portal_referrals WHERE stage = 'hired' AND (SELECT count(*) FROM jsonb_object_keys(checklist)) < 6) AS to_onboard,
                  (SELECT count(DISTINCT a.task_id)::int FROM portal_task_assignees a JOIN portal_tasks t ON t.id = a.task_id
                    WHERE t.archived_at IS NULL AND a.status <> 'done' AND t.due_date < $1::date) AS overdue`,
          [today],
        )
      : Promise.resolve(null),
  ]);
  const open = myTasks.filter((task) => task.status !== "done");
  const weekAgo = Date.now() - 7 * 86_400_000;
  return {
    myTasks: open.slice(0, 6),
    taskCounts: {
      open: open.length,
      overdue: open.filter((task) => task.dueDate !== null && task.dueDate < today).length,
      doneThisWeek: myTasks.filter((task) => task.status === "done" && task.completedAt && new Date(task.completedAt).getTime() > weekAgo).length,
      done: myTasks.length - open.length,
    },
    live: meetings.filter((meeting) => meeting.status === "live"),
    upcoming: meetings
      .filter((meeting) => meeting.status === "scheduled" && new Date(meeting.startsAt).getTime() > Date.now() - 2 * 3_600_000)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .slice(0, 4),
    announcements,
    clubStats: { activeMembers: club?.active ?? 0, departments: club?.departments ?? 0, online: club?.online ?? 0 },
    myHours: Number(hours?.total ?? 0),
    lead: lead
      ? { newReferrals: lead.new_referrals, inPipeline: lead.in_pipeline, hiredToOnboard: lead.to_onboard, overdueTeamTasks: lead.overdue }
      : null,
  };
}

/* ----------------------------- Administrator view ---------------------------- */

export type PortalAdminMember = { id: string; code: string; fullName: string; positionName: string; departmentName: string; role: "member" | "president" };

export async function listPortalAdminMembers(): Promise<PortalAdminMember[]> {
  const rows = await sql<Record<string, unknown>>(
    `SELECT m.id, m.member_number, m.full_name, m.portal_role, p.name AS position_name, d.name AS department_name
       FROM members m JOIN positions p ON p.id = m.position_id JOIN departments d ON d.id = m.department_id
      WHERE m.status = 'active' ORDER BY (m.portal_role = 'president') DESC, lower(m.full_name)`,
  );
  return rows.map((row) => ({
    id: String(row.id),
    code: memberCode(Number(row.member_number)),
    fullName: String(row.full_name),
    positionName: String(row.position_name),
    departmentName: String(row.department_name),
    role: row.portal_role === "president" ? "president" : "member",
  }));
}

export async function getPortalAdminStats() {
  const row = await sqlOne<Record<string, number>>(
    `SELECT (SELECT count(*)::int FROM portal_task_assignees a JOIN portal_tasks t ON t.id = a.task_id
              WHERE t.archived_at IS NULL AND a.status <> 'done') AS open_tasks,
            (SELECT count(*)::int FROM portal_meetings WHERE status = 'live') AS live_meetings,
            (SELECT count(*)::int FROM portal_meetings WHERE status = 'scheduled' AND starts_at > now()) AS upcoming_meetings,
            (SELECT count(*)::int FROM portal_referrals WHERE stage IN ('referred', 'screening', 'interview', 'offer')) AS pipeline,
            (SELECT count(*)::int FROM portal_referrals WHERE stage = 'hired') AS hired,
            (SELECT count(*)::int FROM members WHERE status = 'active' AND portal_role = 'president') AS leads`,
  );
  return {
    openTasks: row?.open_tasks ?? 0,
    liveMeetings: row?.live_meetings ?? 0,
    upcomingMeetings: row?.upcoming_meetings ?? 0,
    pipeline: row?.pipeline ?? 0,
    hired: row?.hired ?? 0,
    leads: row?.leads ?? 0,
  };
}
