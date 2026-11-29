"use client";

import { useEffect, useRef, useState } from "react";

type Api = {
  addListener: (event: string, listener: (payload: never) => void) => void;
  dispose: () => void;
};
type ApiConstructor = new (domain: string, options: Record<string, unknown>) => Api;

export type InterviewSession = { domain: string; scriptUrl: string; roomName: string; jwt: string | null; displayName: string };

const externalApi = () => (window as unknown as { JitsiMeetExternalAPI?: ApiConstructor }).JitsiMeetExternalAPI;

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[data-jitsi="${src}"]`);
    if (existing) {
      if (externalApi()) resolve();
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
 * The embedded interview call, shared by members and guests. The room name, token,
 * and display name come from the server and are fixed for the life of the page.
 */
export function InterviewVideo({ session, subject, moderator, onHangup }: { session: InterviewSession; subject: string; moderator: boolean; onHangup?: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const config = useRef({ session, subject, moderator, onHangup });
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const c = config.current;
    let disposed = false;
    let instance: Api | null = null;
    (async () => {
      try {
        await loadScript(c.session.scriptUrl);
        const Ctor = externalApi();
        if (disposed || !host.current || !Ctor) return;
        instance = new Ctor(c.session.domain, {
          roomName: c.session.roomName,
          jwt: c.session.jwt ?? undefined,
          parentNode: host.current,
          width: "100%",
          height: "100%",
          userInfo: { displayName: c.session.displayName },
          configOverwrite: {
            subject: c.subject,
            prejoinConfig: { enabled: true },
            startWithAudioMuted: true,
            disableInviteFunctions: true,
            disableDeepLinking: true,
            doNotStoreRoom: true,
            enableInsecureRoomNameWarning: false,
            disableThirdPartyRequests: true,
            analytics: { disabled: true },
            hideLobbyButton: !c.moderator,
            remoteVideoMenu: { disableKick: !c.moderator, disableGrantModerator: !c.moderator },
            disableRemoteMute: !c.moderator,
            toolbarButtons: [
              "microphone", "camera", "desktop", "chat", "raisehand", "tileview", "participants-pane",
              "select-background", "settings", "fullscreen", "hangup",
              ...(c.moderator ? ["mute-everyone", "security"] : []),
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
        instance.addListener("videoConferenceJoined", (() => setState("ready")) as never);
        instance.addListener("readyToClose", (() => c.onHangup?.()) as never);
      } catch {
        if (!disposed) setState("error");
      }
    })();
    return () => {
      disposed = true;
      instance?.dispose();
    };
  }, []);

  return (
    <div className="relative h-full min-h-[60dvh] w-full overflow-hidden rounded-lg bg-black">
      <div ref={host} className="absolute inset-0" />
      {state === "error" && <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-[14px] text-white">The video service could not be reached. Check your connection and reload the page.</p>}
      {state === "loading" && <p className="pointer-events-none absolute inset-x-0 top-4 text-center text-[13px] text-zinc-300">Connecting to the video room…</p>}
    </div>
  );
}
