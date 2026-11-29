"use client";

import { CalendarClock, Check, Pencil, Plus, Trash2, Video } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { archiveTaskAction, createTaskAction, setMyTaskStatusAction, setTaskAssigneesAction, updateTaskAction } from "@/actions/portal-tasks";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Badge } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { formatDateShort, formatPlainDate, todayInAppTimeZone } from "@/lib/format";
import { TASK_PRIORITIES, TASK_PRIORITY_LABELS, TASK_STATUS_LABELS, TASK_STATUSES, type TaskPriority, type TaskStatus } from "@/lib/portal";
import type { DepartmentOption, MemberOption, MyTask, TeamTask } from "@/lib/server/portal-data";
import { useRun } from "./use-run";

const priorityTone = { low: "neutral", normal: "info", high: "danger" } as const;

function DueLabel({ date, done }: { date: string | null; done: boolean }) {
  if (!date) return null;
  const overdue = !done && date < todayInAppTimeZone();
  return (
    <span className={cn("inline-flex items-center gap-1 text-[12px]", overdue ? "font-medium text-red-700" : "text-zinc-500")}>
      <CalendarClock className="size-3.5" />
      {overdue ? "Overdue · " : "Due "}
      {formatPlainDate(date, "short")}
    </span>
  );
}

/** One of my tasks, with buttons to move it through To do, In progress, and Done. */
export function TaskRow({ task, compact = false }: { task: MyTask; compact?: boolean }) {
  const { run, pending } = useRun();
  const done = task.status === "done";
  const set = (status: TaskStatus) => run(() => setMyTaskStatusAction({ taskId: task.id, status }));
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <button
        type="button"
        disabled={pending}
        onClick={() => set(done ? "todo" : "done")}
        aria-label={done ? "Mark as not done" : "Mark as done"}
        className={cn(
          "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors",
          done ? "border-emerald-600 bg-emerald-600 text-white" : "border-zinc-300 hover:border-brand-500",
        )}
      >
        {done && <Check className="size-3.5" />}
      </button>
      <div className="min-w-0 flex-1">
        <p className={cn("text-[14px] font-medium", done ? "text-zinc-400 line-through" : "text-zinc-900")}>{task.title}</p>
        {!compact && task.description && <p className="mt-0.5 text-[13px] whitespace-pre-wrap text-zinc-600">{task.description}</p>}
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
          {task.priority !== "normal" && <Badge tone={priorityTone[task.priority]}>{TASK_PRIORITY_LABELS[task.priority]}</Badge>}
          <DueLabel date={task.dueDate} done={done} />
          {task.meetingId && (
            <Link href={`/live/meetings/${task.meetingId}`} className="inline-flex items-center gap-1 text-[12px] text-brand-700 hover:underline">
              <Video className="size-3.5" /> {task.meetingTitle ?? "Meeting"}
            </Link>
          )}
          <span className="text-[12px] text-zinc-400">from {task.createdByName}</span>
          {done && task.completedAt && <span className="text-[12px] text-emerald-700">Done {formatDateShort(task.completedAt)}</span>}
        </div>
      </div>
      {!compact && (
        <div className="flex shrink-0 gap-1" role="group" aria-label="Progress">
          {TASK_STATUSES.map((status) => (
            <Button key={status} size="xs" variant={task.status === status ? "primary" : "secondary"} disabled={pending} onClick={() => set(status)}>
              {TASK_STATUS_LABELS[status]}
            </Button>
          ))}
        </div>
      )}
    </li>
  );
}

/* ------------------------------ Lead: create / edit ------------------------------ */

export function TaskDialog({
  task,
  members,
  departments,
  open,
  onClose,
}: {
  task?: TeamTask;
  members: MemberOption[];
  departments: DepartmentOption[];
  open: boolean;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(task?.title ?? "");
  const [description, setDescription] = useState(task?.description ?? "");
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? "normal");
  const [dueDate, setDueDate] = useState(task?.dueDate ?? "");
  const [chosen, setChosen] = useState<Set<string>>(new Set(task?.assignees.map((a) => a.memberId) ?? []));
  const [departmentId, setDepartmentId] = useState("");
  const [everyone, setEveryone] = useState(false);
  const [filter, setFilter] = useState("");
  const { run, pending } = useRun();
  const shown = useMemo(() => members.filter((m) => m.fullName.toLowerCase().includes(filter.toLowerCase())), [members, filter]);

  async function submit() {
    const assignment = { assigneeIds: [...chosen], departmentId: departmentId || null, everyone };
    const ok = task
      ? await run(async () => {
          const updated = await updateTaskAction({ taskId: task.id, title, description, priority, dueDate: dueDate || null });
          if (!updated.ok) return updated;
          return setTaskAssigneesAction({ taskId: task.id, ...assignment });
        }, { success: "Task updated" })
      : await run(() => createTaskAction({ title, description, priority, dueDate: dueDate || null, ...assignment }), {
          success: "Task assigned",
        });
    if (ok) onClose();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={task ? "Edit task" : "Assign a task"}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={pending || !title.trim()} onClick={submit}>
            {task ? "Save changes" : "Assign task"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Task" htmlFor="task-title">
          <Input id="task-title" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
        </Field>
        <Field label="Details" htmlFor="task-desc" optional>
          <Textarea id="task-desc" rows={3} maxLength={4000} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Priority" htmlFor="task-priority">
            <Select id="task-priority" value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)}>
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {TASK_PRIORITY_LABELS[p]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Due date" htmlFor="task-due" optional>
            <Input id="task-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </Field>
        </div>
        <fieldset className="space-y-2">
          <legend className="text-[12.5px] font-medium text-zinc-700">Assign to ({chosen.size} chosen)</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select aria-label="Add a whole department" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
              <option value="">No whole department</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  Everyone in {d.name}
                </option>
              ))}
            </Select>
            <label className="flex items-center gap-2 text-[13px] text-zinc-700">
              <input type="checkbox" checked={everyone} onChange={(e) => setEveryone(e.target.checked)} /> The whole chapter
            </label>
          </div>
          <Input placeholder="Search members" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Search members" />
          <ul className="max-h-48 divide-y divide-zinc-100 overflow-y-auto rounded-md border border-zinc-200">
            {shown.map((m) => (
              <li key={m.id}>
                <label className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-[13px] hover:bg-zinc-50">
                  <input
                    type="checkbox"
                    checked={chosen.has(m.id)}
                    onChange={(e) => {
                      const next = new Set(chosen);
                      if (e.target.checked) next.add(m.id);
                      else next.delete(m.id);
                      setChosen(next);
                    }}
                  />
                  {m.fullName} <span className="text-zinc-400">· {m.departmentName}</span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      </div>
    </Dialog>
  );
}

export function NewTaskButton({ members, departments }: { members: MemberOption[]; departments: DepartmentOption[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="primary" size="sm" onClick={() => setOpen(true)}>
        <Plus /> Assign a task
      </Button>
      {open && <TaskDialog open members={members} departments={departments} onClose={() => setOpen(false)} />}
    </>
  );
}

const statusTone = { todo: "neutral", in_progress: "info", done: "success" } as const;

export function TeamTaskList({ tasks, members, departments }: { tasks: TeamTask[]; members: MemberOption[]; departments: DepartmentOption[] }) {
  const [editing, setEditing] = useState<TeamTask | null>(null);
  const [filter, setFilter] = useState<"open" | "all">("open");
  const { run, pending } = useRun();
  const visible = tasks.filter((t) => filter === "all" || t.assignees.some((a) => a.status !== "done"));
  return (
    <div>
      <div className="flex gap-1 border-b border-zinc-200 px-4 py-2">
        {(["open", "all"] as const).map((f) => (
          <Button key={f} size="xs" variant={filter === f ? "primary" : "ghost"} onClick={() => setFilter(f)}>
            {f === "open" ? "Needs work" : "Everything"}
          </Button>
        ))}
      </div>
      {visible.length === 0 ? (
        <p className="px-4 py-10 text-center text-[13px] text-zinc-500">No tasks here.</p>
      ) : (
        <ul className="divide-y divide-zinc-200">
          {visible.map((task) => {
            const done = task.assignees.filter((a) => a.status === "done").length;
            return (
              <li key={task.id} className="px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-[14px] font-medium text-zinc-900">
                      {task.title}
                      {task.priority !== "normal" && <Badge tone={priorityTone[task.priority]}>{TASK_PRIORITY_LABELS[task.priority]}</Badge>}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[12px] text-zinc-500">
                      <span>
                        {done}/{task.assignees.length} done
                      </span>
                      <DueLabel date={task.dueDate} done={task.assignees.length > 0 && done === task.assignees.length} />
                      <span>by {task.createdByName}</span>
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button size="xs" variant="ghost" title="Edit" onClick={() => setEditing(task)}>
                      <Pencil />
                    </Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      title="Remove"
                      disabled={pending}
                      onClick={() => {
                        if (window.confirm(`Remove "${task.title}" for everyone it is assigned to?`)) void run(() => archiveTaskAction({ taskId: task.id }), { success: "Task removed" });
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {task.assignees.map((a) => (
                    <Badge key={a.memberId} tone={statusTone[a.status]}>
                      {a.name} · {TASK_STATUS_LABELS[a.status]}
                    </Badge>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {editing && <TaskDialog key={editing.id} open task={editing} members={members} departments={departments} onClose={() => setEditing(null)} />}
    </div>
  );
}
