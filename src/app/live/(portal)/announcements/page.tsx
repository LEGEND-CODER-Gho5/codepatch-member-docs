import type { Metadata } from "next";
import { AnnouncementList, NewAnnouncementButton } from "@/components/portal/announcements";
import { PageHeader, Panel } from "@/components/ui/primitives";
import { requirePortalPage } from "@/lib/server/portal";
import { listAnnouncements } from "@/lib/server/portal-data";

export const metadata: Metadata = { title: "News" };

export default async function AnnouncementsPage() {
  const actor = await requirePortalPage();
  const items = await listAnnouncements(100);
  return (
    <>
      <PageHeader title="News & announcements" description="What the leads want every member to know." actions={actor.isLead ? <NewAnnouncementButton /> : undefined} />
      <Panel>
        <AnnouncementList items={items} isLead={actor.isLead} />
      </Panel>
    </>
  );
}
