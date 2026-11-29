"use client";

import { Plus, ShieldAlert, Trash2, UserPlus } from "lucide-react";
import { useState } from "react";
import {
  addReferralNoteAction,
  assignReferralAction,
  createOpeningAction,
  eraseCandidateDetailsAction,
  moveReferralStageAction,
  scheduleInterviewAction,
  setOpeningStatusAction,
  submitReferralAction,
  toggleChecklistAction,
  withdrawReferralAction,
} from "@/actions/portal-hiring";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Badge } from "@/components/ui/primitives";
import { formatDateTimeShort } from "@/lib/format";
import { allowedStages, ONBOARDING_CHECKLIST, STAGE_LABELS, type ReferralStage } from "@/lib/portal";
import type { DepartmentOption, Opening, ReferralDetail } from "@/lib/server/portal-data";
import { useRun } from "./use-run";

export const stageTone: Record<ReferralStage, "neutral" | "info" | "warning" | "brand" | "success" | "danger"> = {
  referred: "neutral",
  screening: "info",
  interview: "warning",
  offer: "brand",
  hired: "success",
  declined: "danger",
  withdrawn: "neutral",
};

export function ReferButton({ openings, departments, openingId }: { openings: Opening[]; departments: DepartmentOption[]; openingId?: string }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ candidateName: "", candidateEmail: "", relationship: "", reason: "", departmentId: "", openingId: openingId ?? "" });
  const { run, pending } = useRun();
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  async function submit() {
    const ok = await run(
      () => submitReferralAction({ ...form, departmentId: form.departmentId || null, openingId: form.openingId || null }),
      { success: "Referral sent to the leads" },
    );
    if (ok) {
      setOpen(false);
      setForm({ candidateName: "", candidateEmail: "", relationship: "", reason: "", departmentId: "", openingId: openingId ?? "" });
    }
  }
  return (
    <>
      <Button variant={openingId ? "secondary" : "primary"} size={openingId ? "xs" : "sm"} onClick={() => setOpen(true)}>
        <UserPlus /> {openingId ? "Refer for this" : "Refer someone"}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        size="lg"
        title="Refer someone to the chapter"
        description="Only the leads see their email and your notes. You can follow the status of your referral here."
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" disabled={pending || !form.candidateName.trim()} onClick={submit}>
              Send referral
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Their name" htmlFor="ref-name">
              <Input id="ref-name" maxLength={120} value={form.candidateName} onChange={set("candidateName")} autoFocus />
            </Field>
            <Field label="Their email" htmlFor="ref-email" optional hint="So a lead can reach out. Kept private.">
              <Input id="ref-email" type="email" maxLength={200} value={form.candidateEmail} onChange={set("candidateEmail")} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Interested in" htmlFor="ref-dept" optional>
              <Select id="ref-dept" value={form.departmentId} onChange={set("departmentId")}>
                <option value="">Not sure yet</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Open position" htmlFor="ref-opening" optional>
              <Select id="ref-opening" value={form.openingId} onChange={set("openingId")}>
                <option value="">General referral</option>
                {openings
                  .filter((o) => o.status === "open")
                  .map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.title}
                    </option>
                  ))}
              </Select>
            </Field>
          </div>
          <Field label="How do you know them?" htmlFor="ref-rel" optional>
            <Input id="ref-rel" maxLength={200} value={form.relationship} onChange={set("relationship")} />
          </Field>
          <Field label="Why would they be a good fit?" htmlFor="ref-why" optional>
            <Textarea id="ref-why" rows={4} maxLength={2000} value={form.reason} onChange={set("reason")} />
          </Field>
        </div>
      </Dialog>
    </>
  );
}

export function WithdrawButton({ referralId }: { referralId: string }) {
  const { run, pending } = useRun();
  return (
    <Button
      size="xs"
      variant="danger-outline"
      disabled={pending}
      onClick={() => {
        if (window.confirm("Withdraw this referral?")) void run(() => withdrawReferralAction({ referralId }), { success: "Referral withdrawn" });
      }}
    >
      Withdraw
    </Button>
  );
}

/* ---------------------------------- Openings ---------------------------------- */

export function NewOpeningButton({ departments }: { departments: DepartmentOption[] }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const { run, pending } = useRun();
  async function submit() {
    const ok = await run(() => createOpeningAction({ title, description, departmentId: departmentId || null }), { success: "Position opened" });
    if (ok) {
      setOpen(false);
      setTitle("");
      setDescription("");
    }
  }
  return (
    <>
      <Button size="xs" onClick={() => setOpen(true)}>
        <Plus /> New position
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Open a position"
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" disabled={pending || !title.trim()} onClick={submit}>
              Open position
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Title" htmlFor="op-title">
            <Input id="op-title" maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="Department" htmlFor="op-dept" optional>
            <Select id="op-dept" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
              <option value="">Any department</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="What the role involves" htmlFor="op-desc" optional>
            <Textarea id="op-desc" rows={4} maxLength={3000} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
        </div>
      </Dialog>
    </>
  );
}

export function OpeningToggle({ opening }: { opening: Opening }) {
  const { run, pending } = useRun();
  return (
    <Button size="xs" variant="ghost" disabled={pending} onClick={() => run(() => setOpeningStatusAction({ openingId: opening.id, open: opening.status !== "open" }))}>
      {opening.status === "open" ? "Close" : "Reopen"}
    </Button>
  );
}

/* --------------------------------- Workbench ---------------------------------- */

const EVENT_LABEL: Record<string, string> = {
  created: "Referred",
  stage: "Stage",
  note: "Note",
  assigned: "Assignment",
  interview: "Interview",
  checklist: "Onboarding",
  erased: "Privacy",
};

/** Everything a lead does with one referral. Each control calls a server action that re-checks permission. */
export function ReferralWorkbench({ referral, leads }: { referral: ReferralDetail; leads: { id: string; name: string }[] }) {
  const { run, pending } = useRun();
  const [note, setNote] = useState("");
  const [moveNote, setMoveNote] = useState("");
  const [interview, setInterview] = useState("");
  const next = allowedStages(referral.stage);
  const closed = ["hired", "declined", "withdrawn"].includes(referral.stage);

  return (
    <div className="space-y-6">
      <section className="space-y-3 px-4 py-4">
        <h3 className="text-[13px] font-semibold text-zinc-900">Decision</h3>
        {next.length === 0 ? (
          <p className="text-[13px] text-zinc-500">This referral is complete.</p>
        ) : (
          <>
            <Textarea rows={2} maxLength={2000} placeholder="Optional note to go with this decision" value={moveNote} onChange={(e) => setMoveNote(e.target.value)} />
            <div className="flex flex-wrap gap-2">
              {next.map((stage) => (
                <Button
                  key={stage}
                  size="sm"
                  variant={stage === "declined" || stage === "withdrawn" ? "danger-outline" : "primary"}
                  disabled={pending}
                  onClick={async () => {
                    const ok = await run(
                      () => moveReferralStageAction({ referralId: referral.id, toStage: stage, expectedVersion: referral.version, note: moveNote }),
                      { success: `Moved to ${STAGE_LABELS[stage]}` },
                    );
                    if (ok) setMoveNote("");
                  }}
                >
                  {stage === referral.stage ? "" : `→ ${STAGE_LABELS[stage]}`}
                </Button>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="grid gap-4 border-t border-zinc-200 px-4 py-4 sm:grid-cols-2">
        <Field label="Reviewing lead" htmlFor="assign">
          <Select
            id="assign"
            value={leads.find((l) => l.name === referral.assignedToName)?.id ?? ""}
            disabled={pending}
            onChange={(e) => run(() => assignReferralAction({ referralId: referral.id, leadId: e.target.value || null }))}
          >
            <option value="">Unassigned</option>
            {leads
              .filter((l) => l.id !== referral.referrerId)
              .map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Interview (Eastern time)" htmlFor="interview" hint={referral.interviewAt ? `Set: ${formatDateTimeShort(referral.interviewAt)}` : "Not scheduled"}>
          <div className="flex gap-2">
            <Input id="interview" type="datetime-local" value={interview} onChange={(e) => setInterview(e.target.value)} />
            <Button disabled={pending || !interview} onClick={() => run(() => scheduleInterviewAction({ referralId: referral.id, at: interview }), { success: "Interview scheduled" })}>
              Set
            </Button>
          </div>
        </Field>
      </section>

      {referral.stage === "hired" && (
        <section className="border-t border-zinc-200 px-4 py-4">
          <h3 className="text-[13px] font-semibold text-zinc-900">New hire onboarding</h3>
          <p className="mt-0.5 text-[12.5px] text-zinc-500">The administrator creates their member account from Admin → Member Management.</p>
          <ul className="mt-3 space-y-1.5">
            {ONBOARDING_CHECKLIST.map((item) => {
              const done = referral.checklist[item.key];
              return (
                <li key={item.key}>
                  <label className="flex items-center gap-2 text-[13.5px] text-zinc-800">
                    <input
                      type="checkbox"
                      checked={Boolean(done)}
                      disabled={pending}
                      onChange={(e) => run(() => toggleChecklistAction({ referralId: referral.id, key: item.key, done: e.target.checked }))}
                    />
                    {item.label}
                    {done && <span className="text-[12px] text-zinc-400">— {done.by}</span>}
                  </label>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="space-y-2 border-t border-zinc-200 px-4 py-4">
        <h3 className="text-[13px] font-semibold text-zinc-900">Internal notes</h3>
        <p className="text-[12.5px] text-zinc-500">Only leads and the administrator see notes. The referrer never does.</p>
        <Textarea rows={3} maxLength={3000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note" />
        <Button
          size="sm"
          disabled={pending || !note.trim()}
          onClick={async () => {
            if (await run(() => addReferralNoteAction({ referralId: referral.id, body: note }))) setNote("");
          }}
        >
          Add note
        </Button>
      </section>

      <section className="border-t border-zinc-200 px-4 py-4">
        <h3 className="text-[13px] font-semibold text-zinc-900">History</h3>
        <ol className="mt-2 space-y-2.5">
          {referral.events.map((event) => (
            <li key={event.id} className="text-[13px]">
              <p className="flex flex-wrap items-center gap-2">
                <Badge>{EVENT_LABEL[event.kind] ?? event.kind}</Badge>
                {event.toStage && event.kind === "stage" && (
                  <span className="text-zinc-700">
                    {event.fromStage ? `${STAGE_LABELS[event.fromStage]} → ` : ""}
                    {STAGE_LABELS[event.toStage]}
                  </span>
                )}
                <span className="text-[12px] text-zinc-400">
                  {event.actorName} · {formatDateTimeShort(event.createdAt)}
                </span>
              </p>
              {event.body && <p className="mt-0.5 whitespace-pre-wrap text-zinc-600">{event.body}</p>}
            </li>
          ))}
        </ol>
      </section>

      {closed && !referral.erased && (
        <section className="flex items-start justify-between gap-4 border-t border-zinc-200 px-4 py-4">
          <p className="flex items-start gap-2 text-[12.5px] text-zinc-600">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-zinc-400" />
            Done with this candidate? Erase their email, the referrer&apos;s reasons, and the notes. The decision stays on record.
          </p>
          <Button
            size="xs"
            variant="danger-outline"
            disabled={pending}
            onClick={() => {
              if (window.confirm("Erase this candidate's personal details? This can't be undone.")) void run(() => eraseCandidateDetailsAction({ referralId: referral.id }), { success: "Details erased" });
            }}
          >
            <Trash2 /> Erase details
          </Button>
        </section>
      )}
    </div>
  );
}
