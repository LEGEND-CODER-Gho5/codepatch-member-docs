"use client";

import { Circle, Square } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "@/components/ui/toast";

type DisplayOptions = DisplayMediaStreamOptions & { preferCurrentTab?: boolean };

/** Tells everyone in the call (through the video room's chat) that recording started or stopped. */
function announce(text: string) {
  window.dispatchEvent(new CustomEvent("sprout2stem:announce", { detail: text }));
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

function fileName(title: string): string {
  const stamp = new Date().toISOString().slice(0, 16).replace("T", "-").replace(":", "");
  const base = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "meeting";
  return `${base}-${stamp}.webm`;
}

/**
 * Records the meeting on this device only. The browser asks which tab to share (choose this
 * one, with tab audio); the member's own microphone is mixed in. The recording is built in
 * memory and downloaded to the device when stopped. Nothing is uploaded anywhere.
 */
export function LocalRecorder({ title }: { title: string }) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const cleanup = useRef<() => void>(() => undefined);
  const supported = typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getDisplayMedia) && typeof MediaRecorder !== "undefined";

  const stop = useCallback(() => {
    if (recorder.current && recorder.current.state !== "inactive") recorder.current.stop();
  }, []);

  async function start() {
    let display: MediaStream;
    try {
      display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true, preferCurrentTab: true } as DisplayOptions);
    } catch {
      return; // the member cancelled the picker
    }
    let mic: MediaStream | null = null;
    try {
      mic = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      toast("Your microphone isn't included in the recording.", { kind: "error" });
    }

    // Mix the shared tab's sound (everyone else) with this member's microphone.
    const context = new AudioContext();
    const mix = context.createMediaStreamDestination();
    for (const source of [display, mic]) {
      if (source && source.getAudioTracks().length > 0) context.createMediaStreamSource(new MediaStream(source.getAudioTracks())).connect(mix);
    }
    if (display.getAudioTracks().length === 0) toast("No tab audio was shared, so other people's voices won't be recorded. Tick \"Share tab audio\" next time.", { kind: "error" });
    const stream = new MediaStream([...display.getVideoTracks(), ...mix.stream.getAudioTracks()]);

    const mimeType = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find((type) => MediaRecorder.isTypeSupported(type));
    const instance = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    instance.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    instance.onstop = () => {
      cleanup.current();
      setRecording(false);
      announce("Recording stopped.");
      if (chunks.length === 0) return;
      const url = URL.createObjectURL(new Blob(chunks, { type: instance.mimeType || "video/webm" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName(title);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      toast("Recording saved to your device");
    };
    cleanup.current = () => {
      for (const s of [display, mic, stream]) s?.getTracks().forEach((track) => track.stop());
      void context.close();
    };
    // "Stop sharing" in the browser's own bar ends the recording too.
    display.getVideoTracks()[0]?.addEventListener("ended", () => stop());

    recorder.current = instance;
    instance.start(1000);
    setSeconds(0);
    setRecording(true);
    announce("This meeting is being recorded by the host on their device.");
  }

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => {
      clearInterval(timer);
      window.removeEventListener("beforeunload", warn);
    };
  }, [recording]);

  // Leaving the room stops and saves whatever has been recorded.
  useEffect(() => stop, [stop]);

  if (!supported) return null;
  return (
    <button
      type="button"
      onClick={recording ? stop : () => void start()}
      title={recording ? "Stop and save the recording to this device" : "Record this meeting to this device"}
      className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[12.5px] font-medium ${recording ? "bg-red-600 text-white hover:bg-red-700" : "bg-white/10 text-white hover:bg-white/20"}`}
    >
      {recording ? <Square className="size-3.5 fill-current" /> : <Circle className="size-3.5 fill-red-500 text-red-500" />}
      {recording ? `Stop · ${clock(seconds)}` : "Record"}
    </button>
  );
}
