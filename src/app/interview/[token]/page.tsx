import { VideoOff } from "lucide-react";
import type { Metadata } from "next";
import { GuestJoin } from "@/components/portal/guest-join";
import { resolveGuestToken } from "@/lib/server/interview";

export const metadata: Metadata = { title: "Join your interview", referrer: "no-referrer", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Public page for a candidate: no account, no chapter password. The signed link in the address is the only credential. */
export default async function GuestInterviewPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const state = await resolveGuestToken(token);
  if (!state) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
        <VideoOff className="size-9 text-zinc-400" />
        <h1 className="font-serif text-[22px] font-medium">This link isn&apos;t working</h1>
        <p className="text-[14px] text-zinc-600">It may have expired or been replaced. Please ask your contact for a new interview link.</p>
      </main>
    );
  }
  return <GuestJoin token={token} suggestedName={state.erased ? "" : state.candidateName} />;
}
