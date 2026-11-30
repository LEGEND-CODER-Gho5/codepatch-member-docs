"use client";

import { ArrowLeft, ClipboardList, Hand, ListChecks, MessageSquare, NotebookPen, Radio, ShieldCheck, Users, Vote } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { endMeetingAction } from "@/actions/portal-meetings";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/format";
import type { DepartmentOption, MeetingDetail, MemberOption } from "@/lib/server/portal-data";
import { Badge } from "@/components/ui/primitives";
import { AgendaPanel, ActionItemsPanel, ChatPanel, HandsPanel, MemberNotesPanel, NotesPanel, PollsPanel } from "./meeting-room";
import { JitsiRoom } from "./jitsi-room";
import { LocalRecorder } from "./local-recorder";

type Session = { domain: string; scriptUrl: string; roomName: string; jwt: string | null; displayName: string; enforced: boolean };
type Tab = "agenda" | "chat" | "hands" | "polls" | "notes" | "people" | "actions";

const TABS: { id: Tab; label: string; icon: typeof Hand }[] = [
  { id: "agenda", label: "Agenda", icon: ListChecks },
  { id: "chat", label: "Chat", icon: MessageSquare },
  { id: "hands", label: "Hands", icon: Hand },
  { id: "polls", label: "Polls", icon: Vote },
  { id: "notes", label: "Notes", icon: NotebookPen },
  { id: "people", label: "People", icon: Users },
  { id: "actions", label: "Tasks", icon: ClipboardList },
];

export function RoomClient({
  meeting,
  session,
  canRun,
  members,
  myId,
}: {
  myId: string | null;
  meeting: MeetingDetail;
  session: Session;
  canRun: boolean;
  members: MemberOption[];
  departments: DepartmentOption[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("agenda");
  const present = meeting.attendance.filter((a) => !a.leftAt);
  const handCount = meeting.hands.length;

  return (
    <div className="flex h-dvh flex-col bg-zinc-100">
      <header className="theme-fixed flex h-12 shrink-0 items-center gap-3 border-b border-black/40 bg-charcoal-950 px-3 text-white sm:px-4">
        <Link href={`/live/meetings/${meeting.id}`} className="inline-flex items-center gap-1.5 text-[13px] text-zinc-300 hover:text-white">
          <ArrowLeft className="size-4" /> <span className="hidden sm:inline">Meeting page</span>
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-center text-[14px] font-semibold sm:text-left">{meeting.title}</h1>
        {canRun && <LocalRecorder title={meeting.title} />}
        <Badge tone="success">
          <Radio className="size-3 animate-pulse" /> Live
        </Badge>
        <span className="hidden items-center gap-1 text-[12px] text-emerald-300 md:inline-flex" title={session.enforced ? "The video server only admits holders of a signed, room-specific token." : "The room name is private and unguessable."}>
          <ShieldCheck className="size-4" /> {session.enforced ? "Token-protected" : "Private room"}
        </span>
      </header>

      <div className="grid min-h-0 flex-1 gap-3 p-3 lg:grid-cols-[1fr_380px]">
        <div className="min-h-[60dvh] min-w-0 lg:min-h-0">
          <JitsiRoom
            meetingId={meeting.id}
            title={meeting.title}
            domain={session.domain}
            scriptUrl={session.scriptUrl}
            roomName={session.roomName}
            jwt={session.jwt}
            displayName={session.displayName}
            canRun={canRun}
            onLeave={() => router.push(`/live/meetings/${meeting.id}`)}
            onEndForAll={
              canRun
                ? async () => {
                    const result = await endMeetingAction({ meetingId: meeting.id, summary: "" });
                    return result.ok;
                  }
                : undefined
            }
          />
        </div>

        <aside className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-zinc-200 bg-surface shadow-panel">
          <div role="tablist" aria-label="Meeting tools" className="flex shrink-0 overflow-x-auto border-b border-zinc-200 bg-zinc-50">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                role="tab"
                type="button"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={cn(
                  "relative flex flex-1 items-center justify-center gap-1.5 px-2.5 py-2.5 text-[12.5px] font-medium whitespace-nowrap",
                  tab === id ? "bg-surface text-zinc-950 shadow-[inset_0_-2px_0_0_var(--color-brand-700,#047857)]" : "text-zinc-500 hover:text-zinc-900",
                )}
              >
                <Icon className="size-3.5" /> {label}
                {id === "hands" && handCount > 0 && <span className="rounded-full bg-amber-500 px-1.5 text-[10.5px] font-semibold text-white">{handCount}</span>}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
            {tab === "agenda" && <AgendaPanel meeting={meeting} canRun={canRun} />}
            {tab === "hands" && <HandsPanel meeting={meeting} canRun={canRun} isMember />}
            {tab === "polls" && <PollsPanel meeting={meeting} canRun={canRun} isMember />}
            {tab === "chat" && <ChatPanel meeting={meeting} canRun={canRun} myId={myId} canPost />}
            {tab === "notes" && (
              <>
                <MemberNotesPanel meeting={meeting} canRun={canRun} myId={myId} canPost />
                <NotesPanel meeting={meeting} canRun={canRun} />
              </>
            )}
            {tab === "actions" && <ActionItemsPanel meeting={meeting} canRun={canRun} members={members} />}
            {tab === "people" && (
              <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 text-[13.5px]">
                {present.length === 0 && <li className="px-4 py-6 text-center text-[13px] text-zinc-400">Nobody has checked in yet.</li>}
                {present.map((p) => (
                  <li key={p.memberId} className="flex items-center justify-between gap-2 px-4 py-2">
                    <span>{p.name}</span>
                    <span className="text-[12px] text-zinc-400">since {formatTime(p.joinedAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
