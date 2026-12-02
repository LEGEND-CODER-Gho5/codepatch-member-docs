import { ArrowLeft, LogOut, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { acceptRulesAction, exitSiteAction } from "@/actions/auth";
import { AcceptRulesForm } from "@/components/accept-rules-form";
import { Wordmark } from "@/components/brand";
import { FloatingBar } from "@/components/floating-bar";
import { RulesText } from "@/components/rules-text";
import { buttonStyles, ButtonLink } from "@/components/ui/button";
import { SeasonFlourish } from "@/components/season/season-icons";
import { formatDateLong } from "@/lib/format";
import { getViewer } from "@/lib/server/auth";
import { getOrgInfo, getSettings } from "@/lib/server/settings";
import { effectiveRules, PORTAL_GUIDE } from "@/lib/site-rules";

export const metadata: Metadata = { title: "Welcome" };

function safePath(value: unknown): string | null {
  return typeof value === "string" && /^\/[A-Za-z0-9\-._~/?=&%]*$/.test(value) && !value.startsWith("//") && value.length < 200
    ? value
    : null;
}

export default async function WelcomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await getViewer();
  if (!viewer.siteAccess) redirect("/login");
  const params = await searchParams;
  const next = safePath(params.next);
  const [org, settings] = await Promise.all([getOrgInfo(), getSettings()]);
  if (!settings) redirect("/login");
  const mustAccept = viewer.rulesPending;

  return (
    <div className="min-h-dvh">
      <FloatingBar className="max-w-[784px]">
        <div className="flex h-14 items-center justify-between gap-4 pr-2 pl-3 sm:pl-4">
          <Wordmark organizationName={org.organizationName} subtitle="Member Documentation" tone="light" />
          <form action={exitSiteAction}>
            <button type="submit" className={buttonStyles({ variant: "dark", size: "sm" })}>
              <LogOut />
              Sign out
            </button>
          </form>
        </div>
      </FloatingBar>

      <main className="mx-auto max-w-[760px] px-4 pt-12 pb-16">
        <p className="eyebrow">
          {org.organizationName} · {org.chapterName}
        </p>
        <h1 data-large-title="Welcome" className="display-title mt-4 text-[36px] leading-[1.06] text-zinc-950 sm:text-[44px]">
          Welcome to the member portal
          <SeasonFlourish />
        </h1>
        <p className="mt-3 max-w-[62ch] text-[15px] leading-relaxed text-zinc-600">
          {mustAccept
            ? "Before you open the member directory, read how the portal works and the chapter's policies and procedures."
            : "How the portal works, and the chapter's policies and procedures."}
        </p>

        <section aria-labelledby="guide" className="mt-10">
          <h2 id="guide" className="font-serif text-[22px] font-semibold tracking-[-0.02em] text-zinc-950 [font-variation-settings:'SOFT'_100]">
            How to use the portal
          </h2>
          <ol className="mt-4 grid gap-2.5">
            {PORTAL_GUIDE.map((step, index) => (
              <li key={step.title} className="spot rise rounded-2xl border border-zinc-200 bg-surface/90 px-5 py-4 shadow-panel">
                <p className="font-mono text-[10px] font-medium tracking-[0.12em] text-brand-700 uppercase">
                  Step {String(index + 1).padStart(2, "0")}
                </p>
                <p className="mt-1 font-serif text-[16px] font-semibold text-zinc-950">{step.title}</p>
                <p className="mt-0.5 text-[14px] leading-relaxed text-zinc-600">{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="policies" className="mt-12">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="policies" className="font-serif text-[22px] font-semibold tracking-[-0.02em] text-zinc-950 [font-variation-settings:'SOFT'_100]">
              Policies and procedures
            </h2>
            {settings.site_rules_updated_at && (
              <p className="text-[12.5px] text-zinc-500">Updated {formatDateLong(settings.site_rules_updated_at)}</p>
            )}
          </div>
          <div className="spot rise mt-4 rounded-2xl border border-zinc-200 bg-surface/95 px-6 py-5 shadow-panel">
            <RulesText text={effectiveRules(settings.site_rules)} />
          </div>
        </section>

        <section aria-label="Agreement" className="mt-8 rounded-2xl border border-brand-200 bg-brand-50/90 px-6 py-5">
          {mustAccept ? (
            <AcceptRulesForm action={acceptRulesAction} version={settings.site_rules_version} next={next} />
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <p className="flex items-center gap-2 text-[14px] text-brand-900">
                <ShieldCheck className="size-5 text-brand-600" />
                You have accepted these policies for this visit.
              </p>
              <ButtonLink href={next ?? "/directory"} variant="primary">
                <ArrowLeft />
                Back to directory
              </ButtonLink>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
