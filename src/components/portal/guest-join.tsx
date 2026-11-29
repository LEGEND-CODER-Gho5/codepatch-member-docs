"use client";

import { Loader2, Video } from "lucide-react";
import { useEffect, useState } from "react";
import { guestInterviewSessionAction, type GuestSession } from "@/actions/portal-interviews";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { InterviewVideo } from "./interview-video";

type Phase = "form" | "waiting" | "live" | "left";

export function GuestJoin({ token, suggestedName }: { token: string; suggestedName: string }) {
  const [name, setName] = useState(suggestedName);
  const [phase, setPhase] = useState<Phase>("form");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [session, setSession] = useState<GuestSession | null>(null);
  const [joinedName, setJoinedName] = useState("");

  async function attempt(who: string): Promise<void> {
    const result = await guestInterviewSessionAction({ token, name: who });
    if (!result.ok) {
      setError(result.error);
      setPhase("form");
      return;
    }
    setError("");
    if (result.data.status === "ready") {
      setSession(result.data.session);
      setPhase("live");
    } else {
      setPhase("waiting");
    }
  }

  async function join() {
    setBusy(true);
    setJoinedName(name);
    try {
      await attempt(name);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  // While the interviewer hasn't opened the room yet, ask again every few seconds.
  useEffect(() => {
    if (phase !== "waiting") return;
    const timer = setInterval(() => void attempt(joinedName).catch(() => undefined), 5000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, joinedName]);

  if (phase === "live" && session) {
    return (
      <div className="flex h-dvh flex-col bg-zinc-100 p-3">
        <InterviewVideo session={session} subject="Interview" moderator={false} onHangup={() => setPhase("left")} />
      </div>
    );
  }

  if (phase === "left") {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
        <h1 className="font-serif text-[22px] font-medium">You&apos;ve left the interview</h1>
        <p className="text-[14px] text-zinc-600">Thank you for your time. You can close this page, or rejoin below if you left by mistake.</p>
        <Button onClick={() => setPhase("form")}>Rejoin</Button>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-5 px-6">
      <div className="text-center">
        <Video className="mx-auto mb-3 size-9 text-brand-700" />
        <h1 className="font-serif text-[24px] font-medium">Join your interview</h1>
        <p className="mt-1 text-[14px] text-zinc-600">No account needed. Enter your name and join. You may be asked to allow your camera and microphone.</p>
      </div>
      {phase === "waiting" ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-zinc-200 bg-surface px-4 py-6 text-center">
          <Loader2 className="size-5 animate-spin text-zinc-500" />
          <p className="text-[14px] font-medium text-zinc-900">Waiting for your interviewer</p>
          <p className="text-[13px] text-zinc-600">Keep this page open. You&apos;ll be let in automatically as soon as the room opens.</p>
        </div>
      ) : (
        <div className="space-y-4">
          <Field label="Your name" htmlFor="guest-name">
            <Input id="guest-name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && name.trim() && !busy && void join()} autoFocus />
          </Field>
          {error && <p role="alert" className="text-[13px] text-red-700">{error}</p>}
          <Button variant="primary" className="w-full" disabled={busy || !name.trim()} onClick={join}>
            Join interview
          </Button>
        </div>
      )}
    </main>
  );
}
