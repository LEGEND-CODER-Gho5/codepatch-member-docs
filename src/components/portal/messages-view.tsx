"use client";

import { MessageSquarePlus, Send } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { markThreadReadAction, sendMessageAction } from "@/actions/portal-extras";
import { Button } from "@/components/ui/button";
import { Select, Textarea } from "@/components/ui/field";
import { Avatar, EmptyState } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { formatDateTimeShort } from "@/lib/format";
import type { ChatMessage, Conversation } from "@/lib/server/portal-extras";
import type { MemberOption } from "@/lib/server/portal-data";
import { useRun } from "./use-run";

type Props = {
  meId: string;
  conversations: Conversation[];
  active: { otherId: string; otherName: string; messages: ChatMessage[] } | null;
  members: MemberOption[];
};

export function MessagesView({ meId, conversations, active, members }: Props) {
  const router = useRouter();
  const { run, pending } = useRun();
  const [body, setBody] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const unreadHere = active ? active.messages.filter((m) => !m.fromMe && !m.read).length : 0;

  useEffect(() => {
    if (!active || unreadHere === 0) return;
    void markThreadReadAction({ withId: active.otherId }).then(() => router.refresh());
  }, [active, unreadHere, router]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [active?.messages.length, active?.otherId]);

  async function send() {
    if (!active || !body.trim()) return;
    if (await run(() => sendMessageAction({ toId: active.otherId, body }))) setBody("");
  }

  const started = new Set(conversations.map((c) => c.otherId));
  const people = members.filter((m) => m.id !== meId);

  return (
    <div className="grid min-h-[60dvh] gap-4 lg:grid-cols-[320px_1fr]">
      <aside className={cn("rounded-lg border border-zinc-200 bg-surface shadow-panel", active && "hidden lg:block")}>
        <div className="border-b border-zinc-200 p-3">
          <label className="flex items-center gap-2 text-[12.5px] font-medium text-zinc-600">
            <MessageSquarePlus className="size-4" /> New message
          </label>
          <Select aria-label="Start a conversation" className="mt-1.5" value="" onChange={(e) => e.target.value && router.push(`/live/messages?with=${e.target.value}`)}>
            <option value="">Choose a member…</option>
            {people.map((m) => (
              <option key={m.id} value={m.id}>
                {m.fullName}
                {started.has(m.id) ? " (open)" : ""}
              </option>
            ))}
          </Select>
        </div>
        {conversations.length === 0 ? (
          <p className="px-4 py-8 text-center text-[13px] text-zinc-500">No conversations yet. Pick a member above to say hello.</p>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {conversations.map((c) => (
              <li key={c.otherId}>
                <Link href={`/live/messages?with=${c.otherId}`} className={cn("flex items-center gap-3 px-3 py-3 hover:bg-zinc-50", active?.otherId === c.otherId && "bg-zinc-50")}>
                  <Avatar name={c.otherName} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className={cn("truncate text-[13.5px]", c.unread ? "font-semibold text-zinc-950" : "font-medium text-zinc-800")}>{c.otherName}</span>
                      <span className="shrink-0 text-[11.5px] text-zinc-400">{formatDateTimeShort(c.lastAt)}</span>
                    </span>
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-[12.5px] text-zinc-500">
                        {c.lastFromMe ? "You: " : ""}
                        {c.lastBody}
                      </span>
                      {c.unread > 0 && <span className="rounded-full bg-brand-700 px-1.5 text-[11px] font-semibold text-white">{c.unread}</span>}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </aside>

      <section className={cn("flex min-h-[60dvh] flex-col rounded-lg border border-zinc-200 bg-surface shadow-panel", !active && "hidden lg:flex")}>
        {active ? (
          <>
            <header className="flex items-center gap-3 border-b border-zinc-200 px-4 py-3">
              <Link href="/live/messages" className="text-[13px] text-zinc-500 hover:text-zinc-900 lg:hidden">
                Back
              </Link>
              <Avatar name={active.otherName} />
              <h2 className="text-[14px] font-semibold text-zinc-900">{active.otherName}</h2>
            </header>
            <div className="flex-1 space-y-2 overflow-y-auto px-4 py-4" style={{ maxHeight: "55dvh" }}>
              {active.messages.length === 0 && <p className="py-10 text-center text-[13px] text-zinc-400">Say hello to {active.otherName.split(" ")[0]}.</p>}
              {active.messages.map((m) => (
                <div key={m.id} className={cn("flex", m.fromMe ? "justify-end" : "justify-start")}>
                  <div className={cn("max-w-[80%] rounded-2xl px-3.5 py-2 text-[13.5px] leading-snug whitespace-pre-wrap", m.fromMe ? "bg-brand-700 text-white" : "bg-zinc-100 text-zinc-900")}>
                    {m.body}
                    <p className={cn("mt-1 text-[10.5px]", m.fromMe ? "text-white/70" : "text-zinc-400")}>
                      {formatDateTimeShort(m.createdAt)}
                      {m.fromMe && m.read ? " · Seen" : ""}
                    </p>
                  </div>
                </div>
              ))}
              <div ref={end} />
            </div>
            <form
              className="flex items-end gap-2 border-t border-zinc-200 p-3"
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <Textarea
                aria-label={`Message ${active.otherName}`}
                rows={2}
                maxLength={2000}
                value={body}
                placeholder="Write a message"
                onChange={(e) => setBody(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send();
                  }
                }}
              />
              <Button type="submit" variant="primary" disabled={pending || !body.trim()}>
                <Send /> Send
              </Button>
            </form>
          </>
        ) : (
          <EmptyState icon={<MessageSquarePlus />} title="Pick a conversation" description="Messages are private between you and the other member." />
        )}
      </section>
    </div>
  );
}
