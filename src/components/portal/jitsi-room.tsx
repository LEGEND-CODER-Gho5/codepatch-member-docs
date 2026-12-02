"use client";

import { Hand, Lock, LogOut, MessageSquare, MicOff, Monitor, Maximize2, LayoutGrid, ShieldCheck, Smile } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { joinMeetingAction, leaveMeetingAction, lowerHandAction, raiseHandAction } from "@/actions/portal-meetings";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";

type Api = {
  executeCommand: (command: string, ...args: unknown[]) => void;
  addListener: (event: string, listener: (payload: never) => void) => void;
  dispose: () => void;
  getNumberOfParticipants: () => number;
};
type ApiConstructor = new (domain: string, options: Record<string, unknown>) => Api;

declare global {
  interface Window {
    JitsiMeetExternalAPI?: ApiConstructor;
  }
}

export type JitsiProps = {
  meetingId: string;
  title: string;
  domain: string;
  scriptUrl: string;
  roomName: string;
  jwt: string | null;
  displayName: string;
  canRun: boolean;
  onLeave: () => void;
  onEndForAll?: () => Promise<boolean>;
};

const EMOJI = ["👍", "👏", "❤️", "😂", "🎉", "🤔"];

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[data-jitsi="${src}"]`);
    if (existing) {
      if (window.JitsiMeetExternalAPI) resolve();
      else existing.addEventListener("load", () => resolve(), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.dataset.jitsi = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("The video service could not be reached."));
    document.head.appendChild(script);
  });
}

/**
 * The embedded video call. The room name, token, and display name come from the
 * server and are fixed for the life of the page (the effect below runs once), so
 * a realtime refresh of the surrounding page never reconnects the call.
 */
export function JitsiRoom(props: JitsiProps) {
  const { meetingId, title, domain, scriptUrl, roomName, jwt, displayName, canRun, onLeave, onEndForAll } = props;
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const handRef = useRef(false);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [hand, setHand] = useState(false);
  const [people, setPeople] = useState(1);
  const [lobby, setLobby] = useState(false);
  const config = useRef({ meetingId, title, domain, scriptUrl, roomName, jwt, displayName, canRun, onLeave });

  useEffect(() => {
    const c = config.current;
    let disposed = false;
    let left = false;
    const leaveOnce = () => {
      if (left) return;
      left = true;
      void leaveMeetingAction({ meetingId: c.meetingId });
    };
    (async () => {
      try {
        await loadScript(c.scriptUrl);
        if (disposed || !host.current || !window.JitsiMeetExternalAPI) return;
        const instance = new window.JitsiMeetExternalAPI(c.domain, {
          roomName: c.roomName,
          jwt: c.jwt ?? undefined,
          parentNode: host.current,
          width: "100%",
          height: "100%",
          userInfo: { displayName: c.displayName },
          configOverwrite: {
            subject: c.title,
            prejoinConfig: { enabled: true },
            startWithAudioMuted: true,
            startWithVideoMuted: false,
            disableInviteFunctions: true,
            disableDeepLinking: true,
            doNotStoreRoom: true,
            enableInsecureRoomNameWarning: false,
            enableLobbyChat: true,
            disableThirdPartyRequests: true,
            analytics: { disabled: true },
            hideLobbyButton: !c.canRun,
            remoteVideoMenu: { disableKick: !c.canRun, disableGrantModerator: !c.canRun },
            disableRemoteMute: !c.canRun,
            toolbarButtons: [
              "microphone", "camera", "desktop", "chat", "raisehand", "reactions", "tileview", "participants-pane",
              "select-background", "settings", "fullscreen", "hangup", "noisesuppression", "closedcaptions",
              ...(c.canRun ? ["mute-everyone", "security"] : []),
            ],
          },
          interfaceConfigOverwrite: {
            SHOW_JITSI_WATERMARK: false,
            SHOW_WATERMARK_FOR_GUESTS: false,
            SHOW_BRAND_WATERMARK: false,
            MOBILE_APP_PROMO: false,
            HIDE_INVITE_MORE_HEADER: true,
          },
        });
        api.current = instance;
        instance.addListener("videoConferenceJoined", (() => {
          setState("ready");
          void joinMeetingAction({ meetingId: c.meetingId });
          setPeople(instance.getNumberOfParticipants());
        }) as never);
        const recount = (() => setPeople(instance.getNumberOfParticipants())) as never;
        instance.addListener("participantJoined", recount);
        instance.addListener("participantLeft", recount);
        instance.addListener("raiseHandUpdated", ((event: { handRaised: number }) => {
          const up = event.handRaised > 0;
          if (up === handRef.current) return;
          handRef.current = up;
          setHand(up);
          void (up ? raiseHandAction({ meetingId: c.meetingId }) : lowerHandAction({ meetingId: c.meetingId }));
        }) as never);
        const finish = (() => {
          leaveOnce();
          c.onLeave();
        }) as never;
        instance.addListener("videoConferenceLeft", finish);
        instance.addListener("readyToClose", finish);
        window.setTimeout(() => setState((s) => (s === "loading" ? "ready" : s)), 6000);
      } catch (e) {
        if (!disposed) {
          setError(e instanceof Error ? e.message : "The video service could not be loaded.");
          setState("error");
        }
      }
    })();
    const onUnload = () => leaveOnce();
    window.addEventListener("pagehide", onUnload);
    // The local recorder posts a notice into the call's chat so everyone knows.
    const onAnnounce = (event: Event) => {
      const text = (event as CustomEvent<unknown>).detail;
      if (typeof text === "string") api.current?.executeCommand("sendChatMessage", text);
    };
    window.addEventListener("sprout2stem:announce", onAnnounce);
    return () => {
      disposed = true;
      window.removeEventListener("pagehide", onUnload);
      window.removeEventListener("sprout2stem:announce", onAnnounce);
      leaveOnce();
      api.current?.dispose();
      api.current = null;
    };
  }, []);

  const cmd = useCallback((name: string, ...args: unknown[]) => api.current?.executeCommand(name, ...args), []);

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div ref={stage} className="relative min-h-0 flex-1 overflow-hidden rounded-xl bg-black ring-1 ring-black/20">
        <div ref={host} className="absolute inset-0" />
        {state !== "ready" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-charcoal-950 text-center text-white">
            {state === "loading" ? (
              <>
                <ShieldCheck className="size-8 animate-pulse text-emerald-400" />
                <p className="text-[14px] font-medium">Securing your room…</p>
                <p className="max-w-xs text-[12.5px] text-zinc-400">Your browser will ask for camera and microphone access. Nobody outside the club can enter.</p>
              </>
            ) : (
              <>
                <Lock className="size-8 text-red-400" />
                <p className="text-[14px] font-medium">Couldn&apos;t open the video room</p>
                <p className="max-w-xs text-[12.5px] text-zinc-400">{error}</p>
                <Button onClick={() => window.location.reload()}>Try again</Button>
              </>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-zinc-200 bg-surface px-2.5 py-2 shadow-panel">
        <Button
          size="sm"
          variant={hand ? "primary" : "secondary"}
          onClick={() => {
            cmd("toggleRaiseHand");
          }}
        >
          <Hand /> {hand ? "Lower hand" : "Raise hand"}
        </Button>
        <div className="flex items-center gap-0.5 rounded-md border border-zinc-200 px-1" role="group" aria-label="Quick reactions">
          <Smile className="mx-1 size-4 text-zinc-400" aria-hidden />
          {EMOJI.map((emoji) => (
            <button
              key={emoji}
              type="button"
              title="Send reaction"
              className="rounded px-1 py-0.5 text-[17px] transition-transform hover:scale-125 hover:bg-zinc-100"
              onClick={() => cmd("sendChatMessage", emoji)}>
              {emoji}
            </button>
          ))}
        </div>
        <Button size="sm" onClick={() => cmd("toggleShareScreen")}>
          <Monitor /> Share screen
        </Button>
        <Button size="sm" onClick={() => cmd("toggleChat")}>
          <MessageSquare /> Chat
        </Button>
        <Button size="sm" onClick={() => cmd("toggleTileView")}>
          <LayoutGrid /> Tiles
        </Button>
        <Button size="sm" variant="ghost" onClick={() => void stage.current?.requestFullscreen?.()}>
          <Maximize2 /> <span className="hidden sm:inline">Full screen</span>
        </Button>
        {canRun && (
          <>
            <span className="mx-1 hidden h-5 w-px bg-zinc-200 sm:block" aria-hidden />
            <Button size="sm" onClick={() => cmd("muteEveryone")}>
              <MicOff /> Mute all
            </Button>
            <Button
              size="sm"
              variant={lobby ? "primary" : "secondary"}
              onClick={() => {
                cmd("toggleLobby", !lobby);
                setLobby(!lobby);
                toast(!lobby ? "Lobby on: people wait for your approval" : "Lobby off");
              }}
            >
              <Lock /> Lobby
            </Button>
            {onEndForAll && (
              <Button
                size="sm"
                variant="danger-outline"
                onClick={async () => {
                  if (!window.confirm("End the meeting for everyone and save the record?")) return;
                  if (await onEndForAll()) cmd("hangup");
                }}
              >
                End for all
              </Button>
            )}
          </>
        )}
        <span className="ml-auto flex items-center gap-3 text-[12px] text-zinc-500">
          <span className="hidden items-center gap-1 sm:inline-flex">
            <ShieldCheck className="size-3.5 text-emerald-600" /> Members only
          </span>
          <span className="tabular">{people} in call</span>
          <Button size="sm" variant="danger" onClick={() => cmd("hangup")}>
            <LogOut /> Leave
          </Button>
        </span>
      </div>
    </div>
  );
}
