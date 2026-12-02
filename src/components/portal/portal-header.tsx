import { Bell, FileText, LayoutDashboard, LogOut } from "lucide-react";
import Link from "next/link";
import { exitSiteAction } from "@/actions/auth";
import { Wordmark } from "@/components/brand";
import { HeaderTools } from "@/components/preferences/header-tools";
import { LiveIndicator } from "@/components/realtime";
import { FloatingBar } from "@/components/floating-bar";
import { buttonStyles } from "@/components/ui/button";
import type { PortalActor } from "@/lib/portal";
import type { OrgInfo } from "@/lib/types";
import { PortalNav } from "./shell";

export function PortalHeader({ org, actor, unread }: { org: OrgInfo; actor: PortalActor; unread: { messages: number; notifications: number } }) {
  return (
    <FloatingBar className="max-w-[1464px]">
      <div className="flex h-14 items-center gap-3 pr-2 pl-3 sm:pl-4">
        <Link href="/live" className="min-w-0 shrink-0 rounded-full">
          <Wordmark organizationName={org.organizationName} subtitle="Member Portal" tone="light" />
        </Link>
        <nav
          aria-label="Portal"
          className="hidden min-w-0 items-center gap-0.5 overflow-x-auto py-1 [mask-image:linear-gradient(90deg,#000_calc(100%-28px),transparent)] [scrollbar-width:none] md:flex [&::-webkit-scrollbar]:hidden"
        >
          <PortalNav unreadMessages={unread.messages} />
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <LiveIndicator tone="dark" className="mr-1 hidden xl:inline-flex" />
          <HeaderTools tone="dark" />
          {actor.memberId && (
            <Link href="/live/notifications" className={buttonStyles({ variant: "dark", size: "sm", className: "relative" })} title="Notifications" aria-label={`Notifications${unread.notifications ? `, ${unread.notifications} unread` : ""}`}>
              <Bell />
              {unread.notifications > 0 && <span className="absolute -top-1 -right-1 min-w-4 rounded-full bg-sprout-lime px-1 text-center text-[10px] leading-4 font-semibold text-sprout-ink">{unread.notifications > 99 ? "99+" : unread.notifications}</span>}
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
      <nav aria-label="Portal" className="flex gap-1 overflow-x-auto border-t border-white/[0.07] px-2.5 pt-1.5 pb-2 [scrollbar-width:none] md:hidden [&::-webkit-scrollbar]:hidden">
        <PortalNav unreadMessages={unread.messages} />
      </nav>
    </FloatingBar>
  );
}
