"use client";

import { Megaphone, Pin, PinOff, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { deleteAnnouncementAction, postAnnouncementAction, setAnnouncementPinnedAction } from "@/actions/portal-announcements";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Badge } from "@/components/ui/primitives";
import { formatDateShort } from "@/lib/format";
import type { Announcement } from "@/lib/server/portal-data";
import { useRun } from "./use-run";

export function NewAnnouncementButton() {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [pinned, setPinned] = useState(false);
  const { run, pending } = useRun();
  async function submit() {
    const ok = await run(() => postAnnouncementAction({ title, body, pinned }), { success: "Announcement posted" });
    if (ok) {
      setOpen(false);
      setTitle("");
      setBody("");
      setPinned(false);
    }
  }
  return (
    <>
      <Button variant="primary" size="sm" onClick={() => setOpen(true)}>
        <Plus /> Post announcement
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Post an announcement"
        description="Every member sees it in the portal right away."
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" disabled={pending || !title.trim()} onClick={submit}>
              Post
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Title" htmlFor="ann-title">
            <Input id="ann-title" maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="Message" htmlFor="ann-body" optional>
            <Textarea id="ann-body" rows={5} maxLength={5000} value={body} onChange={(e) => setBody(e.target.value)} />
          </Field>
          <label className="flex items-center gap-2 text-[13px] text-zinc-700">
            <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} /> Pin to the top
          </label>
        </div>
      </Dialog>
    </>
  );
}

export function AnnouncementList({ items, isLead }: { items: Announcement[]; isLead: boolean }) {
  const { run, pending } = useRun();
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center px-6 py-10 text-center text-[13px] text-zinc-500">
        <Megaphone className="mb-2 size-5 text-zinc-400" />
        No announcements yet.
      </div>
    );
  }
  return (
    <ul className="divide-y divide-zinc-200">
      {items.map((item) => (
        <li key={item.id} className="px-4 py-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-[14px] font-semibold text-zinc-900">
                {item.title}
                {item.pinned && (
                  <Badge tone="brand">
                    <Pin className="size-3" /> Pinned
                  </Badge>
                )}
              </p>
              <p className="mt-0.5 text-[12px] text-zinc-500">
                {item.authorName} · {formatDateShort(item.createdAt)}
              </p>
            </div>
            {isLead && (
              <div className="flex shrink-0 gap-1">
                <Button
                  size="xs"
                  variant="ghost"
                  disabled={pending}
                  title={item.pinned ? "Unpin" : "Pin to top"}
                  onClick={() => run(() => setAnnouncementPinnedAction({ id: item.id, pinned: !item.pinned }))}
                >
                  {item.pinned ? <PinOff /> : <Pin />}
                </Button>
                <Button
                  size="xs"
                  variant="ghost"
                  disabled={pending}
                  title="Delete"
                  onClick={() => {
                    if (window.confirm("Delete this announcement?")) void run(() => deleteAnnouncementAction({ id: item.id }), { success: "Announcement deleted" });
                  }}
                >
                  <Trash2 />
                </Button>
              </div>
            )}
          </div>
          {item.body && <p className="mt-2 text-[13.5px] leading-relaxed whitespace-pre-wrap text-zinc-700">{item.body}</p>}
        </li>
      ))}
    </ul>
  );
}
