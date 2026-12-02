import type { ReactNode } from "react";
import { SeasonRibbon } from "@/components/season/season-icons";
import { cn } from "@/lib/cn";

/** A link in a floating top bar: a pill, and the page you are on gets a green tint and a lime underline. */
export function navPillStyles(active: boolean | undefined): string {
  return cn(
    "relative shrink-0 rounded-full px-3 py-1.5 text-[13px] font-medium whitespace-nowrap transition-colors",
    active
      ? "bg-sprout-green/[0.18] text-white after:absolute after:inset-x-3 after:-bottom-[5px] after:h-[2px] after:rounded-full after:bg-sprout-lime"
      : "text-zinc-400 hover:bg-white/[0.07] hover:text-white",
  );
}

/**
 * The floating glass bar of the Sprout2STEM site's navigation, holding a top
 * bar's contents. It stays at the top of the window as the page scrolls.
 */
export function FloatingBar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <header className={cn("theme-fixed sticky top-0 z-30 mx-auto px-2 pt-2 sm:px-3 sm:pt-3 print:hidden", className)}>
      <div className="relative rounded-[26px] border border-white/10 bg-charcoal-950/80 shadow-[0_10px_40px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md md:rounded-full">
        {children}
        <SeasonRibbon className="inset-x-10 rounded-full" />
      </div>
    </header>
  );
}
