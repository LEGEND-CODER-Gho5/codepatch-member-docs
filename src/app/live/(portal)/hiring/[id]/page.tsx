import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ReferralWorkbench, stageTone, WithdrawButton } from "@/components/portal/hiring";
import { Badge, KeyValue, PageHeader, Panel } from "@/components/ui/primitives";
import { formatDateTimeShort } from "@/lib/format";
import { InterviewPanel } from "@/components/portal/interview-ui";
import { isInterviewStage, STAGE_LABELS } from "@/lib/portal";
import { guestTokenFor, loadInterview } from "@/lib/server/interview";
import { requirePortalPage } from "@/lib/server/portal";
import { getReferral, listRoster } from "@/lib/server/portal-data";
import { isUuid } from "@/lib/validation";

export const metadata: Metadata = { title: "Referral" };

export default async function ReferralPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const actor = await requirePortalPage();
  const referral = await getReferral(actor, id);
  if (!referral) notFound();
  const leads = actor.isLead ? (await listRoster(actor)).map((m) => ({ id: m.id, name: m.fullName })) : [];
  const interview = actor.memberId && isInterviewStage(referral.stage) ? await loadInterview(referral.id) : null;
  const isOwn = referral.referrerId !== null && referral.referrerId === actor.memberId;

  return (
    <>
      <Link href="/live/hiring" className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-zinc-500 hover:text-zinc-900">
        <ArrowLeft className="size-4" /> Hiring
      </Link>
      <PageHeader
        title={referral.candidateName}
        description={`Referred by ${referral.referrerName} on ${formatDateTimeShort(referral.createdAt)}`}
        actions={<Badge tone={stageTone[referral.stage]}>{STAGE_LABELS[referral.stage]}</Badge>}
      />
      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <Panel title="Details" bodyClassName="space-y-3 px-4 py-4">
          <KeyValue label="Position">{referral.openingTitle ?? "General referral"}</KeyValue>
          <KeyValue label="Interested in">{referral.interestDepartment ?? "Not specified"}</KeyValue>
          {referral.canManage && <KeyValue label="Email">{referral.candidateEmail ?? "—"}</KeyValue>}
          {(referral.canManage || isOwn) && referral.relationship && <KeyValue label="How they know them">{referral.relationship}</KeyValue>}
          {(referral.canManage || isOwn) && referral.reason && <KeyValue label="Why a good fit">{referral.reason}</KeyValue>}
          {referral.assignedToName && <KeyValue label="Reviewing lead">{referral.assignedToName}</KeyValue>}
          {referral.interviewAt && <KeyValue label="Interview">{formatDateTimeShort(referral.interviewAt)}</KeyValue>}
          {referral.erased && <p className="text-[12.5px] text-zinc-500">Personal details were erased.</p>}
          {isOwn && (referral.stage === "referred" || referral.stage === "screening") && <WithdrawButton referralId={referral.id} />}
        </Panel>
        <Panel title={referral.canManage ? "Manage" : "Status"}>
          {referral.canManage ? (
            <ReferralWorkbench referral={referral} leads={leads} />
          ) : actor.isLead ? (
            <p className="px-4 py-6 text-[13.5px] text-zinc-600">You referred this person, so you can&apos;t review it yourself. Another lead or the administrator will decide.</p>
          ) : (
            <p className="px-4 py-6 text-[13.5px] text-zinc-600">
              Current status: <strong>{STAGE_LABELS[referral.stage]}</strong>. The leads review referrals and will reach out to the candidate.
            </p>
          )}
        </Panel>
      </div>
      {interview && (
        <div className="mt-6">
          <Panel title="Interview" description="Interviews happen here. Any member can join, and the candidate joins from a link with no account.">
            <InterviewPanel referralId={referral.id} open={interview.open} path={interview.linkActive ? `/interview/${guestTokenFor(referral.id, interview.linkVersion)}` : null} />
          </Panel>
        </div>
      )}
    </>
  );
}
