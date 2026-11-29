"use client";

import { ExternalLink, FileText, Link2, Pin, PinOff, Plus, Search, Trash2, Video, Wrench } from "lucide-react";
import { useState } from "react";
import { addResourceAction, deleteResourceAction, setResourcePinnedAction } from "@/actions/portal-extras";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { formatDateShort } from "@/lib/format";
import type { DepartmentOption } from "@/lib/server/portal-data";
import type { ResourceItem } from "@/lib/server/portal-extras";
import { useRun } from "./use-run";

const CATEGORY_LABELS: Record<string, string> = { document: "Document", link: "Link", video: "Video", tool: "Tool", other: "Other" };
const ICONS: Record<string, typeof Link2> = { document: FileText, link: Link2, video: Video, tool: Wrench, other: Link2 };

export function AddResourceButton({ departments }: { departments: DepartmentOption[] }) {
  const { run, pending } = useRun();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ title: "", url: "", description: "", category: "link", departmentId: "", pinned: false });
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));
  async function submit() {
    const ok = await run(() => addResourceAction({ ...form, departmentId: form.departmentId || null }), { success: "Resource shared" });
    if (ok) {
      setOpen(false);
      setForm({ title: "", url: "", description: "", category: "link", departmentId: "", pinned: false });
    }
  }
  return (
    <>
      <Button variant="primary" size="sm" onClick={() => setOpen(true)}>
        <Plus /> Share a resource
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Share a resource"
        description="Add a link, document, or tool for members."
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" disabled={pending || !form.title.trim() || !form.url.trim()} onClick={submit}>
              Share
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Title" htmlFor="res-title">
            <Input id="res-title" maxLength={160} value={form.title} onChange={(e) => set("title", e.target.value)} />
          </Field>
          <Field label="Web address" htmlFor="res-url">
            <Input id="res-url" type="url" placeholder="https://" maxLength={500} value={form.url} onChange={(e) => set("url", e.target.value)} />
          </Field>
          <Field label="What is it for?" htmlFor="res-desc" optional>
            <Textarea id="res-desc" rows={3} maxLength={1000} value={form.description} onChange={(e) => set("description", e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type" htmlFor="res-cat">
              <Select id="res-cat" value={form.category} onChange={(e) => set("category", e.target.value)}>
                {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Visible to" htmlFor="res-dept">
              <Select id="res-dept" value={form.departmentId} onChange={(e) => set("departmentId", e.target.value)}>
                <option value="">Everyone</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} only
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <label className="flex items-center gap-2 text-[13px] text-zinc-700">
            <input type="checkbox" checked={form.pinned} onChange={(e) => set("pinned", e.target.checked)} /> Pin to the top
          </label>
        </div>
      </Dialog>
    </>
  );
}

export function ResourceList({ items, isLead }: { items: ResourceItem[]; isLead: boolean }) {
  const { run, pending } = useRun();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const q = query.trim().toLowerCase();
  const shown = items.filter((r) => (category === "all" || r.category === category) && (!q || `${r.title} ${r.description}`.toLowerCase().includes(q)));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-zinc-400" />
          <Input aria-label="Search resources" className="pl-8" placeholder="Search resources" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        {["all", ...Object.keys(CATEGORY_LABELS)].map((c) => (
          <Button key={c} size="sm" variant={category === c ? "primary" : "secondary"} onClick={() => setCategory(c)}>
            {c === "all" ? "All" : CATEGORY_LABELS[c]}
          </Button>
        ))}
      </div>
      {shown.length === 0 ? (
        <EmptyState icon={<Link2 />} title={items.length === 0 ? "No resources yet" : "Nothing matches"} description={items.length === 0 ? "Leads can share links, documents, and tools here." : "Try a different search or type."} />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {shown.map((r) => {
            const Icon = ICONS[r.category] ?? Link2;
            return (
              <li key={r.id} className="flex flex-col rounded-lg border border-zinc-200 bg-surface p-4 shadow-panel">
                <div className="flex items-start gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-zinc-100 text-zinc-600">
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-[14px] font-semibold text-zinc-900">
                      {r.title}
                      {r.pinned && (
                        <Badge tone="brand">
                          <Pin className="size-3" /> Pinned
                        </Badge>
                      )}
                      {r.departmentName && <Badge>{r.departmentName}</Badge>}
                    </p>
                    {r.description && <p className="mt-1 text-[13px] leading-snug text-zinc-600">{r.description}</p>}
                    <p className="mt-1.5 text-[11.5px] text-zinc-400">
                      {CATEGORY_LABELS[r.category]} · {r.createdByName} · {formatDateShort(r.createdAt)}
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <a
                    href={r.url}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className={cn("inline-flex items-center gap-1.5 text-[13px] font-medium text-brand-700 hover:underline")}
                  >
                    Open <ExternalLink className="size-3.5" />
                  </a>
                  {isLead && (
                    <span className="flex gap-1">
                      <Button size="xs" variant="ghost" disabled={pending} title={r.pinned ? "Unpin" : "Pin"} onClick={() => run(() => setResourcePinnedAction({ id: r.id, pinned: !r.pinned }))}>
                        {r.pinned ? <PinOff /> : <Pin />}
                      </Button>
                      <Button
                        size="xs"
                        variant="ghost"
                        disabled={pending}
                        title="Remove"
                        onClick={() => {
                          if (window.confirm("Remove this resource?")) void run(() => deleteResourceAction({ id: r.id }), { success: "Resource removed" });
                        }}
                      >
                        <Trash2 />
                      </Button>
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
