import { CalendarDays, CheckCircle2, CircleDot, Clock, Heart, MessageSquare, Radio, UserPlus, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AnnouncementList, NewAnnouncementButton } from "@/components/portal/announcements";
import { TaskRow } from "@/components/portal/tasks";
import { ButtonLink } from "@/components/ui/button";
import { Badge, EmptyState, PageHeader, Panel } from "@/components/ui/primitives";
import { formatDateTimeShort, formatHours, greeting } from "@/lib/format";
import { MEETING_KIND_LABELS } from "@/lib/portal";
import { requirePortalPage } from "@/lib/server/portal";
import { getDashboard } from "@/lib/server/portal-data";
import { getHomeExtras } from "@/lib/server/portal-extras";
import { NotificationsList } from "@/components/portal/notifications-list";

export const metadata: Metadata = { title: "Home" };

function Stat({ label, value, tone }: { label: string; value: string | number; tone?: "danger" }) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-surface px-4 py-3 shadow-panel">
      <p className="text-[12px] font-medium text-zinc-500">{label}</p>
      <p className={`tabular mt-0.5 font-serif text-[26px] leading-tight font-medium ${tone === "danger" ? "text-red-700" : "text-zinc-950"}`}>{value}</p>
    </div>
  );
}

export default async function PortalHome() {
  const actor = await requirePortalPage();
  const [data, extras] = await Promise.all([getDashboard(actor), getHomeExtras(actor.memberId)]);
  const first = actor.name.trim().split(/\s+/)[0];
  return (
    <>
      <PageHeader eyebrow="Member portal" title={`${greeting()}, ${first}`} display description="Your tasks, the meetings coming up, and who is around the club." />

      {data.live.length > 0 && (
        <div className="mb-6 space-y-2">
          {data.live.map((meeting) => (
            <Link
              key={meeting.id}
              href={`/live/meetings/${meeting.id}`}
              className="flex items-center justify-between gap-3 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-emerald-900 hover:bg-emerald-100"
            >
              <span className="flex items-center gap-2 text-[14px] font-semibold">
                <Radio className="size-4 animate-pulse" /> {meeting.title} is live now
              </span>
              <span className="text-[13px] font-medium">Join the room →</span>
            </Link>
          ))}
        </div>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Open tasks" value={data.taskCounts.open} />
        <Stat label="Overdue" value={data.taskCounts.overdue} tone={data.taskCounts.overdue > 0 ? "danger" : undefined} />
        <Stat label="Completed" value={data.taskCounts.done} />
        <Stat label="My volunteer hours" value={formatHours(data.myHours)} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Panel
            title="My tasks"
            description="What you need to do next."
            actions={<ButtonLink href="/live/tasks" size="xs">All tasks</ButtonLink>}
          >
            {data.myTasks.length === 0 ? (
              <EmptyState icon={<CheckCircle2 />} title="You're all caught up" description="New tasks from your leads show up here." />
            ) : (
              <ul className="divide-y divide-zinc-200">
                {data.myTasks.map((task) => (
                  <TaskRow key={task.id} task={task} compact />
                ))}
              </ul>
            )}
          </Panel>

          {actor.memberId && (
            <Panel title="Notifications" actions={<ButtonLink href="/live/notifications" size="xs">See all</ButtonLink>}>
              <NotificationsList items={extras.notifications} compact />
            </Panel>
          )}

          <Panel title="Announcements" actions={actor.isLead ? <NewAnnouncementButton /> : <ButtonLink href="/live/announcements" size="xs">View all</ButtonLink>}>
            <AnnouncementList items={data.announcements} isLead={actor.isLead} />
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel title="Coming up" actions={<ButtonLink href="/live/meetings" size="xs">Meetings</ButtonLink>}>
            {data.upcoming.length === 0 ? (
              <EmptyState icon={<CalendarDays />} title="Nothing scheduled" />
            ) : (
              <ul className="divide-y divide-zinc-200">
                {data.upcoming.map((meeting) => (
                  <li key={meeting.id}>
                    <Link href={`/live/meetings/${meeting.id}`} className="block px-4 py-3 hover:bg-zinc-50">
                      <p className="flex items-center gap-2 text-[13.5px] font-medium text-zinc-900">
                        {meeting.title} <Badge>{MEETING_KIND_LABELS[meeting.kind]}</Badge>
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-zinc-500">
                        <Clock className="size-3.5" /> {formatDateTimeShort(meeting.startsAt)}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {extras.conversations.length > 0 && (
            <Panel title="Unread messages" actions={<ButtonLink href="/live/messages" size="xs">Inbox</ButtonLink>}>
              <ul className="divide-y divide-zinc-200">
                {extras.conversations.map((c) => (
                  <li key={c.otherId}>
                    <Link href={`/live/messages?with=${c.otherId}`} className="flex items-center gap-2 px-4 py-3 hover:bg-zinc-50">
                      <MessageSquare className="size-4 text-zinc-400" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13.5px] font-medium text-zinc-900">{c.otherName}</span>
                        <span className="block truncate text-[12.5px] text-zinc-500">{c.lastBody}</span>
                      </span>
                      <Badge tone="brand">{c.unread}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          {extras.kudos.length > 0 && (
            <Panel title="Recent kudos" actions={<ButtonLink href="/live/recognition" size="xs">Recognition</ButtonLink>}>
              <ul className="divide-y divide-zinc-200">
                {extras.kudos.map((k) => (
                  <li key={k.id} className="px-4 py-3">
                    <p className="flex items-center gap-1.5 text-[12.5px] text-zinc-600">
                      <Heart className="size-3.5 text-rose-500" /> {k.fromName} to {k.toName}
                    </p>
                    <p className="mt-0.5 text-[13px] text-zinc-800">{k.message}</p>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          <Panel title="The club" actions={<ButtonLink href="/live/members" size="xs">Who&apos;s here</ButtonLink>}>
            <dl className="grid grid-cols-3 divide-x divide-zinc-200 text-center">
              <div className="px-2 py-3">
                <dt className="text-[11.5px] text-zinc-500">Members</dt>
                <dd className="tabular font-serif text-[22px] font-medium">{data.clubStats.activeMembers}</dd>
              </div>
              <div className="px-2 py-3">
                <dt className="text-[11.5px] text-zinc-500">Departments</dt>
                <dd className="tabular font-serif text-[22px] font-medium">{data.clubStats.departments}</dd>
              </div>
              <div className="px-2 py-3">
                <dt className="flex items-center justify-center gap-1 text-[11.5px] text-zinc-500">
                  <CircleDot className="size-3 text-emerald-500" /> Online
                </dt>
                <dd className="tabular font-serif text-[22px] font-medium">{data.clubStats.online}</dd>
              </div>
            </dl>
          </Panel>

          {data.lead && (
            <Panel title="Lead desk" description="Things that need a lead's attention.">
              <ul className="divide-y divide-zinc-200 text-[13.5px]">
                <li>
                  <Link href="/live/hiring" className="flex items-center justify-between px-4 py-3 hover:bg-zinc-50">
                    <span className="flex items-center gap-2"><UserPlus className="size-4 text-zinc-400" /> New referrals to review</span>
                    <Badge tone={data.lead.newReferrals ? "warning" : "neutral"}>{data.lead.newReferrals}</Badge>
                  </Link>
                </li>
                <li>
                  <Link href="/live/hiring" className="flex items-center justify-between px-4 py-3 hover:bg-zinc-50">
                    <span className="flex items-center gap-2"><Users className="size-4 text-zinc-400" /> New hires to onboard</span>
                    <Badge tone={data.lead.hiredToOnboard ? "info" : "neutral"}>{data.lead.hiredToOnboard}</Badge>
                  </Link>
                </li>
                <li>
                  <Link href="/live/tasks?view=team" className="flex items-center justify-between px-4 py-3 hover:bg-zinc-50">
                    <span className="flex items-center gap-2"><Clock className="size-4 text-zinc-400" /> Overdue team tasks</span>
                    <Badge tone={data.lead.overdueTeamTasks ? "danger" : "neutral"}>{data.lead.overdueTeamTasks}</Badge>
                  </Link>
                </li>
              </ul>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
