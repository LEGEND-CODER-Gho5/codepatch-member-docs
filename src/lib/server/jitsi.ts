import "server-only";
import { createHmac, createSign } from "node:crypto";

/*
 * Embedded video rooms (Jitsi Meet) for portal meetings.
 *
 * Security model:
 *  - The room name is never the meeting id. It is an HMAC of the meeting id
 *    under a server secret, so nobody can guess or enumerate a room, and a
 *    room name leaked from one meeting says nothing about another.
 *  - The page that embeds the room only renders for a signed-in member who is
 *    allowed to join that meeting while it is live (checked by the caller).
 *  - When a JWT provider is configured, the video server itself rejects anyone
 *    without a short-lived token signed here: the token is bound to one room,
 *    carries the member's name, and makes only leads moderators.
 *
 * Environment:
 *   JITSI_DOMAIN       Jitsi host. Default "meet.jit.si". For JaaS use "8x8.vc".
 *   JITSI_APP_ID       JaaS app id ("vpaas-magic-cookie-..."), enables RS256 tokens.
 *   JITSI_KID          JaaS API key id (the "kid" header).
 *   JITSI_PRIVATE_KEY  JaaS private key (PEM; "\n" escapes are accepted).
 *   JITSI_JWT_SECRET   For a self-hosted Jitsi with token auth: HS256 shared secret.
 *   JITSI_APP_SECRET   Optional app id for self-hosted token auth (defaults to "codepatch").
 *   MEETING_ROOM_SECRET  Secret for room names. Falls back to JITSI_JWT_SECRET, then a dev-only value.
 */

export type JitsiPerson = { id: string; name: string; moderator: boolean };

export type JitsiSession = {
  domain: string;
  scriptUrl: string;
  roomName: string;
  jwt: string | null;
  /** True when the server refuses people without a token (JaaS or self-hosted token auth). */
  enforced: boolean;
  displayName: string;
};

const b64url = (input: Buffer | string) => Buffer.from(input).toString("base64url");

function roomSecret(): string {
  const secret = process.env.MEETING_ROOM_SECRET?.trim() || process.env.JITSI_JWT_SECRET?.trim();
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") throw new Error("Set MEETING_ROOM_SECRET (or JITSI_JWT_SECRET) before using video rooms.");
  return "development-only-room-secret";
}

export function jitsiDomain(): string {
  const raw = (process.env.JITSI_DOMAIN?.trim() || "meet.jit.si").toLowerCase();
  // A bare host only: no scheme, path, or credentials can reach the CSP or the script URL.
  return /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/.test(raw) ? raw : "meet.jit.si";
}

/** Keyed hash (hex) of a message under the room secret, for unguessable names and signed links. */
export function hmacTag(message: string, length = 32): string {
  return createHmac("sha256", roomSecret()).update(message).digest("hex").slice(0, length);
}

/** Unguessable, stable room name for one meeting. */
export function roomNameFor(meetingId: string): string {
  const tag = createHmac("sha256", roomSecret()).update(`codepatch-room:${meetingId}`).digest("hex").slice(0, 28);
  return `cp-${tag}`;
}

function sign(payload: Record<string, unknown>, header: Record<string, unknown>, alg: "RS256" | "HS256"): string | null {
  const head = b64url(JSON.stringify({ typ: "JWT", alg, ...header }));
  const body = b64url(JSON.stringify(payload));
  const data = `${head}.${body}`;
  if (alg === "HS256") {
    const secret = process.env.JITSI_JWT_SECRET?.trim();
    return secret ? `${data}.${createHmac("sha256", secret).update(data).digest("base64url")}` : null;
  }
  const key = process.env.JITSI_PRIVATE_KEY?.replace(/\\n/g, "\n").trim();
  if (!key) return null;
  const signer = createSign("RSA-SHA256");
  signer.update(data);
  return `${data}.${signer.sign(key).toString("base64url")}`;
}

export function createJitsiSession(meetingId: string, person: JitsiPerson): JitsiSession {
  const domain = jitsiDomain();
  const roomName = roomNameFor(meetingId);
  const now = Math.floor(Date.now() / 1000);
  const appId = process.env.JITSI_APP_ID?.trim();
  let jwt: string | null = null;
  let scriptUrl = `https://${domain}/external_api.js`;

  const user = { id: person.id, name: person.name, moderator: person.moderator ? "true" : "false" };
  if (appId && process.env.JITSI_PRIVATE_KEY) {
    // 8x8 JaaS: RS256, room-scoped, valid for 3 hours.
    scriptUrl = `https://${domain}/${appId}/external_api.js`;
    jwt = sign(
      {
        aud: "jitsi",
        iss: "chat",
        sub: appId,
        room: roomName,
        iat: now,
        nbf: now - 10,
        exp: now + 3 * 3600,
        context: {
          user: { ...user, id: person.id },
          features: { livestreaming: false, recording: false, transcription: false, "outbound-call": false, "sip-outbound-call": false },
        },
      },
      { kid: process.env.JITSI_KID?.trim() ?? "" },
      "RS256",
    );
  } else if (process.env.JITSI_JWT_SECRET) {
    // Self-hosted Jitsi with token authentication: HS256.
    const app = process.env.JITSI_APP_SECRET?.trim() || "codepatch";
    jwt = sign(
      { aud: app, iss: app, sub: domain, room: roomName, iat: now, nbf: now - 10, exp: now + 3 * 3600, moderator: person.moderator, context: { user } },
      {},
      "HS256",
    );
  }

  return { domain, scriptUrl, roomName: appId && jwt ? `${appId}/${roomName}` : roomName, jwt, enforced: jwt !== null, displayName: person.name };
}
