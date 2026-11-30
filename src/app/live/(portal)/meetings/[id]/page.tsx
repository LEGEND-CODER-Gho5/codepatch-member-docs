import { ArrowLeft, CalendarDays, MapPin, Radio, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MeetingRoom } from "@/components/portal/meeting-room";
import { Badge, PageHeader } from "@/components/ui/primitives";
import { formatDateTime } from "@/lib/format";
import { canRunMeeting, MEETING_KIND_LABELS } from "@/lib/portal";
import { requirePortalPage } from "@/lib/server/portal";
import { getMeeting, listDepartmentOptions, listMemberOptions } from "@/lib/server/portal-data";
import { isUuid } from "@/lib/validation";

export const metadata: Metadata = { title: "Meeting" };

export default async function MeetingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const actor = await requirePortalPage();
  const meeting = await getMeeting(actor, id);
  if (!meeting) notFound();
  const canRun = canRunMeeting(actor, { hostId: meeting.hostId });
  // The member list is only needed by whoever runs the meeting (check-in, action items, editing).
  const [members, allDepartments] = canRun ? await Promise.all([listMemberOptions(), listDepartmentOptions()]) : [[], []];
  const departments = actor.isLead ? allDepartments : allDepartments.filter((d) => actor.departmentIds.includes(d.id));

  return (
    <>
      <Link href="/live/meetings" className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-zinc-500 hover:text-zinc-900">
        <ArrowLeft className="size-4" /> Meetings
      </Link>
      <PageHeader
        title={meeting.title}
        eyebrow={
          <span className="flex flex-wrap items-center gap-2">
            <Badge>{MEETING_KIND_LABELS[meeting.kind]}</Badge>
            {meeting.departmentName && <Badge tone="brand">{meeting.departmentName} only</Badge>}
            {meeting.status === "live" && (
              <Badge tone="success">
                <Radio className="size-3" /> Live now
              </Badge>
            )}
            {meeting.status === "ended" && <Badge>Ended</Badge>}
            {meeting.status === "cancelled" && <Badge tone="danger">Cancelled</Badge>}
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="size-4" /> {formatDateTime(meeting.startsAt)} · {meeting.durationMinutes} min
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Users className="size-4" /> Host: {meeting.hostName}
            </span>
            {meeting.location && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="size-4" /> {meeting.location}
              </span>
            )}
          </span>
        }
      />
      {meeting.description && <p className="mb-6 max-w-3xl text-[14px] leading-relaxed whitespace-pre-wrap text-zinc-700">{meeting.description}</p>}
      <MeetingRoom meeting={meeting} canRun={canRun} isLead={actor.isLead} isMember={actor.memberId !== null} myId={actor.memberId} members={members} departments={departments} />
    </>
  );
}
