import type { Metadata } from "next";
import { MarkAllRead, NotificationsList } from "@/components/portal/notifications-list";
import { EmptyState, PageHeader, Panel } from "@/components/ui/primitives";
import { requirePortalPage } from "@/lib/server/portal";
import { listNotifications } from "@/lib/server/portal-extras";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const actor = await requirePortalPage();
  if (!actor.memberId) {
    return (
      <>
        <PageHeader title="Notifications" />
        <EmptyState title="Sign in as a member to see notifications" />
      </>
    );
  }
  const items = await listNotifications(actor.memberId);
  return (
    <>
      <PageHeader title="Notifications" description="Everything that needs your attention." actions={<MarkAllRead disabled={items.every((n) => n.read)} />} />
      <Panel>
        <NotificationsList items={items} />
      </Panel>
    </>
  );
}
