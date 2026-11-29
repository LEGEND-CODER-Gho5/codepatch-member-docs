"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

const LINKS = [
  { href: "/live", label: "Home", exact: true },
  { href: "/live/tasks", label: "Tasks" },
  { href: "/live/meetings", label: "Meetings" },
  { href: "/live/members", label: "Members" },
  { href: "/live/hiring", label: "Hiring" },
  { href: "/live/announcements", label: "News" },
];

export function PortalNav() {
  const pathname = usePathname();
  return (
    <>
      {LINKS.map((link) => {
        const active = link.exact ? pathname === link.href : pathname === link.href || pathname.startsWith(`${link.href}/`);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-md px-2.5 py-1.5 text-[13px] font-medium whitespace-nowrap transition-colors",
              active ? "bg-white/10 text-white" : "text-zinc-400 hover:bg-white/5 hover:text-white",
            )}
          >
            {link.label}
          </Link>
        );
      })}
    </>
  );
}
