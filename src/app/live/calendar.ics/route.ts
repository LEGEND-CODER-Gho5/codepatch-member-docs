import { NextResponse } from "next/server";
import { getPortalActionActor } from "@/lib/server/portal";
import { listCalendarEvents } from "@/lib/server/portal-extras";

export const dynamic = "force-dynamic";

const esc = (text: string) => text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** A one-time download of the meetings this member may see (past 30 days to next 180), as an .ics file. */
export async function GET() {
  const actor = await getPortalActionActor();
  if (!actor) return new NextResponse("Sign in to the member portal first.", { status: 401 });
  const now = Date.now();
  const events = await listCalendarEvents(actor, new Date(now - 30 * 86_400_000).toISOString(), new Date(now + 180 * 86_400_000).toISOString());
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Code Patch STEM//Member Portal//EN", "CALSCALE:GREGORIAN", "X-WR-CALNAME:Code Patch STEM"];
  for (const e of events) {
    const startsAt = new Date(e.startsAt);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.id}@codepatch-portal`,
      `DTSTAMP:${stamp(new Date())}`,
      `DTSTART:${stamp(startsAt)}`,
      `DTEND:${stamp(new Date(startsAt.getTime() + e.durationMinutes * 60_000))}`,
      `SUMMARY:${esc(e.title)}`,
      ...(e.location ? [`LOCATION:${esc(e.location)}`] : []),
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return new NextResponse(lines.join("\r\n"), {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="codepatch-calendar.ics"', "Cache-Control": "no-store" },
  });
}
