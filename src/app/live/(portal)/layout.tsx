import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PortalHeader } from "@/components/portal/portal-header";
import { LiveRefresh } from "@/components/realtime";
import { requirePortalPage } from "@/lib/server/portal";
import { unreadCounts } from "@/lib/server/portal-extras";
import { getOrgInfo } from "@/lib/server/settings";

export const metadata: Metadata = { title: { default: "Member Portal", template: "%s · Member Portal" } };
export const dynamic = "force-dynamic";

/** Every page under /live passes through here: no member (or administrator) session, no portal. */
export default async function PortalLayout({ children }: { children: ReactNode }) {
  const actor = await requirePortalPage();
  const [org, unread] = await Promise.all([getOrgInfo(), unreadCounts(actor.memberId)]);
  return (
    <div className="min-h-dvh">
      <PortalHeader org={org} actor={actor} unread={unread} />
      <LiveRefresh scopes={["portal"]} />
      <main className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
