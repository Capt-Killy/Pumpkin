export type AnnouncementTone = "ember" | "emerald" | "amber" | "crimson";

export type SiteConfigState = {
  siteTitle: string;
  siteTagline: string;
  announcement: string;
  announcementTone: AnnouncementTone;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  chatLocked: boolean;
  voiceLocked: boolean;
  signupsEnabled: boolean;
  defaultAccent: "ember" | "sunset" | "amber" | "mono";
  forcePanicSignal: number;
  forcePanicUrl: string;
  disabledSlugs: string[];
  updatedAt: string;
};

export const DEFAULT_SITE_CONFIG: SiteConfigState = {
  siteTitle: "pumpkin",
  siteTagline:
    "A quiet corner of the internet that stays open. Browse in an embedded tab, launch a short break activity through a mirror, and talk in the rooms — all behind one little pumpkin.",
  announcement: "",
  announcementTone: "ember",
  maintenanceMode: false,
  maintenanceMessage:
    "pumpkin is temporarily locked by the administrator. Check back shortly.",
  chatLocked: false,
  voiceLocked: false,
  signupsEnabled: true,
  defaultAccent: "ember",
  forcePanicSignal: 0,
  forcePanicUrl: "https://classroom.google.com/",
  disabledSlugs: [],
  updatedAt: new Date(0).toISOString(),
};
