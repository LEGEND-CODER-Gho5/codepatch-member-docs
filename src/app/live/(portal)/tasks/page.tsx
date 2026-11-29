import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { NewTaskButton, TaskRow, TeamTaskList } from "@/components/portal/tasks";
import { EmptyState, PageHeader, Panel } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { requirePortalPage } from "@/lib/server/portal";
import { listDepartmentOptions, listMemberOptions, listMyTasks, listTeamTasks } from "@/lib/server/portal-data";

export const metadata: Metadata = { title: "Tasks" };

export default async function TasksPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const actor = await requirePortalPage();
  const params = await searchParams;
  const team = actor.isLead && params.view === "team";
  const [mine, teamTasks, members, departments] = await Promise.all([
    actor.memberId ? listMyTasks(actor.memberId) : Promise.resolve([]),
    team ? listTeamTasks() : Promise.resolve([]),
    actor.isLead ? listMemberOptions() : Promise.resolve([]),
    actor.isLead ? listDepartmentOptions() : Promise.resolve([]),
  ]);
  const open = mine.filter((t) => t.status !== "done");
  const done = mine.filter((t) => t.status === "done");
  const tab = (active: boolean) =>
    cn("rounded-md px-3 py-1.5 text-[13px] font-medium", active ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-200/60");

  return (
    <>
      <PageHeader
        title="Tasks"
        description={team ? "Everything assigned across the chapter." : "What you need to do, and what you have already done."}
        actions={actor.isLead ? <NewTaskButton members={members} departments={departments} /> : undefined}
      />
      {actor.isLead && (
        <div className="mb-4 flex gap-1">
          <Link href="/live/tasks" className={tab(!team)}>
            My tasks
          </Link>
          <Link href="/live/tasks?view=team" className={tab(team)}>
            Team tasks
          </Link>
        </div>
      )}
      {team ? (
        <Panel>
          <TeamTaskList tasks={teamTasks} members={members} departments={departments} />
        </Panel>
      ) : (
        <div className="space-y-6">
          <Panel title={`To do (${open.length})`}>
            {open.length === 0 ? (
              <EmptyState icon={<CheckCircle2 />} title="Nothing to do right now" description="Tasks assigned to you will appear here." />
            ) : (
              <ul className="divide-y divide-zinc-200">
                {open.map((task) => (
                  <TaskRow key={task.id} task={task} />
                ))}
              </ul>
            )}
          </Panel>
          <Panel title={`Done (${done.length})`} description="Your completed work.">
            {done.length === 0 ? (
              <p className="px-4 py-8 text-center text-[13px] text-zinc-500">Nothing completed yet.</p>
            ) : (
              <ul className="divide-y divide-zinc-200">
                {done.map((task) => (
                  <TaskRow key={task.id} task={task} />
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
    </>
  );
}
