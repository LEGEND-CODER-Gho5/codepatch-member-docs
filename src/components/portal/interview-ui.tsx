"use client";

import { ArrowLeft, Copy, Link2, Radio, Video } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { createGuestLinkAction, endInterviewAction, openInterviewAction, revokeGuestLinkAction } from "@/actions/portal-interviews";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { Badge } from "@/components/ui/primitives";
import { InterviewVideo, type InterviewSession } from "./interview-video";
import { useRun } from "./use-run";

/** The page address never changes while the page is open. */
const subscribeToNothing = () => () => {};

/** Create, copy, or revoke the candidate's no-account link. Any member can. */
export function GuestLinkControls({ referralId, path: initialPath }: { referralId: string; path: string | null }) {
  const { run, pending } = useRun();
  const [path, setPath] = useState(initialPath);
  // The site address, known only in the browser (empty while the page is drawn on the server).
  const origin = useSyncExternalStore(subscribeToNothing, () => window.location.origin, () => "");

  async function copy() {
    if (!path) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`);
      toast("Guest link copied");
    } catch {
      toast("Couldn't copy. Select the link and copy it by hand.", { kind: "error" });
    }
  }

  return (
    <div className="space-y-2">
      {path ? (
        <>
          <input readOnly aria-label="Guest interview link" value={`${origin}${path}`} onFocus={(e) => e.currentTarget.select()} className="h-9 w-full rounded-md border border-zinc-300 bg-surface px-2.5 font-mono text-[12px] text-zinc-700" />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="primary" onClick={copy}>
              <Copy /> Copy link
            </Button>
            <Button size="sm" disabled={pending} onClick={() => run(() => createGuestLinkAction({ referralId }), { success: "New link created. The old one no longer works.", onOk: (d) => setPath(d.path) })}>
              New link
            </Button>
            <Button
              size="sm"
              variant="danger-outline"
              disabled={pending}
              onClick={() => {
                if (window.confirm("Revoke this link? The candidate will no longer be able to join with it.")) void run(() => revokeGuestLinkAction({ referralId }), { success: "Link revoked", onOk: () => setPath(null) });
              }}
            >
              Revoke
            </Button>
          </div>
          <p className="text-[12px] text-zinc-500">Anyone with this link can join the interview without an account, for 14 days. Send it only to the candidate.</p>
        </>
      ) : (
        <Button size="sm" variant="primary" disabled={pending} onClick={() => run(() => createGuestLinkAction({ referralId }), { success: "Guest link created", onOk: (d) => setPath(d.path) })}>
          <Link2 /> Create guest link
        </Button>
      )}
    </div>
  );
}

/** The interview card on a referral page: join the room, and share the guest link. */
export function InterviewPanel({ referralId, open, path }: { referralId: string; open: boolean; path: string | null }) {
  return (
    <div className="space-y-4 px-4 py-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href={`/live/interview/${referralId}`} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-emerald-700 px-3.5 text-[13.5px] font-medium text-white shadow-sm hover:bg-emerald-800">
          <Video className="size-4" /> {open ? "Join interview room" : "Start interview room"}
        </Link>
        {open && (
          <Badge tone="success">
            <Radio className="size-3" /> Open now
          </Badge>
        )}
        <p className="text-[12.5px] text-zinc-500">Any member can join and take part.</p>
      </div>
      <div>
        <p className="mb-1.5 text-[12.5px] font-medium text-zinc-700">Candidate link (no account needed)</p>
        <GuestLinkControls referralId={referralId} path={path} />
      </div>
    </div>
  );
}

/** The members' interview room: video, plus the controls to end it and share the link. */
export function InterviewRoom({ referralId, candidateName, session, guestPath }: { referralId: string; candidateName: string; session: InterviewSession; guestPath: string | null }) {
  const router = useRouter();
  const { run, pending } = useRun();

  // Entering the room opens it for a waiting candidate (idempotent on the server).
  useEffect(() => {
    void openInterviewAction({ referralId });
  }, [referralId]);

  const back = `/live/hiring/${referralId}`;
  return (
    <div className="flex h-dvh flex-col bg-zinc-100">
      <header className="theme-fixed flex h-12 shrink-0 items-center gap-3 border-b border-black/40 bg-charcoal-950 px-3 text-white sm:px-4">
        <Link href={back} className="inline-flex items-center gap-1.5 text-[13px] text-zinc-300 hover:text-white">
          <ArrowLeft className="size-4" /> <span className="hidden sm:inline">Referral</span>
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-center text-[14px] font-semibold sm:text-left">Interview: {candidateName}</h1>
        <Badge tone="success">
          <Radio className="size-3 animate-pulse" /> Live
        </Badge>
      </header>
      <div className="grid min-h-0 flex-1 gap-3 p-3 lg:grid-cols-[1fr_340px]">
        <div className="min-h-[60dvh] min-w-0 lg:min-h-0">
          <InterviewVideo session={session} subject={`Interview: ${candidateName}`} moderator onHangup={() => router.push(back)} />
        </div>
        <aside className="space-y-4 overflow-y-auto rounded-lg border border-zinc-200 bg-surface p-4">
          <div>
            <p className="mb-1.5 text-[13px] font-semibold text-zinc-900">Candidate link</p>
            <GuestLinkControls referralId={referralId} path={guestPath} />
          </div>
          <div className="border-t border-zinc-200 pt-4">
            <p className="mb-2 text-[12.5px] text-zinc-600">Notes and the decision live on the referral page. Closing the room tells a waiting candidate it isn&apos;t open.</p>
            <Button variant="danger-outline" disabled={pending} onClick={() => run(() => endInterviewAction({ referralId }), { success: "Interview room closed", onOk: () => router.push(back), refresh: false })}>
              Close interview room
            </Button>
          </div>
        </aside>
      </div>
    </div>
  );
}
