import { Bell, FileText, LayoutDashboard, LogOut } from "lucide-react";
import Link from "next/link";
import { exitSiteAction } from "@/actions/auth";
import { Wordmark } from "@/components/brand";
import { HeaderTools } from "@/components/preferences/header-tools";
import { LiveIndicator } from "@/components/realtime";
import { buttonStyles } from "@/components/ui/button";
import type { PortalActor } from "@/lib/portal";
import type { OrgInfo } from "@/lib/types";
import { PortalNav } from "./shell";

export function PortalHeader({ org, actor, unread }: { org: OrgInfo; actor: PortalActor; unread: { messages: number; notifications: number } }) {
  return (
    <header className="theme-fixed sticky top-0 z-30 border-b border-black/40 bg-charcoal-950 print:hidden">
      <div className="mx-auto flex h-14 max-w-[1280px] items-center gap-5 px-4 sm:px-6">
        <Link href="/live" className="min-w-0 rounded-md">
          <Wordmark organizationName={org.organizationName} subtitle="Member Portal" tone="light" />
        </Link>
        <nav aria-label="Portal" className="hidden items-center gap-1 md:flex">
          <PortalNav unreadMessages={unread.messages} />
        </nav>
        <div className="ml-auto flex items-center gap-2.5">
          <LiveIndicator tone="dark" className="mr-1 hidden sm:inline-flex" />
          <HeaderTools tone="dark" />
          {actor.memberId && (
            <Link href="/live/notifications" className={buttonStyles({ variant: "dark", size: "sm", className: "relative" })} title="Notifications" aria-label={`Notifications${unread.notifications ? `, ${unread.notifications} unread` : ""}`}>
              <Bell />
              {unread.notifications > 0 && <span className="absolute -top-1 -right-1 min-w-4 rounded-full bg-amber-500 px-1 text-center text-[10px] leading-4 font-semibold text-white">{unread.notifications > 99 ? "99+" : unread.notifications}</span>}
            </Link>
          )}
          {actor.memberId && (
            <Link href={`/members/${actor.memberId}`} className={buttonStyles({ variant: "dark", size: "sm" })} title="My documentation">
              <FileText />
              <span className="hidden lg:inline">My documentation</span>
            </Link>
          )}
          {actor.isAdmin && (
            <Link href="/admin/portal" className={buttonStyles({ variant: "dark", size: "sm" })} title="Portal administration">
              <LayoutDashboard />
              <span className="hidden lg:inline">Admin</span>
            </Link>
          )}
          <form action={exitSiteAction}>
            <button type="submit" className={buttonStyles({ variant: "dark", size: "sm" })} title="Sign out of the website">
              <LogOut />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </form>
        </div>
      </div>
      <nav aria-label="Portal" className="flex gap-1 overflow-x-auto border-t border-white/5 px-3 py-1.5 md:hidden">
        <PortalNav unreadMessages={unread.messages} />
      </nav>
    </header>
  );
}
