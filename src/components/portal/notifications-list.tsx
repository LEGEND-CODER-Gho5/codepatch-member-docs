"use client";

import { Bell, CalendarDays, CheckCheck, Heart, ListChecks, Megaphone, MessageSquare, Link2 } from "lucide-react";
import Link from "next/link";
import { markNotificationsReadAction } from "@/actions/portal-extras";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { formatDateTimeShort } from "@/lib/format";
import type { NotificationItem } from "@/lib/server/portal-extras";
import { useRun } from "./use-run";

const ICONS: Record<string, typeof Bell> = { message: MessageSquare, kudos: Heart, announcement: Megaphone, meeting: CalendarDays, task: ListChecks, resource: Link2 };

export function MarkAllRead({ disabled }: { disabled: boolean }) {
  const { run, pending } = useRun();
  return (
    <Button size="sm" disabled={pending || disabled} onClick={() => run(() => markNotificationsReadAction({}))}>
      <CheckCheck /> Mark all read
    </Button>
  );
}

export function NotificationsList({ items, compact = false }: { items: NotificationItem[]; compact?: boolean }) {
  const { run } = useRun();
  if (items.length === 0) return <EmptyState icon={<Bell />} title="You're all caught up" description="Messages, kudos, meetings, and announcements will show up here." />;
  return (
    <ul className="divide-y divide-zinc-200">
      {items.map((n) => {
        const Icon = ICONS[n.kind] ?? Bell;
        return (
          <li key={n.id}>
            <Link
              href={n.href}
              onClick={() => {
                if (!n.read) void run(() => markNotificationsReadAction({ id: n.id }), { refresh: false });
              }}
              className={cn("flex items-start gap-3 px-4 py-3 hover:bg-zinc-50", !n.read && "bg-brand-50/40")}
            >
              <span className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full", n.read ? "bg-zinc-100 text-zinc-500" : "bg-brand-100 text-brand-800")}>
                <Icon className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("block text-[13.5px]", n.read ? "text-zinc-700" : "font-semibold text-zinc-950")}>{n.title}</span>
                {n.body && !compact && <span className="mt-0.5 block text-[12.5px] text-zinc-500">{n.body}</span>}
                <span className="mt-0.5 block text-[11.5px] text-zinc-400">{formatDateTimeShort(n.createdAt)}</span>
              </span>
              {!n.read && <span className="mt-2 size-2 shrink-0 rounded-full bg-brand-600" aria-label="Unread" />}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
