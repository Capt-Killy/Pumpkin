import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    username: varchar("username", { length: 24 }).notNull().unique(),
    displayName: varchar("display_name", { length: 40 }).notNull(),
    passwordHash: text("password_hash").notNull(),
    avatar: text("avatar").notNull().default(""),
    avatarEffect: text("avatar_effect").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("users_username_idx").on(table.username)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    token: varchar("token", { length: 64 }).notNull().unique(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("sessions_token_idx").on(table.token)],
);

export const profiles = pgTable("profiles", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  panicKey: text("panic_key").notNull().default("Escape"),
  panicUrl: text("panic_url").notNull().default("https://classroom.google.com/"),
  panicEnabled: boolean("panic_enabled").notNull().default(true),
  disguiseEnabled: boolean("disguise_enabled").notNull().default(false),
  disguiseTitle: text("disguise_title").notNull().default("Canvas — Course Dashboard"),
  accent: text("accent").notNull().default("ember"),
  homepage: text("homepage").notNull().default(""),
  proxyDefault: boolean("proxy_default").notNull().default(false),
  banner: text("banner").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const media = pgTable(
  "media",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
    mime: varchar("mime", { length: 80 }).notNull(),
    kind: varchar("kind", { length: 16 }).notNull(),
    name: text("name").notNull().default(""),
    bytes: integer("bytes").notNull().default(0),
    data: text("data").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("media_owner_idx").on(table.ownerId)],
);

export const bookmarks = pgTable(
  "bookmarks",
  {
    id: serial("id").primaryKey(),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    url: text("url").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("bookmarks_profile_idx").on(table.profileId)],
);

export const chatMessages = pgTable(
  "chat_messages",
  {
    id: serial("id").primaryKey(),
    room: varchar("room", { length: 24 }).notNull(),
    author: varchar("author", { length: 40 }).notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("chat_room_idx").on(table.room, table.id)],
);

export const mirrors = pgTable(
  "mirrors",
  {
    id: serial("id").primaryKey(),
    code: varchar("code", { length: 16 }).notNull().unique(),
    label: text("label").notNull(),
    target: text("target").notNull().default("/"),
    visits: integer("visits").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("mirrors_code_idx").on(table.code)],
);

export const friendships = pgTable(
  "friendships",
  {
    id: serial("id").primaryKey(),
    requesterId: uuid("requester_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    addresseeId: uuid("addressee_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: varchar("status", { length: 12 }).notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("friendship_pair_idx").on(table.requesterId, table.addresseeId),
    index("friendship_addressee_idx").on(table.addresseeId),
  ],
);

export const directMessages = pgTable(
  "direct_messages",
  {
    id: serial("id").primaryKey(),
    senderId: uuid("sender_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    recipientId: uuid("recipient_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("dm_pair_idx").on(table.senderId, table.recipientId),
    index("dm_recipient_idx").on(table.recipientId, table.id),
  ],
);

export const presence = pgTable(
  "presence",
  {
    visitorId: varchar("visitor_id", { length: 64 }).primaryKey(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    displayName: varchar("display_name", { length: 40 }).notNull().default(""),
    path: varchar("path", { length: 120 }).notNull().default("/"),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("presence_last_seen_idx").on(table.lastSeenAt)],
);

export const groups = pgTable(
  "groups",
  {
    id: serial("id").primaryKey(),
    name: varchar("name", { length: 60 }).notNull(),
    accent: varchar("accent", { length: 16 }).notNull().default("ember"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("groups_creator_idx").on(table.createdBy)],
);

export const groupMembers = pgTable(
  "group_members",
  {
    id: serial("id").primaryKey(),
    groupId: integer("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: varchar("role", { length: 12 }).notNull().default("member"),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("group_member_unique").on(table.groupId, table.userId),
    index("group_member_user_idx").on(table.userId),
  ],
);

export const groupMessages = pgTable(
  "group_messages",
  {
    id: serial("id").primaryKey(),
    groupId: integer("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    senderId: uuid("sender_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("group_msg_idx").on(table.groupId, table.id)],
);

export const groupInvites = pgTable(
  "group_invites",
  {
    id: serial("id").primaryKey(),
    code: varchar("code", { length: 16 }).notNull().unique(),
    groupId: integer("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    uses: integer("uses").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("group_invite_code_idx").on(table.code)],
);

export const voiceParticipants = pgTable(
  "voice_participants",
  {
    peerId: varchar("peer_id", { length: 64 }).primaryKey(),
    roomKey: varchar("room_key", { length: 120 }).notNull(),
    scope: varchar("scope", { length: 16 }).notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    displayName: varchar("display_name", { length: 40 }).notNull(),
    avatar: text("avatar").notNull().default(""),
    effect: varchar("effect", { length: 24 }).notNull().default("none"),
    muted: boolean("muted").notNull().default(false),
    deafened: boolean("deafened").notNull().default(false),
    speaking: boolean("speaking").notNull().default(false),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("voice_participants_room_idx").on(table.roomKey, table.lastSeenAt),
    index("voice_participants_user_idx").on(table.userId),
  ],
);

export const voiceSignals = pgTable(
  "voice_signals",
  {
    id: serial("id").primaryKey(),
    roomKey: varchar("room_key", { length: 120 }).notNull(),
    fromPeer: varchar("from_peer", { length: 64 }).notNull(),
    toPeer: varchar("to_peer", { length: 64 }).notNull(),
    kind: varchar("kind", { length: 16 }).notNull(),
    payload: text("payload").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("voice_signals_to_idx").on(table.toPeer, table.id),
    index("voice_signals_room_idx").on(table.roomKey, table.id),
  ],
);

export const voiceCallRings = pgTable(
  "voice_call_rings",
  {
    id: serial("id").primaryKey(),
    roomKey: varchar("room_key", { length: 120 }).notNull(),
    scope: varchar("scope", { length: 16 }).notNull(),
    callerId: uuid("caller_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetUserId: uuid("target_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    label: varchar("label", { length: 80 }).notNull(),
    status: varchar("status", { length: 16 }).notNull().default("ringing"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("voice_rings_target_idx").on(table.targetUserId, table.status, table.expiresAt),
    index("voice_rings_room_idx").on(table.roomKey),
  ],
);

export const adminSessions = pgTable(
  "admin_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    token: varchar("token", { length: 64 }).notNull().unique(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("admin_sessions_token_idx").on(table.token)],
);

export const siteConfig = pgTable("site_config", {
  id: integer("id").primaryKey().default(1),
  siteTitle: varchar("site_title", { length: 40 }).notNull().default("pumpkin"),
  siteTagline: text("site_tagline")
    .notNull()
    .default(
      "A quiet corner of the internet that stays open. Browse in an embedded tab, launch a short break activity through a mirror, and talk in the rooms — all behind one little pumpkin.",
    ),
  announcement: text("announcement").notNull().default(""),
  announcementTone: varchar("announcement_tone", { length: 16 }).notNull().default("ember"),
  maintenanceMode: boolean("maintenance_mode").notNull().default(false),
  maintenanceMessage: text("maintenance_message")
    .notNull()
    .default("pumpkin is temporarily locked by the administrator. Check back shortly."),
  chatLocked: boolean("chat_locked").notNull().default(false),
  voiceLocked: boolean("voice_locked").notNull().default(false),
  signupsEnabled: boolean("signups_enabled").notNull().default(true),
  defaultAccent: varchar("default_accent", { length: 16 }).notNull().default("ember"),
  forcePanicSignal: integer("force_panic_signal").notNull().default(0),
  forcePanicUrl: text("force_panic_url")
    .notNull()
    .default("https://classroom.google.com/"),
  disabledSlugs: text("disabled_slugs").notNull().default("[]"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
