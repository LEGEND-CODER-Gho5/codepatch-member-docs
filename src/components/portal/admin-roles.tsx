"use client";

import { Badge } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { setPortalRoleAction } from "@/actions/portal-admin";
import type { PortalAdminMember } from "@/lib/server/portal-data";
import { useRun } from "./use-run";

export function RoleTable({ members }: { members: PortalAdminMember[] }) {
  const { run, pending } = useRun();
  return (
    <ul className="divide-y divide-zinc-200">
      {members.map((m) => (
        <li key={m.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[13.5px] font-medium text-zinc-900">
              {m.fullName} {m.role === "lead" && <Badge tone="brand">Lead</Badge>}
            </p>
            <p className="text-[12px] text-zinc-500">
              {m.positionName} · {m.departmentName} · <span className="font-mono">{m.code}</span>
            </p>
          </div>
          <Button
            size="xs"
            variant={m.role === "lead" ? "danger-outline" : "secondary"}
            disabled={pending}
            onClick={() => run(() => setPortalRoleAction({ memberId: m.id, role: m.role === "lead" ? "member" : "lead" }), { success: m.role === "lead" ? "Lead role removed" : "Made a lead" })}
          >
            {m.role === "lead" ? "Remove lead role" : "Make lead"}
          </Button>
        </li>
      ))}
    </ul>
  );
}
