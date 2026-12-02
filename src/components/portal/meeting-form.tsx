"use client";

import { ChevronDown, Plus, Trash2, Video } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createMeetingAction, updateMeetingAction } from "@/actions/portal-meetings";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { MEETING_KIND_LABELS, MEETING_KINDS, type MeetingKind } from "@/lib/portal";
import type { DepartmentOption, MemberOption, MeetingDetail } from "@/lib/server/portal-data";
import { useRun } from "./use-run";

/** "2026-12-01T18:30" in Eastern time, from an ISO instant. */
function toLocalInput(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

const DURATIONS = [15, 30, 45, 60, 90, 120];

export function MeetingFormDialog({
  meeting,
  members,
  departments,
  isLead = true,
  open,
  onClose,
}: {
  meeting?: MeetingDetail;
  members: MemberOption[];
  departments: DepartmentOption[];
  /** Leads can pick any host; other members always host their own meetings. */
  isLead?: boolean;
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const { run, pending } = useRun();
  const [title, setTitle] = useState(meeting?.title ?? "");
  const [startsAt, setStartsAt] = useState(meeting ? toLocalInput(meeting.startsAt) : "");
  const [duration, setDuration] = useState(String(meeting?.durationMinutes ?? 60));
  const [showMore, setShowMore] = useState(Boolean(meeting));
  const [kind, setKind] = useState<MeetingKind>(meeting?.kind ?? "meeting");
  const [departmentId, setDepartmentId] = useState(meeting?.departmentId ?? "");
  const [hostId, setHostId] = useState(meeting?.hostId ?? "");
  const [location, setLocation] = useState(meeting?.location ?? "");
  const [description, setDescription] = useState(meeting?.description ?? "");
  const [agenda, setAgenda] = useState<{ title: string; minutes: string }[]>(
    meeting?.agenda.map((item) => ({ title: item.title, minutes: String(item.minutes) })) ?? [],
  );

  async function submit() {
    // The video room is created automatically, so no call link is sent (an older meeting's link is left as it was).
    const payload = {
      title,
      kind,
      startsAt,
      durationMinutes: Number(duration),
      departmentId: departmentId || null,
      hostId: isLead ? hostId || null : null,
      location,
      description,
      agenda: agenda.filter((item) => item.title.trim()),
    };
    if (meeting) {
      const ok = await run(() => updateMeetingAction({ meetingId: meeting.id, ...payload }), { success: "Meeting updated" });
      if (ok) onClose();
    } else {
      await run(() => createMeetingAction(payload), {
        success: "Meeting scheduled",
        refresh: false,
        onOk: (data) => {
          onClose();
          router.push(`/live/meetings/${data.meetingId}`);
        },
      });
    }
  }

  const durationOptions = DURATIONS.includes(Number(duration)) ? DURATIONS : [...DURATIONS, Number(duration)].sort((a, b) => a - b);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={meeting ? "Edit meeting" : "Schedule a meeting"}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={pending || !title.trim() || !startsAt} onClick={submit}>
            {meeting ? "Save changes" : "Schedule"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Title" htmlFor="m-title">
          <Input id="m-title" maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
        </Field>
        <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
          <Field label="Starts (Eastern time)" htmlFor="m-start">
            <Input id="m-start" type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
          </Field>
          <Field label="Length" htmlFor="m-dur">
            <Select id="m-dur" value={duration} onChange={(e) => setDuration(e.target.value)}>
              {durationOptions.map((m) => (
                <option key={m} value={m}>
                  {m} min
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <p className="flex items-center gap-2 rounded-md bg-zinc-50 px-3 py-2 text-[12.5px] text-zinc-600">
          <Video className="size-4 shrink-0" /> A private video room is created for you automatically. Just press Start when it&apos;s time.
        </p>

        <button type="button" className="inline-flex items-center gap-1 text-[13px] font-medium text-brand-700 hover:underline" aria-expanded={showMore} onClick={() => setShowMore((v) => !v)}>
          <ChevronDown className={`size-4 transition-transform ${showMore ? "rotate-180" : ""}`} /> More options
        </button>

        {showMore && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Type" htmlFor="m-kind">
                <Select id="m-kind" value={kind} onChange={(e) => setKind(e.target.value as MeetingKind)}>
                  {MEETING_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {MEETING_KIND_LABELS[k]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Who can see it" htmlFor="m-dept">
                <Select id="m-dept" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                  <option value="">Everyone</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} only
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className={isLead ? "grid gap-4 sm:grid-cols-2" : ""}>
              {isLead && (
                <Field label="Host" htmlFor="m-host" hint="The host runs the live room.">
                  <Select id="m-host" value={hostId} onChange={(e) => setHostId(e.target.value)}>
                    <option value="">Me</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.fullName}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
              <Field label="In-person place" htmlFor="m-loc" optional>
                <Input id="m-loc" maxLength={200} value={location} onChange={(e) => setLocation(e.target.value)} />
              </Field>
            </div>
            <Field label="Description" htmlFor="m-desc" optional>
              <Textarea id="m-desc" rows={3} maxLength={3000} value={description} onChange={(e) => setDescription(e.target.value)} />
            </Field>
            <fieldset className="space-y-2">
              <legend className="text-[12.5px] font-medium text-zinc-700">Agenda</legend>
              {agenda.map((item, index) => (
                <div key={index} className="flex gap-2">
                  <Input
                    aria-label={`Agenda item ${index + 1}`}
                    maxLength={200}
                    placeholder="Topic"
                    value={item.title}
                    onChange={(e) => setAgenda(agenda.map((a, i) => (i === index ? { ...a, title: e.target.value } : a)))}
                  />
                  <Input
                    aria-label="Minutes"
                    className="w-20"
                    type="number"
                    min={1}
                    max={240}
                    value={item.minutes}
                    onChange={(e) => setAgenda(agenda.map((a, i) => (i === index ? { ...a, minutes: e.target.value } : a)))}
                  />
                  <Button variant="ghost" size="sm" aria-label="Remove" onClick={() => setAgenda(agenda.filter((_, i) => i !== index))}>
                    <Trash2 />
                  </Button>
                </div>
              ))}
              <Button size="xs" onClick={() => setAgenda([...agenda, { title: "", minutes: "5" }])}>
                <Plus /> Add agenda item
              </Button>
            </fieldset>
          </div>
        )}
      </div>
    </Dialog>
  );
}

export function ScheduleMeetingButton({ members, departments, isLead }: { members: MemberOption[]; departments: DepartmentOption[]; isLead: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="primary" size="sm" onClick={() => setOpen(true)}>
        <Plus /> Schedule
      </Button>
      {open && <MeetingFormDialog open isLead={isLead} members={members} departments={departments} onClose={() => setOpen(false)} />}
    </>
  );
}
