import type { Metadata } from "next";
import { Radio } from "lucide-react";
import { Avatar, Badge, PageHeader } from "@/components/ui/primitives";
import { formatDepartments, formatPlainDate } from "@/lib/format";
import { requirePortalPage } from "@/lib/server/portal";
import { listRoster } from "@/lib/server/portal-data";

export const metadata: Metadata = { title: "Members" };

export default async function MembersPage() {
  const actor = await requirePortalPage();
  const roster = await listRoster(actor);
  const online = roster.filter((m) => m.online).length;
  return (
    <>
      <PageHeader
        title="Who's in the club"
        description={`${roster.length} active members · ${online} online now. Online means signed in to the site in the last 5 minutes.`}
      />
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {roster.map((m) => (
          <li key={m.id} className="flex items-start gap-3 rounded-lg border border-zinc-200 bg-surface p-4 shadow-panel">
            <div className="relative">
              <Avatar name={m.fullName} className="size-10 text-[13px]" />
              {m.online && <span title="Online" className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-white bg-emerald-500" />}
            </div>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-1.5 truncate text-[14px] font-semibold text-zinc-900">
                {m.fullName}
                {m.role === "president" && <Badge tone="brand">President</Badge>}
                {m.inMeeting && (
                  <Badge tone="success">
                    <Radio className="size-3" /> In a meeting
                  </Badge>
                )}
              </p>
              <p className="truncate text-[12.5px] text-zinc-500">{m.positionName}</p>
              <p className="truncate text-[12.5px] text-zinc-500">{formatDepartments(m.departmentName, m.otherDepartmentNames)}</p>
              <p className="mt-1 text-[11.5px] text-zinc-400">
                <span className="font-mono">{m.code}</span>
                {m.since ? ` · since ${formatPlainDate(m.since, "short")}` : ""}
              </p>
              {m.email && (
                <a href={`mailto:${m.email}`} className="mt-1 block truncate text-[12px] text-brand-700 hover:underline">
                  {m.email}
                </a>
              )}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
