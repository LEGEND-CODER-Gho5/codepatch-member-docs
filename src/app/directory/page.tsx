import type { Metadata } from "next";
import { DirectoryBoard } from "@/components/directory-board";
import { LiveRefresh } from "@/components/realtime";
import { SeasonBanner } from "@/components/season/season-banner";
import { SeasonFlourish } from "@/components/season/season-icons";
import { SiteHeader } from "@/components/site-header";
import { requireSiteAccess } from "@/lib/server/auth";
import { formatHours } from "@/lib/format";
import { getChapterHoursTotal, getDirectory } from "@/lib/server/queries";
import { getOrgInfo } from "@/lib/server/settings";

export const metadata: Metadata = { title: "Member Directory" };

export default async function DirectoryPage() {
  const viewer = await requireSiteAccess();
  const [org, directory, chapterHours] = await Promise.all([getOrgInfo(), getDirectory(), getChapterHoursTotal()]);

  return (
    <div className="min-h-dvh">
      <SiteHeader org={org} viewer={viewer} current="directory" live />
      <LiveRefresh scopes={["directory"]} />
      <div>
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-end justify-between gap-6 px-4 pt-10 pb-4 sm:px-6">
          <div>
            <p className="eyebrow">{org.chapterName} · Our chapter</p>
            <h1 data-large-title="Member Directory" className="display-title mt-4 text-[38px] leading-[1.04] text-zinc-950 sm:text-[48px]">
              Member Directory
              <SeasonFlourish />
            </h1>
            <p className="mt-3 max-w-xl text-[15.5px] leading-relaxed text-zinc-600">
              Select your name to open your documentation. You will be asked for your personal password.
            </p>
          </div>
          <dl className="grid grid-cols-3 gap-2.5">
            {[
              { label: "Hours volunteered", value: formatHours(chapterHours) },
              { label: "Active members", value: directory.totalActive },
              { label: "Departments", value: directory.departments.length },
            ].map((stat) => (
              <div key={stat.label} className="spot rise rounded-2xl border border-zinc-200 bg-surface/90 px-5 py-3 shadow-panel">
                <dt className="font-mono text-[10px] font-medium tracking-[0.1em] text-zinc-500 uppercase">{stat.label}</dt>
                <dd className="display-title tabular mt-1 text-[30px] leading-tight text-zinc-950">{stat.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
        <SeasonBanner
          message={
            chapterHours > 0
              ? `Thank you to every member. Together, the chapter has given ${formatHours(chapterHours)} hours of service.`
              : "Thank you to every member for being part of the chapter."
          }
        />
        <DirectoryBoard departments={directory.departments} currentMemberId={viewer.member?.id ?? null} />
      </main>
    </div>
  );
}
