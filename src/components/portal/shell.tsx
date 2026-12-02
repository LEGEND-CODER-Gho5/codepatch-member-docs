"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { navPillStyles } from "@/components/floating-bar";

const LINKS: { href: string; label: string; exact?: boolean; badge?: "messages" }[] = [
  { href: "/live", label: "Home", exact: true },
  { href: "/live/tasks", label: "Tasks" },
  { href: "/live/meetings", label: "Meetings" },
  { href: "/live/calendar", label: "Calendar" },
  { href: "/live/messages", label: "Messages", badge: "messages" },
  { href: "/live/resources", label: "Resources" },
  { href: "/live/recognition", label: "Recognition" },
  { href: "/live/members", label: "Members" },
  { href: "/live/hiring", label: "Hiring" },
  { href: "/live/announcements", label: "News" },
];

export function PortalNav({ unreadMessages = 0 }: { unreadMessages?: number }) {
  const pathname = usePathname();
  return (
    <>
      {LINKS.map((link) => {
        const active = link.exact ? pathname === link.href : pathname === link.href || pathname.startsWith(`${link.href}/`);
        return (
          <Link key={link.href} href={link.href} aria-current={active ? "page" : undefined} className={navPillStyles(active)}>
            {link.label}
            {link.badge === "messages" && unreadMessages > 0 && (
              <span className="ml-1.5 rounded-full bg-sprout-lime px-1.5 text-[10.5px] font-semibold text-sprout-ink">{unreadMessages}</span>
            )}
          </Link>
        );
      })}
    </>
  );
}
