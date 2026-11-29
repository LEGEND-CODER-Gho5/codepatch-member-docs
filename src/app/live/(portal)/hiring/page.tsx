import type { Metadata } from "next";
import Link from "next/link";
import { NewOpeningButton, OpeningToggle, ReferButton, stageTone, WithdrawButton } from "@/components/portal/hiring";
import { Badge, EmptyState, PageHeader, Panel } from "@/components/ui/primitives";
import { formatDateShort } from "@/lib/format";
import { ACTIVE_STAGES, ONBOARDING_CHECKLIST, STAGE_LABELS, hasPresidentAccess } from "@/lib/portal";
import { requirePortalPage } from "@/lib/server/portal";
import { listDepartmentOptions, listOpenings, listReferrals, type ReferralSummary } from "@/lib/server/portal-data";

export const metadata: Metadata = { title: "Hiring" };

function Card({ r }: { r: ReferralSummary }) {
  return (
    <Link href={`/live/hiring/${r.id}`} className="block rounded-md border border-zinc-200 bg-surface p-3 shadow-panel hover:border-brand-400">
      <p className="text-[13.5px] font-semibold text-zinc-900">{r.candidateName}</p>
      <p className="mt-0.5 text-[12px] text-zinc-500">
        Referred by {r.referrerName}
        {r.openingTitle ? ` · ${r.openingTitle}` : r.interestDepartment ? ` · ${r.interestDepartment}` : ""}
      </p>
      <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[12px] text-zinc-400">
        {r.assignedToName && <Badge tone="info">{r.assignedToName}</Badge>}
        {r.interviewAt && <span>Interview {formatDateShort(r.interviewAt)}</span>}
      </p>
    </Link>
  );
}

export default async function HiringPage() {
  const actor = await requirePortalPage();
  const [referrals, openings, departments] = await Promise.all([listReferrals(actor), listOpenings(actor), listDepartmentOptions()]);
  const mine = referrals.filter((r) => r.referrerId === actor.memberId);
  const hires = referrals.filter((r) => r.stage === "hired");
  const closed = referrals.filter((r) => r.stage === "declined" || r.stage === "withdrawn");

  return (
    <>
      <PageHeader
        title="Hiring & referrals"
        description={actor.isLead ? "Review referrals from members, move them through the pipeline, and onboard new hires." : "Know someone who would be great here? Refer them, then follow how it goes."}
        actions={actor.memberId ? <ReferButton openings={openings} departments={departments} /> : undefined}
      />

      <div className="space-y-6">
        {actor.isLead && (
          <section aria-label="Pipeline">
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              {ACTIVE_STAGES.map((stage) => {
                const items = referrals.filter((r) => r.stage === stage);
                return (
                  <div key={stage} className="rounded-lg border border-zinc-200 bg-zinc-50/60 p-3">
                    <h2 className="mb-2 flex items-center justify-between text-[13px] font-semibold text-zinc-800">
                      {STAGE_LABELS[stage]} <Badge tone={stageTone[stage]}>{items.length}</Badge>
                    </h2>
                    <div className="space-y-2">{items.length === 0 ? <p className="py-4 text-center text-[12.5px] text-zinc-400">Empty</p> : items.map((r) => <Card key={r.id} r={r} />)}</div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="My referrals" description="People you referred and where they stand.">
            {mine.length === 0 ? (
              <EmptyState title="No referrals yet" description="Use Refer someone above." />
            ) : (
              <ul className="divide-y divide-zinc-200">
                {mine.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <Link href={`/live/hiring/${r.id}`} className="min-w-0 hover:underline">
                      <p className="truncate text-[14px] font-medium text-zinc-900">{r.candidateName}</p>
                      <p className="text-[12px] text-zinc-500">Referred {formatDateShort(r.createdAt)}</p>
                    </Link>
                    <div className="flex items-center gap-2">
                      <Badge tone={stageTone[r.stage]}>{STAGE_LABELS[r.stage]}</Badge>
                      {(r.stage === "referred" || r.stage === "screening") && <WithdrawButton referralId={r.id} />}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Open positions" actions={hasPresidentAccess(actor) ? <NewOpeningButton departments={departments} /> : undefined}>
            {openings.length === 0 ? (
              <EmptyState title="No open positions" description="You can still refer someone for the chapter in general." />
            ) : (
              <ul className="divide-y divide-zinc-200">
                {openings.map((o) => (
                  <li key={o.id} className="px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 text-[14px] font-medium text-zinc-900">
                          {o.title} {o.status === "closed" && <Badge>Closed</Badge>}
                        </p>
                        <p className="text-[12px] text-zinc-500">{o.departmentName ?? "Any department"}</p>
                        {o.description && <p className="mt-1 text-[13px] whitespace-pre-wrap text-zinc-600">{o.description}</p>}
                      </div>
                      <div className="flex shrink-0 gap-1">
                        {o.status === "open" && actor.memberId && <ReferButton openings={openings} departments={departments} openingId={o.id} />}
                        {hasPresidentAccess(actor) && <OpeningToggle opening={o} />}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        {actor.isLead && (
          <>
            <Panel title="New hires" description="Marked hired. Work through onboarding with each person.">
              {hires.length === 0 ? (
                <EmptyState title="No new hires yet" />
              ) : (
                <ul className="divide-y divide-zinc-200">
                  {hires.map((r) => (
                    <li key={r.id}>
                      <Link href={`/live/hiring/${r.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-zinc-50">
                        <span className="text-[14px] font-medium text-zinc-900">{r.candidateName}</span>
                        <Badge tone={r.checklistDone >= ONBOARDING_CHECKLIST.length ? "success" : "info"}>
                          Onboarding {r.checklistDone}/{ONBOARDING_CHECKLIST.length}
                        </Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            {closed.length > 0 && (
              <Panel title="Closed" description="Not moving forward or withdrawn.">
                <ul className="divide-y divide-zinc-200">
                  {closed.map((r) => (
                    <li key={r.id}>
                      <Link href={`/live/hiring/${r.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13.5px] hover:bg-zinc-50">
                        <span className="text-zinc-700">{r.candidateName}</span>
                        <Badge tone={stageTone[r.stage]}>{STAGE_LABELS[r.stage]}</Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
          </>
        )}
      </div>
    </>
  );
}
