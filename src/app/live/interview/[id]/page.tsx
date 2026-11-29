import { ArrowLeft, VideoOff } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { InterviewRoom } from "@/components/portal/interview-ui";
import { isInterviewStage } from "@/lib/portal";
import { guestTokenFor, interviewRoomKey, loadInterview } from "@/lib/server/interview";
import { createJitsiSession } from "@/lib/server/jitsi";
import { requirePortalPage } from "@/lib/server/portal";
import { getReferral } from "@/lib/server/portal-data";
import { isUuid } from "@/lib/validation";

export const metadata: Metadata = { title: "Interview room", referrer: "no-referrer" };
export const dynamic = "force-dynamic";

function Notice({ title, body, href }: { title: string; body: string; href: string }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
      <VideoOff className="size-9 text-zinc-400" />
      <h1 className="font-serif text-[22px] font-medium">{title}</h1>
      <p className="text-[14px] text-zinc-600">{body}</p>
      <Link href={href} className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-brand-700 hover:underline">
        <ArrowLeft className="size-4" /> Back to hiring
      </Link>
    </main>
  );
}

/** The members' interview room: any signed-in member may join. Names and tokens are made here, never trusted from the browser. */
export default async function InterviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const actor = await requirePortalPage();
  const back = `/live/hiring/${id}`;
  if (!actor.memberId) return <Notice title="Sign in as a member" body="Interview rooms need a member sign-in so the team can see who is in the room." href="/live/hiring" />;
  const referral = await getReferral(actor, id);
  const state = await loadInterview(id);
  if (!referral || !state) notFound();
  if (!isInterviewStage(state.stage)) return <Notice title="This interview is over" body="The candidate is no longer in the hiring process, so the room is closed." href={back} />;

  const session = createJitsiSession(interviewRoomKey(id), { id: actor.memberId, name: actor.name, moderator: true });
  const guestPath = state.linkActive ? `/interview/${guestTokenFor(id, state.linkVersion)}` : null;
  return (
    <InterviewRoom
      referralId={id}
      candidateName={state.erased ? "Candidate" : state.candidateName}
      guestPath={guestPath}
      session={{ domain: session.domain, scriptUrl: session.scriptUrl, roomName: session.roomName, jwt: session.jwt, displayName: session.displayName }}
    />
  );
}
