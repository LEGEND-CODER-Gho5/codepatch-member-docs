import type { CSSProperties, ReactNode } from "react";
import { Wordmark } from "@/components/brand";
import { HeaderTools } from "@/components/preferences/header-tools";
import { SeasonGarland } from "@/components/season/season-garland";
import { currentSeason } from "@/lib/season";
import { cn } from "@/lib/cn";
import type { OrgInfo } from "@/lib/types";

const STEPS = [
  { number: "01", title: "Chapter access", body: "One shared password opens the member directory." },
  {
    number: "02",
    title: "Member documentation",
    body: "Each member signs in with a personal password and reaches only their own records.",
  },
  {
    number: "03",
    title: "Administration",
    body: "A separate administrator password manages members, documentation, and history.",
  },
];

/*
 * The sign-in headline, styled like the Sprout2STEM home page ("Grow your path
 * in STEM"): soft Fraunces letters that settle one after another, the third
 * word in green italics, and the last in lime with an underline that grows in.
 */
const HEADLINE = ["Track", "your", "path", "in", "STEM"];
const HEADLINE_TEXT = HEADLINE.join(" ");
/** Where each word's letters start in the stagger (pure, computed once). */
const WORD_START = HEADLINE.map((_, index) => HEADLINE.slice(0, index).join("").length);
const WORD_INK = [
  "bg-[linear-gradient(180deg,#ffffff_25%,#c9f7d9_100%)]",
  "bg-[linear-gradient(180deg,#ffffff_25%,#c9f7d9_100%)]",
  "bg-[linear-gradient(180deg,#c9f7d9,#2fd870_90%)] italic",
  "bg-[linear-gradient(180deg,#ffffff_25%,#c9f7d9_100%)]",
  "bg-[linear-gradient(180deg,#f1ffb8_0%,#c8f542_50%,#6fcf1f_100%)]",
];

function Headline() {
  return (
    <h2
      aria-label={HEADLINE_TEXT}
      className="font-serif text-[46px] leading-[0.98] font-extrabold tracking-[-0.035em] text-white [font-variation-settings:'SOFT'_100,'WONK'_1,'opsz'_144] xl:text-[58px]"
    >
      {HEADLINE.map((word, wordIndex) => (
        <span key={word} aria-hidden className="relative mr-[0.22em] inline-block whitespace-nowrap last:mr-0">
          {[...word].map((letter, letterIndex) => (
            <span
              key={letterIndex}
              className={cn("hero-char -mx-[0.08em] inline-block bg-clip-text px-[0.08em] py-[0.1em] text-transparent", WORD_INK[wordIndex])}
              style={{ "--c": WORD_START[wordIndex] + letterIndex } as CSSProperties}
            >
              {letter}
            </span>
          ))}
          {wordIndex === HEADLINE.length - 1 && (
            <span className="hero-underline absolute inset-x-[2%] -bottom-[0.02em] h-[0.09em] origin-left rounded-full bg-[linear-gradient(90deg,#2fd870,#c8f542)] opacity-90" />
          )}
        </span>
      ))}
    </h2>
  );
}

export function AuthShell({ org, step, children }: { org: OrgInfo; step: 1 | 2 | 3; children: ReactNode }) {
  const season = currentSeason();
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(440px,46%)_1fr]">
      <aside className="theme-fixed relative hidden flex-col justify-between gap-10 overflow-hidden border-r border-white/[0.07] bg-charcoal-950/85 bg-[radial-gradient(60%_50%_at_30%_30%,rgba(47,216,112,0.20),transparent_70%),radial-gradient(30%_25%_at_80%_75%,rgba(200,245,66,0.10),transparent_70%)] px-12 py-10 lg:flex">
        <Wordmark organizationName={org.organizationName} subtitle={org.chapterName} tone="light" />
        <div className="max-w-[460px]">
          <p className="eyebrow hero-rise">
            {org.chapterName} · Member portal
          </p>
          <div className="mt-6">
            <Headline />
          </div>
          <p className="hero-rise mt-6 max-w-[40ch] text-[16px] leading-relaxed text-zinc-300" style={{ "--d": "550ms" } as CSSProperties}>
            Contributions and volunteer hours for <strong className="font-semibold text-white">{org.organizationName}</strong>, {org.chapterName}.
          </p>
          <ol className="mt-8 grid gap-2.5">
            {STEPS.map((item, index) => {
              const active = index + 1 === step;
              return (
                <li
                  key={item.number}
                  className={cn(
                    "hero-rise rounded-2xl border px-4 py-3 transition-colors",
                    active ? "border-sprout-lime/40 bg-sprout-green/[0.12]" : "border-white/[0.08] bg-white/[0.03]",
                  )}
                  style={{ "--d": `${700 + index * 90}ms` } as CSSProperties}
                >
                  <p className={cn("font-mono text-[10px] font-medium tracking-[0.12em] uppercase", active ? "text-sprout-lime" : "text-zinc-500")}>
                    Step {item.number}
                  </p>
                  <p className={cn("mt-1 font-serif text-[15px] font-semibold", active ? "text-white" : "text-zinc-300")}>{item.title}</p>
                  <p className={cn("mt-0.5 text-[12.5px] leading-relaxed", active ? "text-zinc-300" : "text-zinc-500")}>{item.body}</p>
                </li>
              );
            })}
          </ol>
        </div>
        {season && (
          <div data-season="" className={cn("-mx-4", season.id === "winter" ? "winter-on-dark" : "autumn-on-dark")}>
            <p className="mb-2 px-4 font-serif text-[17px] font-semibold text-zinc-300">{season.title}</p>
            <SeasonGarland id={season.id} className="h-auto w-full max-w-[420px]" />
          </div>
        )}
        <p className="font-mono text-[10.5px] tracking-[0.08em] text-zinc-500 uppercase">
          {org.organizationName} · Restricted to authorized members
        </p>
      </aside>
      <main className="relative flex flex-col">
        <div className="absolute top-3 right-3 z-10">
          <HeaderTools tone="light" />
        </div>
        <div className="theme-fixed border-b border-white/[0.07] bg-charcoal-950/90 px-5 py-3 lg:hidden">
          <Wordmark organizationName={org.organizationName} subtitle={org.chapterName} tone="light" />
        </div>
        <div className="flex flex-1 items-center justify-center px-5 py-12">
          <div className="spot rise w-full max-w-[420px] rounded-[22px] border border-zinc-200 bg-surface/90 p-7 shadow-raised sm:p-8">{children}</div>
        </div>
      </main>
    </div>
  );
}

export function SetupRequired() {
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-5 text-[13.5px] text-amber-900">
      <p className="font-semibold">Initial setup required</p>
      <p className="mt-2 leading-relaxed">
        The shared website password and administrator password have not been configured. Set{" "}
        <code className="font-mono text-[12.5px]">INITIAL_SITE_PASSWORD</code> and{" "}
        <code className="font-mono text-[12.5px]">INITIAL_ADMIN_PASSWORD</code> in <code className="font-mono text-[12.5px]">.env.local</code>{" "}
        (or run <code className="font-mono text-[12.5px]">npm run setup</code>), then restart the server.
      </p>
    </div>
  );
}
