import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { AppShell } from "@/components/app-shell";
import { SettingsProvider } from "@/components/providers";
import { SiteAdminProvider } from "@/components/site-admin-provider";
import { VoiceProvider } from "@/components/voice-provider";
import { getAdminSession, readSiteConfig } from "@/lib/admin";
import { readProfileForRender } from "@/lib/profile";
import { parseSettingsRow } from "@/lib/settings";
import type { SiteConfigState } from "@/lib/site-types";
import type { Settings } from "@/lib/types";

export const metadata: Metadata = {
  title: "pumpkin — your private browser",
  description:
    "pumpkin is a private, unblocked browser with study-break activities, mirrors, a panic key and community chat rooms.",
};

export const viewport: Viewport = {
  themeColor: "#0a0705",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  let initialSettings: Partial<Settings> | null = null;
  let initialSiteConfig: SiteConfigState | null = null;
  let initialIsAdmin = false;
  let accent = "ember";

  try {
    const [profile, siteCfg, adminSession] = await Promise.all([
      readProfileForRender(),
      readSiteConfig(),
      getAdminSession(),
    ]);
    initialSiteConfig = siteCfg;
    initialIsAdmin = Boolean(adminSession);
    accent = siteCfg.defaultAccent;

    if (profile) {
      initialSettings = parseSettingsRow(profile);
      accent = profile.accent;
    }
  } catch {
    // A cold database should still render the pumpkin defaults.
  }

  return (
    <html lang="en" data-accent={accent} suppressHydrationWarning>
      <body className="font-sans antialiased">
        <SettingsProvider initialSettings={initialSettings}>
          <SiteAdminProvider
            initialConfig={initialSiteConfig}
            initialIsAdmin={initialIsAdmin}
          >
            <VoiceProvider>
              <AppShell>{children}</AppShell>
            </VoiceProvider>
          </SiteAdminProvider>
        </SettingsProvider>
      </body>
    </html>
  );
}
