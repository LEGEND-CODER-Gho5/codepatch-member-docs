"use client";

import { Check, ChevronRight, Clipboard, Hand, LogIn, LogOut, Pencil, Play, Plus, Square, Video, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  addActionItemAction,
  addAgendaItemAction,
  cancelMeetingAction,
  closePollAction,
  createPollAction,
  endMeetingAction,
  joinMeetingAction,
  leaveMeetingAction,
  lowerHandAction,
  raiseHandAction,
  rsvpAction,
  saveNotesAction,
  setAttendanceAction,
  setCurrentAgendaItemAction,
  startMeetingAction,
  votePollAction,
} from "@/actions/portal-meetings";
import { addMeetingPostAction, deleteMeetingPostAction } from "@/actions/portal-meetings";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import { Badge, Panel } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { formatDateShort, formatPlainDate, formatTime } from "@/lib/format";
import { agendaRemainingSeconds, RSVP_LABELS, RSVP_RESPONSES } from "@/lib/portal";
import type { DepartmentOption, MeetingDetail, MemberOption } from "@/lib/server/portal-data";
import { MeetingFormDialog } from "./meeting-form";
import { useRun } from "./use-run";

/* A ticking clock for the agenda timer, shared by every timer on the page. */
function subscribeSecond(callback: () => void) {
  const id = window.setInterval(callback, 1000);
  return () => window.clearInterval(id);
}
const useSecond = () =>
  useSyncExternalStore(
    subscribeSecond,
    () => Math.floor(Date.now() / 1000),
    () => 0,
  );

function Timer({ startedAt, minutes, serverNow }: { startedAt: string; minutes: number; serverNow: string }) {
  const second = useSecond();
  // The server's clock decides when the item started; the browser's clock only supplies the ticking.
  const [offset, setOffset] = useState<number | null>(null);
  if (second !== 0 && offset === null) setOffset(new Date(serverNow).getTime() - second * 1000);
  if (offset === null) return <span className="font-mono text-[22px] text-zinc-400">--:--</span>;
  const left = agendaRemainingSeconds(new Date(startedAt).getTime(), minutes, second * 1000 + offset);
  const abs = Math.abs(left);
  const text = `${left < 0 ? "+" : ""}${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, "0")}`;
  return <span className={cn("tabular font-mono text-[22px] font-semibold", left < 0 ? "text-red-600" : left < 60 ? "text-amber-600" : "text-zinc-900")}>{text}</span>;
}

type Props = {
  meeting: MeetingDetail;
  canRun: boolean;
  isMember: boolean;
  myId?: string | null;
  isLead?: boolean;
  members: MemberOption[];
  departments: DepartmentOption[];
};

export function MeetingRoom({ meeting, canRun, isMember, myId = null, isLead = false, members, departments }: Props) {
  const { run, pending } = useRun();
  const [editing, setEditing] = useState(false);
  const [ending, setEnding] = useState(false);
  const [summary, setSummary] = useState("");
  const live = meeting.status === "live";
  const ended = meeting.status === "ended";
  const scheduled = meeting.status === "scheduled";
  const present = meeting.attendance.filter((a) => !a.leftAt);

  return (
    <div className="space-y-6">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2">
        {live && isMember && (
          <Link
            href={`/live/room/${meeting.id}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-emerald-700 px-3.5 text-[13.5px] font-medium text-white shadow-sm hover:bg-emerald-800"
          >
            <Video className="size-4" /> Join video room
          </Link>
        )}
        {meeting.joinUrl && meeting.status !== "ended" && meeting.status !== "cancelled" && (
          <a
            href={meeting.joinUrl}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-zinc-300 bg-surface px-3.5 text-[13.5px] font-medium text-zinc-800 hover:bg-zinc-50"
          >
            <Video className="size-4" /> Open outside call link
          </a>
        )}
        {scheduled && canRun && (
          <>
            <Button variant="primary" disabled={pending} onClick={() => run(() => startMeetingAction({ meetingId: meeting.id }), { success: "Meeting is live" })}>
              <Play /> Start meeting
            </Button>
            <Button onClick={() => setEditing(true)}>
              <Pencil /> Edit
            </Button>
            <Button
              variant="danger-outline"
              disabled={pending}
              onClick={() => {
                if (window.confirm("Cancel this meeting?")) void run(() => cancelMeetingAction({ meetingId: meeting.id }), { success: "Meeting cancelled" });
              }}
            >
              Cancel meeting
            </Button>
          </>
        )}
        {live && isMember && (
          meeting.iAmIn ? (
            <Button disabled={pending} onClick={() => run(() => leaveMeetingAction({ meetingId: meeting.id }))}>
              <LogOut /> Leave room
            </Button>
          ) : (
            <Button variant="primary" disabled={pending} onClick={() => run(() => joinMeetingAction({ meetingId: meeting.id }), { success: "You're in the room" })}>
              <LogIn /> Join room
            </Button>
          )
        )}
        {live && canRun && (
          <Button variant="danger" onClick={() => setEnding(true)}>
            <Square /> End meeting
          </Button>
        )}
        {ended && <CopyMinutes meeting={meeting} />}
      </div>

      {(scheduled || live) && isMember && (
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-zinc-600">
          RSVP:
          {RSVP_RESPONSES.map((r) => (
            <Button key={r} size="xs" variant={meeting.myRsvp === r ? "primary" : "secondary"} disabled={pending} onClick={() => run(() => rsvpAction({ meetingId: meeting.id, response: meeting.myRsvp === r ? null : r }))}>
              {RSVP_LABELS[r]}
            </Button>
          ))}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <AgendaPanel meeting={meeting} canRun={canRun} />
          {(live || ended) && <MemberNotesPanel meeting={meeting} canRun={canRun} myId={myId} canPost={isMember} />}
          {(live || ended) && <NotesPanel meeting={meeting} canRun={canRun} />}
          {(live || ended) && <PollsPanel meeting={meeting} canRun={canRun} isMember={isMember} />}
          {(live || ended) && <ActionItemsPanel meeting={meeting} canRun={canRun} members={members} />}
          {ended && meeting.summary && (
            <Panel title="Summary">
              <p className="px-4 py-3 text-[13.5px] leading-relaxed whitespace-pre-wrap text-zinc-700">{meeting.summary}</p>
            </Panel>
          )}
        </div>

        <div className="space-y-6">
          {live && <HandsPanel meeting={meeting} canRun={canRun} isMember={isMember} />}
          {(live || ended) && <ChatPanel meeting={meeting} canRun={canRun} myId={myId} canPost={live && isMember} />}
          <Panel title={live ? `In the room (${present.length})` : ended ? `Attended (${meeting.attendance.length})` : `Going (${meeting.rsvps.filter((r) => r.response === "going").length})`}>
            <ul className="divide-y divide-zinc-100 text-[13.5px]">
              {(scheduled ? meeting.rsvps.filter((r) => r.response !== "no") : live ? present : meeting.attendance).map((p) => (
                <li key={p.memberId} className="flex items-center justify-between gap-2 px-4 py-2">
                  <span>{p.name}</span>
                  <span className="flex items-center gap-2 text-[12px] text-zinc-400">
                    {"response" in p && <Badge tone={p.response === "going" ? "success" : "neutral"}>{RSVP_LABELS[p.response]}</Badge>}
                    {"joinedAt" in p && `${formatTime(p.joinedAt)}${p.leftAt ? ` – ${formatTime(p.leftAt)}` : ""}`}
                    {live && canRun && "joinedAt" in p && (
                      <button type="button" title="Check out" className="rounded p-0.5 hover:bg-zinc-100" onClick={() => run(() => setAttendanceAction({ meetingId: meeting.id, memberId: p.memberId, present: false }))}>
                        <X className="size-3.5" />
                      </button>
                    )}
                  </span>
                </li>
              ))}
              {(scheduled ? meeting.rsvps.filter((r) => r.response !== "no") : live ? present : meeting.attendance).length === 0 && (
                <li className="px-4 py-6 text-center text-[13px] text-zinc-400">{scheduled ? "No RSVPs yet." : "Nobody yet."}</li>
              )}
            </ul>
            {live && canRun && <ManualCheckIn meeting={meeting} members={members} />}
          </Panel>
        </div>
      </div>

      {editing && <MeetingFormDialog open meeting={meeting} isLead={isLead} members={members} departments={departments} onClose={() => setEditing(false)} />}
      <Dialog
        open={ending}
        onClose={() => setEnding(false)}
        title="End this meeting?"
        description="Everyone is checked out, polls close, and the notes and attendance are saved as the record."
        footer={
          <>
            <Button onClick={() => setEnding(false)}>Keep going</Button>
            <Button
              variant="danger"
              disabled={pending}
              onClick={async () => {
                if (await run(() => endMeetingAction({ meetingId: meeting.id, summary }), { success: "Meeting ended" })) setEnding(false);
              }}
            >
              End meeting
            </Button>
          </>
        }
      >
        <Field label="Short summary" htmlFor="summary" optional hint="Decisions and next steps, for people who missed it.">
          <Textarea id="summary" rows={4} maxLength={5000} value={summary} onChange={(e) => setSummary(e.target.value)} />
        </Field>
      </Dialog>
    </div>
  );
}

/* ---------------------------------- Agenda ---------------------------------- */

export function AgendaPanel({ meeting, canRun }: { meeting: MeetingDetail; canRun: boolean }) {
  const { run, pending } = useRun();
  const [title, setTitle] = useState("");
  const [minutes, setMinutes] = useState("5");
  const live = meeting.status === "live";
  const over = meeting.status === "ended" || meeting.status === "cancelled";
  const currentIndex = meeting.agenda.findIndex((i) => i.id === meeting.currentAgendaId);
  const next = meeting.agenda[currentIndex + 1];
  return (
    <Panel
      title="Agenda"
      actions={
        live && canRun && (
          <Button size="xs" variant="primary" disabled={pending} onClick={() => run(() => setCurrentAgendaItemAction({ meetingId: meeting.id, itemId: next?.id ?? null }))}>
            {next ? (
              <>
                Next item <ChevronRight />
              </>
            ) : (
              "Finish agenda"
            )}
          </Button>
        )
      }
    >
      {meeting.agenda.length === 0 ? (
        <p className="px-4 py-6 text-center text-[13px] text-zinc-400">No agenda.</p>
      ) : (
        <ol className="divide-y divide-zinc-100">
          {meeting.agenda.map((item, index) => {
            const current = item.id === meeting.currentAgendaId && live;
            return (
              <li key={item.id} className={cn("flex items-center gap-3 px-4 py-3", current && "bg-emerald-50")}>
                <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold", item.status === "done" ? "bg-emerald-600 text-white" : current ? "bg-emerald-700 text-white" : "bg-zinc-100 text-zinc-600")}>
                  {item.status === "done" ? <Check className="size-3.5" /> : index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={cn("text-[14px]", item.status === "done" ? "text-zinc-400 line-through" : "font-medium text-zinc-900")}>{item.title}</p>
                  <p className="text-[12px] text-zinc-500">{item.minutes} min</p>
                </div>
                {current && item.startedAt && <Timer startedAt={item.startedAt} minutes={item.minutes} serverNow={meeting.serverNow} />}
                {live && canRun && !current && (
                  <Button size="xs" variant="ghost" disabled={pending} onClick={() => run(() => setCurrentAgendaItemAction({ meetingId: meeting.id, itemId: item.id }))}>
                    Start
                  </Button>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {canRun && !over && (
        <form
          className="flex gap-2 border-t border-zinc-200 px-4 py-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run(() => addAgendaItemAction({ meetingId: meeting.id, title, minutes }))) setTitle("");
          }}
        >
          <Input aria-label="New agenda item" placeholder="Add an agenda item" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
          <Input aria-label="Minutes" className="w-20" type="number" min={1} max={240} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          <Button type="submit" disabled={pending || !title.trim()}>
            <Plus />
          </Button>
        </form>
      )}
    </Panel>
  );
}

/* ----------------------------------- Notes ----------------------------------- */

export function NotesPanel({ meeting, canRun }: { meeting: MeetingDetail; canRun: boolean }) {
  const [draft, setDraft] = useState(meeting.notes);
  const [base, setBase] = useState(meeting.notesVersion);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);

  // Take other people's changes while this person has not typed anything unsaved.
  if (!dirty && !saving && meeting.notesVersion !== base) {
    setBase(meeting.notesVersion);
    setDraft(meeting.notes);
  }

  useEffect(() => {
    if (!dirty || conflict || !canRun) return;
    const timer = window.setTimeout(async () => {
      setSaving(true);
      const result = await saveNotesAction({ meetingId: meeting.id, notes: draft, expectedVersion: base });
      setSaving(false);
      if (result.ok) {
        setBase(result.data.version);
        setDirty(false);
      } else {
        setConflict(true);
        toast(result.error, { kind: "error" });
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [dirty, draft, base, conflict, canRun, meeting.id]);

  return (
    <Panel
      title="Minutes"
      description={canRun ? "The official record, saved automatically. Everyone sees it. Members add their own notes above." : "The official record, written by the host."}
      actions={
        <span className="text-[12px] text-zinc-400">
          {conflict ? "Not saved" : saving ? "Saving…" : dirty ? "Unsaved" : meeting.notesUpdatedBy ? `Saved by ${meeting.notesUpdatedBy}` : ""}
        </span>
      }
    >
      {conflict && (
        <div className="flex items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2 text-[12.5px] text-amber-900">
          Someone else saved first. Copy what you wrote, then reload the page.
          <Button size="xs" onClick={() => void navigator.clipboard?.writeText(draft)}>
            Copy my text
          </Button>
        </div>
      )}
      {canRun ? (
        <Textarea
          aria-label="Meeting notes"
          rows={10}
          maxLength={50000}
          className="rounded-none border-0 shadow-none focus:ring-0"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setDirty(true);
          }}
        />
      ) : (
        <p className="min-h-24 px-4 py-3 text-[13.5px] leading-relaxed whitespace-pre-wrap text-zinc-700">{meeting.notes || <span className="text-zinc-400">No notes yet.</span>}</p>
      )}
    </Panel>
  );
}

/* ----------------------------------- Polls ----------------------------------- */

export function PollsPanel({ meeting, canRun, isMember }: { meeting: MeetingDetail; canRun: boolean; isMember: boolean }) {
  const { run, pending } = useRun();
  const [creating, setCreating] = useState(false);
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState("Yes\nNo\nAbstain");
  const [anonymous, setAnonymous] = useState(true);
  const live = meeting.status === "live";
  if (meeting.polls.length === 0 && !(live && canRun)) return null;
  return (
    <Panel title="Polls & votes" actions={live && canRun && <Button size="xs" onClick={() => setCreating(true)}><Plus /> New poll</Button>}>
      {meeting.polls.length === 0 ? (
        <p className="px-4 py-6 text-center text-[13px] text-zinc-400">No polls yet.</p>
      ) : (
        <ul className="divide-y divide-zinc-100">
          {meeting.polls.map((poll) => (
            <li key={poll.id} className="space-y-2 px-4 py-3">
              <div className="flex items-start justify-between gap-2">
                <p className="text-[14px] font-medium text-zinc-900">
                  {poll.question} {poll.status === "closed" && <Badge>Closed</Badge>} {!poll.anonymous && <Badge tone="info">Names shown</Badge>}
                </p>
                {live && canRun && poll.status === "open" && (
                  <Button size="xs" disabled={pending} onClick={() => run(() => closePollAction({ pollId: poll.id }))}>
                    Close poll
                  </Button>
                )}
              </div>
              <ul className="space-y-1.5">
                {poll.options.map((option, index) => {
                  const pct = poll.total ? Math.round((poll.counts[index] / poll.total) * 100) : 0;
                  const canVote = live && isMember && poll.status === "open" && meeting.iAmIn;
                  return (
                    <li key={index}>
                      <button
                        type="button"
                        disabled={!canVote || pending}
                        onClick={() => run(() => votePollAction({ pollId: poll.id, option: index }))}
                        className={cn("relative w-full overflow-hidden rounded-md border px-3 py-1.5 text-left text-[13px]", poll.myVote === index ? "border-brand-500" : "border-zinc-200", canVote && "hover:border-brand-400")}
                      >
                        <span aria-hidden className="absolute inset-y-0 left-0 bg-brand-100/70" style={{ width: `${pct}%` }} />
                        <span className="relative flex justify-between gap-2">
                          <span>
                            {option}
                            {poll.myVote === index && <Check className="ml-1 inline size-3.5 text-brand-700" />}
                          </span>
                          <span className="tabular text-zinc-500">
                            {poll.counts[index]} · {pct}%
                          </span>
                        </span>
                      </button>
                      {!poll.anonymous && poll.voters.some((v) => v.option === index) && (
                        <p className="mt-0.5 pl-1 text-[11.5px] text-zinc-400">{poll.voters.filter((v) => v.option === index).map((v) => v.name).join(", ")}</p>
                      )}
                    </li>
                  );
                })}
              </ul>
              <p className="text-[12px] text-zinc-400">
                {poll.total} vote{poll.total === 1 ? "" : "s"}
                {live && isMember && !meeting.iAmIn && poll.status === "open" ? " · join the room to vote" : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
      <Dialog
        open={creating}
        onClose={() => setCreating(false)}
        title="New poll"
        footer={
          <>
            <Button onClick={() => setCreating(false)}>Cancel</Button>
            <Button
              variant="primary"
              disabled={pending || !question.trim()}
              onClick={async () => {
                const ok = await run(() => createPollAction({ meetingId: meeting.id, question, options: options.split("\n"), anonymous }));
                if (ok) {
                  setCreating(false);
                  setQuestion("");
                }
              }}
            >
              Start poll
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Question" htmlFor="poll-q">
            <Input id="poll-q" maxLength={200} value={question} onChange={(e) => setQuestion(e.target.value)} autoFocus />
          </Field>
          <Field label="Options" htmlFor="poll-o" hint="One per line, 2 to 8 options.">
            <Textarea id="poll-o" rows={4} value={options} onChange={(e) => setOptions(e.target.value)} />
          </Field>
          <label className="flex items-center gap-2 text-[13px] text-zinc-700">
            <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} /> Anonymous (hide who voted for what)
          </label>
        </div>
      </Dialog>
    </Panel>
  );
}

/* ------------------------------- Hands & check-in ------------------------------ */

export function HandsPanel({ meeting, canRun, isMember }: { meeting: MeetingDetail; canRun: boolean; isMember: boolean }) {
  const { run, pending } = useRun();
  const [topic, setTopic] = useState("");
  return (
    <Panel title={`Hands up (${meeting.hands.length})`} description="In the order they were raised.">
      <ol className="divide-y divide-zinc-100 text-[13.5px]">
        {meeting.hands.map((hand, index) => (
          <li key={hand.memberId} className="flex items-center justify-between gap-2 px-4 py-2">
            <span>
              <span className="mr-2 text-zinc-400">{index + 1}.</span>
              {hand.name}
              {hand.topic && <span className="block pl-5 text-[12px] text-zinc-500">{hand.topic}</span>}
            </span>
            {canRun && (
              <Button size="xs" variant="ghost" disabled={pending} onClick={() => run(() => lowerHandAction({ meetingId: meeting.id, memberId: hand.memberId }))}>
                Done
              </Button>
            )}
          </li>
        ))}
        {meeting.hands.length === 0 && <li className="px-4 py-5 text-center text-[13px] text-zinc-400">Nobody has a hand up.</li>}
      </ol>
      {isMember && meeting.iAmIn && (
        <div className="space-y-2 border-t border-zinc-200 px-4 py-3">
          {meeting.myHandUp ? (
            <Button size="sm" disabled={pending} onClick={() => run(() => lowerHandAction({ meetingId: meeting.id }))}>
              Lower my hand
            </Button>
          ) : (
            <>
              <Input aria-label="What you want to say" placeholder="What is it about? (optional)" maxLength={140} value={topic} onChange={(e) => setTopic(e.target.value)} />
              <Button size="sm" variant="primary" disabled={pending} onClick={async () => { if (await run(() => raiseHandAction({ meetingId: meeting.id, topic }))) setTopic(""); }}>
                <Hand /> Raise my hand
              </Button>
            </>
          )}
        </div>
      )}
    </Panel>
  );
}

function ManualCheckIn({ meeting, members }: { meeting: MeetingDetail; members: MemberOption[] }) {
  const { run, pending } = useRun();
  const [chosen, setChosen] = useState("");
  const here = new Set(meeting.attendance.filter((a) => !a.leftAt).map((a) => a.memberId));
  const options = members.filter((m) => !here.has(m.id));
  return (
    <div className="flex gap-2 border-t border-zinc-200 px-4 py-3">
      <Select className="flex-1" aria-label="Check someone in" value={chosen} onChange={(e) => setChosen(e.target.value)}>
        <option value="">Check someone in…</option>
        {options.map((m) => (
          <option key={m.id} value={m.id}>
            {m.fullName}
          </option>
        ))}
      </Select>
      <Button disabled={pending || !chosen} onClick={async () => { if (await run(() => setAttendanceAction({ meetingId: meeting.id, memberId: chosen, present: true }))) setChosen(""); }}>
        Add
      </Button>
    </div>
  );
}

/* --------------------------------- Action items -------------------------------- */

export function ActionItemsPanel({ meeting, canRun, members }: { meeting: MeetingDetail; canRun: boolean; members: MemberOption[] }) {
  const { run, pending } = useRun();
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [who, setWho] = useState<Set<string>>(new Set());
  if (meeting.actionItems.length === 0 && !canRun) return null;
  // People in the room first, since action items are usually for them.
  const roster = [...members].sort((a, b) => Number(meeting.attendance.some((x) => x.memberId === b.id)) - Number(meeting.attendance.some((x) => x.memberId === a.id)));
  return (
    <Panel title="Action items" description="Each one becomes a task on the assignee's task list.">
      {meeting.actionItems.length > 0 && (
        <ul className="divide-y divide-zinc-100">
          {meeting.actionItems.map((item) => (
            <li key={item.id} className="px-4 py-2.5">
              <p className="text-[13.5px] font-medium text-zinc-900">{item.title}</p>
              <p className="text-[12px] text-zinc-500">
                {item.assignees.map((a) => `${a.name}${a.status === "done" ? " ✓" : ""}`).join(", ")}
                {item.dueDate ? ` · due ${formatPlainDate(item.dueDate, "short")}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
      {canRun && meeting.status !== "scheduled" && (
        <form
          className="space-y-2 border-t border-zinc-200 px-4 py-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run(() => addActionItemAction({ meetingId: meeting.id, title, assigneeIds: [...who], dueDate: due || null }), { success: "Action item added" })) {
              setTitle("");
              setWho(new Set());
              setDue("");
            }
          }}
        >
          <div className="flex gap-2">
            <Input aria-label="Action item" placeholder="What needs to happen?" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
            <Input aria-label="Due date" className="w-40" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </div>
          <ul className="grid max-h-32 grid-cols-2 gap-x-3 overflow-y-auto text-[12.5px]">
            {roster.map((m) => (
              <li key={m.id}>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={who.has(m.id)}
                    onChange={(e) => {
                      const next = new Set(who);
                      if (e.target.checked) next.add(m.id);
                      else next.delete(m.id);
                      setWho(next);
                    }}
                  />
                  {m.fullName}
                </label>
              </li>
            ))}
          </ul>
          <Button type="submit" size="sm" disabled={pending || !title.trim() || who.size === 0}>
            <Plus /> Add action item
          </Button>
        </form>
      )}
    </Panel>
  );
}

/* ------------------------------------ Minutes ---------------------------------- */

function CopyMinutes({ meeting }: { meeting: MeetingDetail }) {
  const [copied, setCopied] = useState(false);
  function build() {
    const lines = [`${meeting.title}`, `${formatDateShort(meeting.startsAt)} · Host: ${meeting.hostName}`, ""];
    lines.push(`Attended (${meeting.attendance.length}): ${meeting.attendance.map((a) => a.name).join(", ") || "—"}`, "");
    if (meeting.agenda.length) lines.push("Agenda:", ...meeting.agenda.map((a, i) => `${i + 1}. ${a.title}`), "");
    if (meeting.summary) lines.push("Summary:", meeting.summary, "");
    if (meeting.notes) lines.push("Notes:", meeting.notes, "");
    for (const poll of meeting.polls) lines.push(`Poll: ${poll.question}`, ...poll.options.map((o, i) => `  ${o}: ${poll.counts[i]}`), "");
    if (meeting.actionItems.length) lines.push("Action items:", ...meeting.actionItems.map((a) => `- ${a.title} (${a.assignees.map((x) => x.name).join(", ")})`));
    return lines.join("\n");
  }
  return (
    <Button
      onClick={async () => {
        await navigator.clipboard?.writeText(build());
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      }}
    >
      <Clipboard /> {copied ? "Copied" : "Copy minutes"}
    </Button>
  );
}

/* ------------------------------ Member notes and chat ------------------------------ */

function PostRow({ post, canRemove, onRemove }: { post: MeetingDetail["posts"][number]; canRemove: boolean; onRemove: () => void }) {
  return (
    <li className="group flex items-start justify-between gap-2 px-4 py-2">
      <div className="min-w-0">
        <p className="text-[12px] text-zinc-500">
          <span className="font-medium text-zinc-800">{post.name}</span> · {formatTime(post.createdAt)}
        </p>
        <p className="text-[13.5px] leading-relaxed break-words whitespace-pre-wrap text-zinc-800">{post.body}</p>
      </div>
      {canRemove && (
        <button type="button" title="Remove" aria-label="Remove" className="rounded p-0.5 text-zinc-400 opacity-0 group-hover:opacity-100 hover:bg-zinc-100 focus:opacity-100" onClick={onRemove}>
          <X className="size-3.5" />
        </button>
      )}
    </li>
  );
}

/** Notes any member can add, each marked with who wrote it. They never overwrite each other. */
export function MemberNotesPanel({ meeting, canRun, myId, canPost }: { meeting: MeetingDetail; canRun: boolean; myId: string | null; canPost: boolean }) {
  const { run, pending } = useRun();
  const [text, setText] = useState("");
  const notes = meeting.posts.filter((p) => p.kind === "note");
  const submit = async () => {
    if (!text.trim()) return;
    const ok = await run(() => addMeetingPostAction({ meetingId: meeting.id, kind: "note", body: text }));
    if (ok) setText("");
  };
  return (
    <Panel title="Member notes" description="Anyone in the meeting can add notes. Each one shows who wrote it.">
      <ul className="divide-y divide-zinc-100">
        {notes.length === 0 && <li className="px-4 py-5 text-center text-[13px] text-zinc-400">No notes yet.</li>}
        {notes.map((post) => (
          <PostRow key={post.id} post={post} canRemove={canRun || post.memberId === myId} onRemove={() => void run(() => deleteMeetingPostAction({ postId: post.id }))} />
        ))}
      </ul>
      {canPost && (
        <div className="flex flex-col gap-2 border-t border-zinc-200 p-3">
          <Textarea
            aria-label="Add a note"
            rows={3}
            maxLength={2000}
            placeholder="Add a note…"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void submit();
            }}
          />
          <Button size="sm" variant="primary" className="self-end" disabled={pending || !text.trim()} onClick={() => void submit()}>
            Add note
          </Button>
        </div>
      )}
    </Panel>
  );
}

/** A saved chat for the meeting. Anyone who can join the meeting can read and write while it is live. */
export function ChatPanel({ meeting, canRun, myId, canPost }: { meeting: MeetingDetail; canRun: boolean; myId: string | null; canPost: boolean }) {
  const { run, pending } = useRun();
  const [text, setText] = useState("");
  const end = useRef<HTMLLIElement>(null);
  const messages = meeting.posts.filter((p) => p.kind === "chat");
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length]);
  const send = async () => {
    if (!text.trim()) return;
    const ok = await run(() => addMeetingPostAction({ meetingId: meeting.id, kind: "chat", body: text }));
    if (ok) setText("");
  };
  return (
    <Panel title="Chat" description="Saved with the meeting.">
      <ul className="max-h-80 divide-y divide-zinc-100 overflow-y-auto">
        {messages.length === 0 && <li className="px-4 py-5 text-center text-[13px] text-zinc-400">No messages yet.</li>}
        {messages.map((post) => (
          <PostRow key={post.id} post={post} canRemove={canRun || post.memberId === myId} onRemove={() => void run(() => deleteMeetingPostAction({ postId: post.id }))} />
        ))}
        <li ref={end} aria-hidden />
      </ul>
      {canPost && (
        <div className="flex gap-2 border-t border-zinc-200 p-3">
          <Input
            aria-label="Chat message"
            maxLength={1000}
            placeholder="Message everyone…"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
          />
          <Button variant="primary" disabled={pending || !text.trim()} onClick={() => void send()}>
            Send
          </Button>
        </div>
      )}
    </Panel>
  );
}
