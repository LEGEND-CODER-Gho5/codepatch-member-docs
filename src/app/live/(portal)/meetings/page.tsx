import { CalendarDays, MapPin, Radio, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ScheduleMeetingButton } from "@/components/portal/meeting-form";
import { Badge, EmptyState, PageHeader, Panel } from "@/components/ui/primitives";
import { formatDateTimeShort } from "@/lib/format";
import { canCreateMeeting, MEETING_KIND_LABELS, RSVP_LABELS } from "@/lib/portal";
import { requirePortalPage } from "@/lib/server/portal";
import { listDepartmentOptions, listMeetings, listMemberOptions, type MeetingListItem } from "@/lib/server/portal-data";

export const metadata: Metadata = { title: "Meetings" };

function Item({ m }: { m: MeetingListItem }) {
  return (
    <li>
      <Link href={`/live/meetings/${m.id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-zinc-50">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-[14px] font-medium text-zinc-900">
            {m.title}
            <Badge>{MEETING_KIND_LABELS[m.kind]}</Badge>
            {m.departmentName && <Badge tone="brand">{m.departmentName}</Badge>}
            {m.status === "live" && (
              <Badge tone="success">
                <Radio className="size-3" /> Live
              </Badge>
            )}
            {m.status === "cancelled" && <Badge tone="danger">Cancelled</Badge>}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[12.5px] text-zinc-500">
            <span>{formatDateTimeShort(m.startsAt)}</span>
            <span>Host: {m.hostName}</span>
            {m.location && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3.5" />
                {m.location}
              </span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2 text-[12.5px] text-zinc-500">
          <span className="inline-flex items-center gap-1">
            <Users className="size-3.5" />
            {m.status === "ended" ? `${m.attended} attended` : `${m.going} going`}
          </span>
          {m.myRsvp && <Badge tone={m.myRsvp === "going" ? "success" : "neutral"}>{RSVP_LABELS[m.myRsvp]}</Badge>}
        </div>
      </Link>
    </li>
  );
}

export default async function MeetingsPage() {
  const actor = await requirePortalPage();
  const [meetings, members, departments] = await Promise.all([
    listMeetings(actor),
    actor.isLead ? listMemberOptions() : Promise.resolve([]),
    canCreateMeeting(actor) ? listDepartmentOptions() : Promise.resolve([]),
  ]);
  const myDepartments = actor.isLead ? departments : departments.filter((d) => actor.departmentIds.includes(d.id));
  const live = meetings.filter((m) => m.status === "live");
  const upcoming = meetings.filter((m) => m.status === "scheduled").sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const past = meetings.filter((m) => m.status === "ended" || m.status === "cancelled");
  return (
    <>
      <PageHeader
        title="Meetings & events"
        description="Schedule, RSVP, and run meetings live with an agenda, polls, shared notes, and action items."
        actions={canCreateMeeting(actor) ? <ScheduleMeetingButton isLead={actor.isLead} members={members} departments={myDepartments} /> : undefined}
      />
      <div className="space-y-6">
        {live.length > 0 && (
          <Panel title="Live now">
            <ul className="divide-y divide-zinc-200">{live.map((m) => <Item key={m.id} m={m} />)}</ul>
          </Panel>
        )}
        <Panel title="Upcoming">
          {upcoming.length === 0 ? <EmptyState icon={<CalendarDays />} title="Nothing scheduled" /> : <ul className="divide-y divide-zinc-200">{upcoming.map((m) => <Item key={m.id} m={m} />)}</ul>}
        </Panel>
        <Panel title="Past meetings" description="Open one for its notes, attendance, and action items.">
          {past.length === 0 ? <EmptyState title="No past meetings yet" /> : <ul className="divide-y divide-zinc-200">{past.map((m) => <Item key={m.id} m={m} />)}</ul>}
        </Panel>
      </div>
    </>
  );
}
