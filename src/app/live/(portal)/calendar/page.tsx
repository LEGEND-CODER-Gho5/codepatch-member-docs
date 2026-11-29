import { ChevronLeft, ChevronRight, Download, Radio } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { Badge, PageHeader, Panel } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { APP_TIME_ZONE, formatTime, todayInAppTimeZone } from "@/lib/format";
import { MEETING_KIND_LABELS, type MeetingKind } from "@/lib/portal";
import { requirePortalPage } from "@/lib/server/portal";
import { listCalendarDeadlines, listCalendarEvents } from "@/lib/server/portal-extras";

export const metadata: Metadata = { title: "Calendar" };

const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: APP_TIME_ZONE });
const pad = (n: number) => String(n).padStart(2, "0");

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const actor = await requirePortalPage();
  const today = todayInAppTimeZone();
  const { m } = await searchParams;
  const match = m && /^(\d{4})-(0[1-9]|1[0-2])$/.exec(m);
  const year = match ? Number(match[1]) : Number(today.slice(0, 4));
  const month = match ? Number(match[2]) : Number(today.slice(5, 7));

  // Monday-first grid covering the month.
  const first = new Date(Date.UTC(year, month - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const cells = Math.ceil((offset + new Date(Date.UTC(year, month, 0)).getUTCDate()) / 7) * 7;
  const start = new Date(Date.UTC(year, month - 1, 1 - offset));
  const days = Array.from({ length: cells }, (_, i) => {
    const d = new Date(start.getTime() + i * 86_400_000);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  });
  const from = new Date(start.getTime() - 86_400_000).toISOString();
  const to = new Date(start.getTime() + (cells + 1) * 86_400_000).toISOString();
  const [events, deadlines] = await Promise.all([listCalendarEvents(actor, from, to), listCalendarDeadlines(actor.memberId, days[0], `${days[days.length - 1]}`)]);

  const byDay = new Map<string, { events: typeof events; deadlines: typeof deadlines }>();
  for (const d of days) byDay.set(d, { events: [], deadlines: [] });
  for (const e of events) byDay.get(dayKey(e.startsAt))?.events.push(e);
  for (const t of deadlines) byDay.get(t.dueDate)?.deadlines.push(t);

  const prev = new Date(Date.UTC(year, month - 2, 1));
  const next = new Date(Date.UTC(year, month, 1));
  const href = (d: Date) => `/live/calendar?m=${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
  const title = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" }).format(first);
  const upcoming = events.filter((e) => dayKey(e.startsAt) >= today).slice(0, 6);

  return (
    <>
      <PageHeader
        title="Calendar"
        description="Meetings, workshops, and your task deadlines in one place."
        actions={
          <>
            <ButtonLink href="/live/calendar.ics" size="sm" download>
              <Download /> Add to my calendar (.ics)
            </ButtonLink>
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <Panel
          title={title}
          actions={
            <span className="flex items-center gap-1">
              <ButtonLink href={href(prev)} size="xs" aria-label="Previous month">
                <ChevronLeft />
              </ButtonLink>
              <ButtonLink href="/live/calendar" size="xs">
                Today
              </ButtonLink>
              <ButtonLink href={href(next)} size="xs" aria-label="Next month">
                <ChevronRight />
              </ButtonLink>
            </span>
          }
        >
          <div className="grid grid-cols-7 border-b border-zinc-200 text-center text-[11.5px] font-medium text-zinc-500">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <div key={d} className="py-2">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {days.map((d) => {
              const cell = byDay.get(d)!;
              const inMonth = Number(d.slice(5, 7)) === month;
              return (
                <div key={d} className={cn("min-h-24 border-r border-b border-zinc-100 p-1.5", !inMonth && "bg-zinc-50/70")}>
                  <p className={cn("mb-1 flex size-6 items-center justify-center rounded-full text-[12px]", d === today ? "bg-brand-700 font-semibold text-white" : inMonth ? "text-zinc-700" : "text-zinc-400")}>{Number(d.slice(8))}</p>
                  <ul className="space-y-0.5">
                    {cell.events.slice(0, 3).map((e) => (
                      <li key={e.id}>
                        <Link href={`/live/meetings/${e.id}`} className={cn("block truncate rounded px-1 py-0.5 text-[11px] leading-tight", e.status === "live" ? "bg-emerald-100 font-semibold text-emerald-900" : "bg-brand-50 text-brand-800 hover:bg-brand-100")} title={e.title}>
                          {formatTime(e.startsAt)} {e.title}
                        </Link>
                      </li>
                    ))}
                    {cell.events.length > 3 && <li className="px-1 text-[10.5px] text-zinc-400">+{cell.events.length - 3} more</li>}
                    {cell.deadlines.slice(0, 2).map((t) => (
                      <li key={t.id}>
                        <Link href="/live/tasks" className="block truncate rounded bg-amber-50 px-1 py-0.5 text-[11px] text-amber-900 hover:bg-amber-100" title={`Due: ${t.title}`}>
                          Due: {t.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </Panel>

        <Panel title="Coming up">
          {upcoming.length === 0 ? (
            <p className="px-4 py-8 text-center text-[13px] text-zinc-500">Nothing scheduled in this view.</p>
          ) : (
            <ul className="divide-y divide-zinc-100">
              {upcoming.map((e) => (
                <li key={e.id}>
                  <Link href={`/live/meetings/${e.id}`} className="block px-4 py-3 hover:bg-zinc-50">
                    <p className="flex flex-wrap items-center gap-2 text-[13.5px] font-medium text-zinc-900">
                      {e.title} <Badge>{MEETING_KIND_LABELS[e.kind as MeetingKind] ?? e.kind}</Badge>
                      {e.status === "live" && (
                        <Badge tone="success">
                          <Radio className="size-3" /> Live
                        </Badge>
                      )}
                    </p>
                    <p className="mt-0.5 text-[12.5px] text-zinc-500">
                      {new Date(e.startsAt).toLocaleDateString("en-US", { timeZone: APP_TIME_ZONE, weekday: "short", month: "short", day: "numeric" })} · {formatTime(e.startsAt)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
