import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Next, Bricolage_Grotesque, DM_Mono, Fraunces, IBM_Plex_Sans, IBM_Plex_Serif } from "next/font/google";
import { cookies } from "next/headers";
import { BrandEffects } from "@/components/fx/brand-effects";
import { PreferencesProvider } from "@/components/preferences/preferences-provider";
import { Toaster } from "@/components/ui/toast";
import { parsePreferences, preferenceAttributes, PREFERENCES_COOKIE } from "@/lib/preferences";
import { currentSeason } from "@/lib/season";
import "./globals.css";

/*
 * The Sprout2STEM typefaces (as on sprout2stem.onrender.com): Bricolage
 * Grotesque for text, Fraunces (soft and a little wonky) for headlines and
 * figures, and DM Mono for labels and IDs.
 */
const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  axes: ["opsz"],
  variable: "--font-bricolage",
  display: "swap",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  axes: ["SOFT", "WONK", "opsz"],
  variable: "--font-fraunces",
  display: "swap",
});

const dmMono = DM_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-dm-mono",
  display: "swap",
});

/*
 * The record forms keep the typefaces of the chapter's official PDF (IBM Plex),
 * on screen and printed (.doc-sheet in globals.css). Downloaded only on the
 * pages that show a record.
 */
const plexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex-sans",
  display: "swap",
  preload: false,
});

const plexSerif = IBM_Plex_Serif({
  subsets: ["latin"],
  weight: ["400", "500"],
  style: ["normal", "italic"],
  variable: "--font-plex-serif",
  display: "swap",
  preload: false,
});

/** The easy-read font (Display & accessibility); downloaded only when someone turns it on. */
const atkinson = Atkinson_Hyperlegible_Next({
  subsets: ["latin"],
  variable: "--font-atkinson",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: {
    default: "Sprout2STEM — Member Documentation",
    template: "%s · Sprout2STEM",
  },
  description: "Member documentation and volunteer-hours records for the Sprout2STEM SB Chapter.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#04130b",
  // Dark by default, light on request; see "Dark mode" in globals.css.
  colorScheme: "dark light",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Each person's display choices, applied before the page draws (no flash of the wrong theme or size).
  const preferences = parsePreferences((await cookies()).get(PREFERENCES_COOKIE)?.value);
  // The holiday showing now, if any: its colors and icons (CSS keyed on data-holiday).
  const season = currentSeason();
  return (
    <html
      lang="en"
      className={`${bricolage.variable} ${fraunces.variable} ${dmMono.variable} ${plexSans.variable} ${plexSerif.variable} ${atkinson.variable} h-full`}
      data-holiday={season?.id}
      {...preferenceAttributes(preferences)}
    >
      <body className="min-h-full">
        <PreferencesProvider initial={preferences}>
          <BrandEffects />
          {children}
          <Toaster />
        </PreferencesProvider>
      </body>
    </html>
  );
}
