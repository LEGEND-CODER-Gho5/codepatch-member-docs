import type { Metadata } from "next";
import { MessagesView } from "@/components/portal/messages-view";
import { EmptyState, PageHeader } from "@/components/ui/primitives";
import { requirePortalPage } from "@/lib/server/portal";
import { listMemberOptions } from "@/lib/server/portal-data";
import { getThread, listConversations } from "@/lib/server/portal-extras";
import { isUuid } from "@/lib/validation";

export const metadata: Metadata = { title: "Messages" };

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ with?: string }> }) {
  const actor = await requirePortalPage();
  if (!actor.memberId) {
    return (
      <>
        <PageHeader title="Messages" />
        <EmptyState title="Sign in as a member to send messages" description="Messages are between members, so the administrator session has no inbox." />
      </>
    );
  }
  const { with: withId } = await searchParams;
  const [conversations, members, thread] = await Promise.all([
    listConversations(actor.memberId),
    listMemberOptions(),
    withId && isUuid(withId) ? getThread(actor.memberId, withId.toLowerCase()) : Promise.resolve(null),
  ]);
  return (
    <>
      <PageHeader title="Messages" description="Private one-to-one messages with other members." />
      <MessagesView
        meId={actor.memberId}
        conversations={conversations}
        members={members}
        active={thread && withId ? { otherId: withId.toLowerCase(), otherName: thread.otherName, messages: thread.messages } : null}
      />
    </>
  );
}
