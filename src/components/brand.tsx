import { SeasonSticker } from "@/components/season/season-icons";
import { cn } from "@/lib/cn";

/**
 * The Sprout2STEM mark: a sprout on a lime-to-green tile, as on
 * sprout2stem.onrender.com. It tips a little when you point at the wordmark,
 * and during a holiday it wears a small leaf or snowflake (SeasonSticker).
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative inline-flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-[linear-gradient(145deg,#c8f542,#2fd870)] shadow-[0_0_0_1.5px_rgba(255,255,255,0.25),0_6px_20px_rgba(47,216,112,0.45)] transition-transform duration-300 group-hover/brand:-rotate-6 group-hover/brand:scale-105 motion-reduce:transition-none",
        className,
      )}
    >
      <svg viewBox="0 0 24 24" fill="none" className="size-5">
        <path d="M12 21V12" stroke="#052e16" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M12 13.5C12 8.8 8.6 6.2 3.8 6.2c0 4.6 3 7.5 8.2 7.3z" fill="#052e16" />
        <path d="M12 11.5c0-4.2 2.9-6.9 8.2-6.9 0 4.6-3.2 7.2-8.2 6.9z" fill="#052e16" />
      </svg>
      <SeasonSticker />
    </span>
  );
}

export function Wordmark({
  organizationName,
  subtitle,
  tone = "dark",
  className,
}: {
  organizationName: string;
  subtitle?: string;
  tone?: "dark" | "light";
  className?: string;
}) {
  return (
    <span className={cn("group/brand flex min-w-0 items-center gap-2.5", className)}>
      <BrandMark />
      <span className="min-w-0 leading-tight">
        <span
          className={cn(
            "block truncate font-serif text-[16px] font-bold tracking-[-0.02em] [font-variation-settings:'SOFT'_100,'WONK'_1]",
            tone === "light" ? "text-white" : "text-zinc-950",
          )}
        >
          {organizationName}
        </span>
        {subtitle && (
          <span
            className={cn(
              "mt-px block truncate font-mono text-[9.5px] font-medium tracking-[0.1em] uppercase",
              tone === "light" ? "text-zinc-400" : "text-zinc-500",
            )}
          >
            {subtitle}
          </span>
        )}
      </span>
    </span>
  );
}
