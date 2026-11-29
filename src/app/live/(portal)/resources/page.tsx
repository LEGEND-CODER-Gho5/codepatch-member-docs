import type { Metadata } from "next";
import { AddResourceButton, ResourceList } from "@/components/portal/resources";
import { PageHeader } from "@/components/ui/primitives";
import { requirePortalPage } from "@/lib/server/portal";
import { listDepartmentOptions } from "@/lib/server/portal-data";
import { listResources } from "@/lib/server/portal-extras";

export const metadata: Metadata = { title: "Resources" };

export default async function ResourcesPage() {
  const actor = await requirePortalPage();
  const [items, departments] = await Promise.all([listResources(actor), actor.isLead ? listDepartmentOptions() : Promise.resolve([])]);
  return (
    <>
      <PageHeader title="Resources" description="Links, documents, and tools the leads want you to have." actions={actor.isLead ? <AddResourceButton departments={departments} /> : undefined} />
      <ResourceList items={items} isLead={actor.isLead} />
    </>
  );
}
