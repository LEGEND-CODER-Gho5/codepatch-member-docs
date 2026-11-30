import { ArrowLeft, VideoOff } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RoomClient } from "@/components/portal/room-client";
import { LiveRefresh } from "@/components/realtime";
import { canJoinMeeting, canRunMeeting } from "@/lib/portal";
import { createJitsiSession } from "@/lib/server/jitsi";
import { requirePortalPage } from "@/lib/server/portal";
import { getMeeting, listDepartmentOptions, listMemberOptions } from "@/lib/server/portal-data";
import { isUuid } from "@/lib/validation";

export const metadata: Metadata = { title: "Meeting room", referrer: "no-referrer" };
export const dynamic = "force-dynamic";

function Notice({ title, body, href }: { title: string; body: string; href: string }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
      <VideoOff className="size-9 text-zinc-400" />
      <h1 className="font-serif text-[22px] font-medium">{title}</h1>
      <p className="text-[14px] text-zinc-600">{body}</p>
      <Link href={href} className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-brand-700 hover:underline">
        <ArrowLeft className="size-4" /> Back to the meeting
      </Link>
    </main>
  );
}

/**
 * The secure room: a page of its own (outside the portal chrome), reachable only by a
 * signed-in member who may join this meeting while it is live. The room name and token are
 * made here on the server, per visit, and never trusted from the browser.
 */
export default async function RoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const actor = await requirePortalPage();
  const meeting = await getMeeting(actor, id);
  if (!meeting) notFound();
  const back = `/live/meetings/${meeting.id}`;

  if (!actor.memberId) return <Notice title="Sign in as a member" body="Video rooms need a member sign-in so the club can see who is in the room." href={back} />;
  if (meeting.status !== "live") {
    return <Notice title={meeting.status === "scheduled" ? "This meeting hasn't started" : "This meeting is over"} body={meeting.status === "scheduled" ? "The room opens as soon as a host starts the meeting." : "The room is closed. Notes and attendance are on the meeting page."} href={back} />;
  }
  if (!canJoinMeeting(actor, { departmentId: meeting.departmentId, status: meeting.status })) notFound();

  const canRun = canRunMeeting(actor, { hostId: meeting.hostId });
  const session = createJitsiSession(meeting.id, { id: actor.memberId, name: actor.name, moderator: canRun });
  const [members, departments] = canRun ? await Promise.all([listMemberOptions(), listDepartmentOptions()]) : [[], []];

  return (
    <>
      <LiveRefresh scopes={["portal"]} />
      <RoomClient
        meeting={meeting}
        canRun={canRun}
        myId={actor.memberId}
        members={members}
        departments={departments}
        session={{ domain: session.domain, scriptUrl: session.scriptUrl, roomName: session.roomName, jwt: session.jwt, displayName: session.displayName, enforced: session.enforced }}
      />
    </>
  );
}
