import { Award, Clock, Heart, Trophy } from "lucide-react";
import type { Metadata } from "next";
import { KudosForm, MilestoneBadge } from "@/components/portal/recognition";
import { Avatar, EmptyState, PageHeader, Panel } from "@/components/ui/primitives";
import { formatDateShort, formatHours } from "@/lib/format";
import { requirePortalPage } from "@/lib/server/portal";
import { listMemberOptions } from "@/lib/server/portal-data";
import { getRecognition, HOUR_MILESTONES } from "@/lib/server/portal-extras";

export const metadata: Metadata = { title: "Recognition" };

export default async function RecognitionPage() {
  const actor = await requirePortalPage();
  const [data, members] = await Promise.all([getRecognition(actor.memberId), actor.memberId ? listMemberOptions() : Promise.resolve([])]);
  const toNext = data.next ? Math.max(0, data.next - data.total) : 0;
  const pct = data.next ? Math.min(100, Math.round((data.total / data.next) * 100)) : 100;
  return (
    <>
      <PageHeader title="Hours & recognition" description="Volunteer hours from your records, the club's top contributors, and kudos from teammates." />
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          {actor.memberId && (
            <Panel title="My volunteer hours" actions={<span className="tabular font-serif text-[22px] font-medium">{formatHours(data.total)}</span>}>
              <div className="space-y-4 p-4">
                <div className="flex flex-wrap gap-2">
                  {HOUR_MILESTONES.map((h) => (
                    <MilestoneBadge key={h} hours={h} reached={data.reached.includes(h)} />
                  ))}
                </div>
                <div>
                  <div className="h-2 overflow-hidden rounded-full bg-zinc-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full rounded-full bg-brand-600" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="mt-1.5 text-[12.5px] text-zinc-500">{data.next ? `${formatHours(toNext)} to your ${data.next} hour badge` : "You've earned every badge. Thank you!"}</p>
                </div>
              </div>
              {data.mine.length > 0 && (
                <ul className="divide-y divide-zinc-100 border-t border-zinc-200 text-[13.5px]">
                  {data.mine.map((e) => (
                    <li key={e.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                      <span className="min-w-0">
                        <span className="block truncate text-zinc-800">{e.description || "Volunteer service"}</span>
                        {e.date && <span className="text-[12px] text-zinc-400">{formatDateShort(e.date)}</span>}
                      </span>
                      <span className="tabular flex items-center gap-1 text-zinc-600">
                        <Clock className="size-3.5" /> {formatHours(e.hours)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}

          <Panel title="Top contributors" description="Active members with the most recorded volunteer hours.">
            {data.leaders.length === 0 ? (
              <EmptyState icon={<Trophy />} title="No hours recorded yet" />
            ) : (
              <ol className="divide-y divide-zinc-100">
                {data.leaders.map((row, i) => (
                  <li key={row.memberId} className="flex items-center gap-3 px-4 py-2.5">
                    <span className="w-5 text-center text-[13px] font-semibold text-zinc-400">{i + 1}</span>
                    <Avatar name={row.name} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-medium text-zinc-900">{row.name}</span>
                      <span className="text-[12px] text-zinc-500">{row.department}</span>
                    </span>
                    <span className="tabular text-[13.5px] font-semibold text-zinc-800">{formatHours(row.hours)}</span>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </div>

        <div className="space-y-6">
          {actor.memberId && (
            <Panel title="Give kudos" description={`You've received ${data.kudosReceived} so far.`}>
              <KudosForm members={members} meId={actor.memberId} />
            </Panel>
          )}
          <Panel title="Kudos wall">
            {data.kudos.length === 0 ? (
              <EmptyState icon={<Award />} title="Be the first to say thanks" />
            ) : (
              <ul className="divide-y divide-zinc-100">
                {data.kudos.map((k) => (
                  <li key={k.id} className="px-4 py-3">
                    <p className="flex items-center gap-1.5 text-[13px] text-zinc-600">
                      <Heart className="size-3.5 text-rose-500" /> <span className="font-medium text-zinc-900">{k.fromName}</span> to <span className="font-medium text-zinc-900">{k.toName}</span>
                    </p>
                    <p className="mt-1 text-[13.5px] leading-snug text-zinc-700">{k.message}</p>
                    <p className="mt-1 text-[11.5px] text-zinc-400">{formatDateShort(k.createdAt)}</p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
