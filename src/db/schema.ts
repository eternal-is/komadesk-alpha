import {
  pgTable,
  serial,
  text,
  integer,
  real,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

export const sources = pgTable("sources", {
  id: text("id").primaryKey(), // 'mangahub' | 'mangageko' | 'mangakatana'
  name: text("name").notNull(),
  displayAlias: text("display_alias").notNull(),
  badgeCode: text("badge_code").notNull(), // 'MH' | 'MG' | 'MK'
  accentColor: text("accent_color").notNull(),
  baseUrl: text("base_url").notNull(),
  apiUrl: text("api_url"),
  refererUrl: text("referer_url").notNull(),
  description: text("description").notNull().default(""),
  enabled: boolean("enabled").notNull().default(true),
  authToken: text("auth_token"),
  customCookie: text("custom_cookie"),
  status: text("status").notNull().default("online"), // 'online' | 'cached' | 'degraded' | 'offline'
  statusNote: text("status_note").notNull().default(""),
  lastLatencyMs: integer("last_latency_ms"),
  lastCheckedAt: timestamp("last_checked_at"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const manga = pgTable(
  "manga",
  {
    id: serial("id").primaryKey(),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "cascade" }),
    externalSlug: text("external_slug").notNull(),
    sourceUrl: text("source_url").notNull(),
    title: text("title").notNull(),
    altTitles: text("alt_titles").notNull().default(""),
    author: text("author").notNull().default("Unknown"),
    artist: text("artist").notNull().default(""),
    description: text("description").notNull().default(""),
    coverUrl: text("cover_url").notNull(),
    fallbackCover: text("fallback_cover").notNull().default("/images/cover-kurogane.png"),
    status: text("status").notNull().default("Ongoing"), // 'Ongoing' | 'Completed' | 'Hiatus'
    format: text("format").notNull().default("Manga"), // 'Manga' | 'Manhwa' | 'Manhua'
    genres: jsonb("genres").$type<string[]>().notNull().default([]),
    rating: real("rating").notNull().default(4.6),
    year: integer("year"),
    latestChapterText: text("latest_chapter_text").notNull().default(""),
    latestChapterNum: real("latest_chapter_num").notNull().default(0),
    isLiveSynced: boolean("is_live_synced").notNull().default(false),
    isShowcase: boolean("is_showcase").notNull().default(false),
    cachedAt: timestamp("cached_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("manga_source_slug_idx").on(table.sourceId, table.externalSlug),
    index("manga_source_idx").on(table.sourceId),
    index("manga_title_idx").on(table.title),
  ]
);

export const chapters = pgTable(
  "chapters",
  {
    id: serial("id").primaryKey(),
    mangaId: integer("manga_id")
      .notNull()
      .references(() => manga.id, { onDelete: "cascade" }),
    externalId: text("external_id").notNull(),
    sourceUrl: text("source_url").notNull(),
    chapterNumber: real("chapter_number").notNull().default(0),
    chapterLabel: text("chapter_label").notNull(),
    title: text("title").notNull().default(""),
    scanlator: text("scanlator").notNull().default(""),
    publishedText: text("published_text").notNull().default(""),
    publishedAt: timestamp("published_at").notNull().defaultNow(),
    pageCount: integer("page_count").notNull().default(0),
    pagesCache: jsonb("pages_cache").$type<string[]>(),
    isRead: boolean("is_read").notNull().default(false),
    readAt: timestamp("read_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("chapter_manga_ext_idx").on(table.mangaId, table.externalId),
    index("chapter_manga_num_idx").on(table.mangaId, table.chapterNumber),
  ]
);

export const libraryItems = pgTable(
  "library_items",
  {
    id: serial("id").primaryKey(),
    mangaId: integer("manga_id")
      .notNull()
      .references(() => manga.id, { onDelete: "cascade" }),
    readingStatus: text("reading_status").notNull().default("reading"), // 'reading' | 'plan_to_read' | 'completed' | 'on_hold' | 'dropped'
    category: text("category").notNull().default("Default"),
    favorite: boolean("favorite").notNull().default(false),
    unreadCount: integer("unread_count").notNull().default(0),
    totalChapters: integer("total_chapters").notNull().default(0),
    preferredMode: text("preferred_mode"), // optional per-series override
    preferredDirection: text("preferred_direction"),
    preferredFit: text("preferred_fit"),
    addedAt: timestamp("added_at").notNull().defaultNow(),
    lastReadAt: timestamp("last_read_at"),
    lastCheckedAt: timestamp("last_checked_at"),
  },
  (table) => [
    uniqueIndex("library_manga_unique_idx").on(table.mangaId),
    index("library_status_idx").on(table.readingStatus),
  ]
);

export const readingProgress = pgTable(
  "reading_progress",
  {
    id: serial("id").primaryKey(),
    mangaId: integer("manga_id")
      .notNull()
      .references(() => manga.id, { onDelete: "cascade" }),
    chapterId: integer("chapter_id")
      .notNull()
      .references(() => chapters.id, { onDelete: "cascade" }),
    pageIndex: integer("page_index").notNull().default(0),
    totalPages: integer("total_pages").notNull().default(1),
    scrollRatio: real("scroll_ratio").notNull().default(0),
    completed: boolean("completed").notNull().default(false),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("progress_chapter_unique_idx").on(table.chapterId),
    index("progress_manga_idx").on(table.mangaId),
  ]
);

export const readingHistory = pgTable(
  "reading_history",
  {
    id: serial("id").primaryKey(),
    mangaId: integer("manga_id")
      .notNull()
      .references(() => manga.id, { onDelete: "cascade" }),
    chapterId: integer("chapter_id")
      .notNull()
      .references(() => chapters.id, { onDelete: "cascade" }),
    chapterExternalId: text("chapter_external_id").notNull(),
    chapterLabel: text("chapter_label").notNull(),
    chapterTitle: text("chapter_title").notNull().default(""),
    pageIndex: integer("page_index").notNull().default(0),
    totalPages: integer("total_pages").notNull().default(1),
    readAt: timestamp("read_at").notNull().defaultNow(),
  },
  (table) => [index("history_read_at_idx").on(table.readAt)]
);

export const appMeta = pgTable("app_meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const featuredSnapshots = pgTable(
  "featured_snapshots",
  {
    id: serial("id").primaryKey(),
    range: text("range").notNull(), // 'today' | 'month' | 'year' | 'all'
    items: jsonb("items").$type<unknown[]>().notNull().default([]),
    stats: jsonb("stats").$type<Record<string, unknown>>().notNull().default({}),
    generatedAt: timestamp("generated_at").notNull().defaultNow(),
  },
  (table) => [uniqueIndex("featured_range_unique_idx").on(table.range)]
);

export const suggestions = pgTable(
  "suggestions",
  {
    id: serial("id").primaryKey(),
    sourceId: text("source_id").notNull(),
    externalSlug: text("external_slug").notNull(),
    items: jsonb("items").$type<unknown[]>().notNull().default([]),
    personalized: boolean("personalized").notNull().default(false),
    generatedAt: timestamp("generated_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("suggestion_series_unique_idx").on(table.sourceId, table.externalSlug),
  ]
);

export const readerSettings = pgTable("reader_settings", {
  id: integer("id").primaryKey().default(1),
  readingMode: text("reading_mode").notNull().default("long_strip"), // 'long_strip' | 'single_page' | 'double_page'
  readingDirection: text("reading_direction").notNull().default("rtl"), // 'rtl' | 'ltr'
  fitMode: text("fit_mode").notNull().default("fit_width"), // 'fit_width' | 'fit_height' | 'original'
  maxWidthPx: integer("max_width_px").notNull().default(980),
  zoomPercent: integer("zoom_percent").notNull().default(100),
  pageGapPx: integer("page_gap_px").notNull().default(6),
  doublePageOffset: boolean("double_page_offset").notNull().default(true),
  preloadCount: integer("preload_count").notNull().default(4),
  brightness: integer("brightness").notNull().default(100),
  warmTint: boolean("warm_tint").notNull().default(false),
  autoHideHud: boolean("auto_hide_hud").notNull().default(true),
  showPageNumberBadge: boolean("show_page_number_badge").notNull().default(true),
  sidebarCollapsed: boolean("sidebar_collapsed").notNull().default(false),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type SourceRow = typeof sources.$inferSelect;
export type MangaRow = typeof manga.$inferSelect;
export type ChapterRow = typeof chapters.$inferSelect;
export type LibraryItemRow = typeof libraryItems.$inferSelect;
export type ReadingProgressRow = typeof readingProgress.$inferSelect;
export type ReadingHistoryRow = typeof readingHistory.$inferSelect;
export type ReaderSettingsRow = typeof readerSettings.$inferSelect;
