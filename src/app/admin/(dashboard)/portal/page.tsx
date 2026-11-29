import type { Metadata } from "next";
import Link from "next/link";
import { RoleTable } from "@/components/portal/admin-roles";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader, Panel } from "@/components/ui/primitives";
import { requireAdminPage } from "@/lib/server/auth";
import { getPortalAdminStats, listPortalAdminMembers } from "@/lib/server/portal-data";

export const metadata: Metadata = { title: "Member portal" };

export default async function AdminPortalPage() {
  await requireAdminPage();
  const [stats, members] = await Promise.all([getPortalAdminStats(), listPortalAdminMembers()]);
  const tiles = [
    ["Open tasks", stats.openTasks],
    ["Live meetings", stats.liveMeetings],
    ["Upcoming meetings", stats.upcomingMeetings],
    ["Referrals in progress", stats.pipeline],
    ["Hired", stats.hired],
    ["Leads", stats.leads],
  ] as const;
  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Member portal"
        description="Members sign in to the portal at /live with their personal password. Leads manage tasks, hiring, announcements, and meetings; you decide who is a lead."
        actions={
          <>
            <ButtonLink href="/live" size="sm">Open the portal</ButtonLink>
            <ButtonLink href="/admin/history?document=portal" size="sm">Portal activity</ButtonLink>
          </>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-6">
        {tiles.map(([label, value]) => (
          <div key={label} className="rounded-lg border border-zinc-200 bg-surface px-4 py-3 shadow-panel">
            <p className="text-[12px] font-medium text-zinc-500">{label}</p>
            <p className="tabular font-serif text-[24px] leading-tight font-medium">{value}</p>
          </div>
        ))}
      </div>
      <Panel title="Who leads" description="A lead's access starts and ends immediately. Every change is recorded in Edit History.">
        <RoleTable members={members} />
      </Panel>
      <p className="mt-4 text-[12.5px] text-zinc-500">
        When a referral is marked hired you are notified; create their account in{" "}
        <Link href="/admin/members" className="underline">Member Management</Link>.
      </p>
    </>
  );
}
