"use client";

import { Award, Heart } from "lucide-react";
import { useState } from "react";
import { giveKudosAction } from "@/actions/portal-extras";
import { Button } from "@/components/ui/button";
import { Select, Textarea } from "@/components/ui/field";
import type { MemberOption } from "@/lib/server/portal-data";
import { useRun } from "./use-run";

export function KudosForm({ members, meId }: { members: MemberOption[]; meId: string }) {
  const { run, pending } = useRun();
  const [toId, setToId] = useState("");
  const [message, setMessage] = useState("");
  return (
    <form
      className="space-y-3 p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await run(() => giveKudosAction({ toId, message }), { success: "Kudos sent" })) {
          setToId("");
          setMessage("");
        }
      }}
    >
      <Select aria-label="Who deserves kudos?" value={toId} onChange={(e) => setToId(e.target.value)}>
        <option value="">Who deserves kudos?</option>
        {members
          .filter((m) => m.id !== meId)
          .map((m) => (
            <option key={m.id} value={m.id}>
              {m.fullName}
            </option>
          ))}
      </Select>
      <Textarea aria-label="What did they do?" rows={3} maxLength={300} placeholder="What did they do that helped the club?" value={message} onChange={(e) => setMessage(e.target.value)} />
      <Button type="submit" variant="primary" disabled={pending || !toId || !message.trim()}>
        <Heart /> Send kudos
      </Button>
    </form>
  );
}

export function MilestoneBadge({ hours, reached }: { hours: number; reached: boolean }) {
  return (
    <span className={reached ? "inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[12px] font-semibold text-amber-900 ring-1 ring-amber-300" : "inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-1 text-[12px] font-medium text-zinc-400 ring-1 ring-zinc-200"}>
      <Award className="size-3.5" /> {hours}h
    </span>
  );
}
