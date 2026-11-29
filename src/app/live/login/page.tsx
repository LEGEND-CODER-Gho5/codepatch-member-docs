import { Lock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { memberLoginAction } from "@/actions/auth";
import { PortalLoginForm } from "@/components/portal/portal-login-form";
import { AuthShell } from "@/components/auth-shell";
import { getViewer } from "@/lib/server/auth";
import { listMemberOptions } from "@/lib/server/portal-data";
import { getOrgInfo } from "@/lib/server/settings";

export const metadata: Metadata = { title: "Member portal sign-in" };
export const dynamic = "force-dynamic";

export default async function PortalLoginPage() {
  const viewer = await getViewer();
  if (!viewer.siteAccess) redirect("/login?next=/live");
  if (viewer.rulesPending) redirect("/welcome?next=/live");
  if (viewer.member || viewer.admin) redirect("/live");
  const [org, members] = await Promise.all([getOrgInfo(), listMemberOptions()]);
  return (
    <AuthShell org={org} step={2}>
      <h1 className="season-display font-serif text-[26px] leading-tight font-medium tracking-[-0.01em] text-zinc-950">Member portal</h1>
      <p className="mt-1.5 flex items-start gap-2 text-[13.5px] leading-relaxed text-zinc-600">
        <Lock className="mt-0.5 size-4 shrink-0 text-zinc-400" />
        Tasks, meetings, who is in the club, and hiring. Members only: sign in with your own personal password.
      </p>
      <div className="mt-7">
        <PortalLoginForm
          action={memberLoginAction}
          members={members.map((member) => ({ id: member.id, name: member.fullName, department: member.departmentName }))}
        />
        <p className="mt-4 text-[12.5px] text-zinc-500">
          Forgot your password? Ask the chapter administrator to reset it. Administrators can{" "}
          <Link href="/admin/login" className="underline">
            sign in here
          </Link>
          .
        </p>
      </div>
    </AuthShell>
  );
}
