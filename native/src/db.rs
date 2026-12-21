use crate::models::{now_millis, SeedFile, DEFAULT_SETTINGS_JSON};
use anyhow::{Context, Result};
use rusqlite::{params, Connection, OptionalExtension};
use std::path::PathBuf;

pub const SEED_JSON: &str = include_str!("../seed-data.json");

pub fn data_dir() -> PathBuf {
    if let Ok(custom) = std::env::var("KOMADESK_DATA_DIR") {
        return PathBuf::from(custom);
    }
    dirs::data_local_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("komadesk")
}

pub fn open_db() -> Result<Connection> {
    let dir = data_dir();
    std::fs::create_dir_all(&dir).context("create data dir")?;
    let db_path = dir.join("komadesk.db");
    let conn = Connection::open(&db_path).context("open sqlite db")?;
    conn.pragma_update(None, "journal_mode", "WAL")?;
    conn.pragma_update(None, "foreign_keys", "ON")?;
    migrate(&conn)?;
    seed(&conn)?;
    Ok(conn)
}

fn migrate(conn: &Connection) -> Result<()> {
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS sources (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          display_alias TEXT NOT NULL,
          badge_code TEXT NOT NULL,
          accent_color TEXT NOT NULL,
          base_url TEXT NOT NULL,
          api_url TEXT,
          referer_url TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          enabled INTEGER NOT NULL DEFAULT 1,
          auth_token TEXT,
          custom_cookie TEXT,
          status TEXT NOT NULL DEFAULT 'online',
          status_note TEXT NOT NULL DEFAULT '',
          last_latency_ms INTEGER,
          last_checked_at INTEGER
        );

        CREATE TABLE IF NOT EXISTS manga (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          source_id TEXT NOT NULL,
          external_slug TEXT NOT NULL,
          source_url TEXT NOT NULL DEFAULT '',
          title TEXT NOT NULL,
          alt_titles TEXT NOT NULL DEFAULT '',
          author TEXT NOT NULL DEFAULT 'Unknown',
          artist TEXT NOT NULL DEFAULT '',
          description TEXT NOT NULL DEFAULT '',
          cover_url TEXT NOT NULL DEFAULT '',
          fallback_cover TEXT NOT NULL DEFAULT '/images/cover-kurogane.png',
          status TEXT NOT NULL DEFAULT 'Ongoing',
          format TEXT NOT NULL DEFAULT 'Manga',
          genres TEXT NOT NULL DEFAULT '[]',
          rating REAL NOT NULL DEFAULT 4.6,
          year INTEGER,
          latest_chapter_text TEXT NOT NULL DEFAULT '',
          latest_chapter_num REAL NOT NULL DEFAULT 0,
          is_live_synced INTEGER NOT NULL DEFAULT 0,
          is_showcase INTEGER NOT NULL DEFAULT 0,
          cached_at INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL DEFAULT 0,
          UNIQUE(source_id, external_slug)
        );

        CREATE TABLE IF NOT EXISTS chapters (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          manga_id INTEGER NOT NULL REFERENCES manga(id) ON DELETE CASCADE,
          external_id TEXT NOT NULL,
          source_url TEXT NOT NULL DEFAULT '',
          chapter_number REAL NOT NULL DEFAULT 0,
          chapter_label TEXT NOT NULL,
          title TEXT NOT NULL DEFAULT '',
          scanlator TEXT NOT NULL DEFAULT '',
          published_text TEXT NOT NULL DEFAULT '',
          published_at INTEGER NOT NULL DEFAULT 0,
          page_count INTEGER NOT NULL DEFAULT 0,
          pages_cache TEXT,
          is_read INTEGER NOT NULL DEFAULT 0,
          read_at INTEGER,
          UNIQUE(manga_id, external_id)
        );

        CREATE TABLE IF NOT EXISTS library_items (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          manga_id INTEGER NOT NULL UNIQUE REFERENCES manga(id) ON DELETE CASCADE,
          reading_status TEXT NOT NULL DEFAULT 'reading',
          category TEXT NOT NULL DEFAULT 'Default',
          favorite INTEGER NOT NULL DEFAULT 0,
          unread_count INTEGER NOT NULL DEFAULT 0,
          total_chapters INTEGER NOT NULL DEFAULT 0,
          preferred_mode TEXT,
          preferred_direction TEXT,
          preferred_fit TEXT,
          added_at INTEGER NOT NULL DEFAULT 0,
          last_read_at INTEGER,
          last_checked_at INTEGER
        );

        CREATE TABLE IF NOT EXISTS reading_progress (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          manga_id INTEGER NOT NULL REFERENCES manga(id) ON DELETE CASCADE,
          chapter_id INTEGER NOT NULL UNIQUE REFERENCES chapters(id) ON DELETE CASCADE,
          page_index INTEGER NOT NULL DEFAULT 0,
          total_pages INTEGER NOT NULL DEFAULT 1,
          scroll_ratio REAL NOT NULL DEFAULT 0,
          completed INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS reading_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          manga_id INTEGER NOT NULL REFERENCES manga(id) ON DELETE CASCADE,
          chapter_id INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
          chapter_external_id TEXT NOT NULL,
          chapter_label TEXT NOT NULL,
          chapter_title TEXT NOT NULL DEFAULT '',
          page_index INTEGER NOT NULL DEFAULT 0,
          total_pages INTEGER NOT NULL DEFAULT 1,
          read_at INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS reader_settings (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          reading_mode TEXT NOT NULL DEFAULT 'long_strip',
          reading_direction TEXT NOT NULL DEFAULT 'rtl',
          fit_mode TEXT NOT NULL DEFAULT 'fit_width',
          max_width_px INTEGER NOT NULL DEFAULT 980,
          zoom_percent INTEGER NOT NULL DEFAULT 100,
          page_gap_px INTEGER NOT NULL DEFAULT 6,
          double_page_offset INTEGER NOT NULL DEFAULT 1,
          preload_count INTEGER NOT NULL DEFAULT 4,
          brightness INTEGER NOT NULL DEFAULT 100,
          warm_tint INTEGER NOT NULL DEFAULT 0,
          auto_hide_hud INTEGER NOT NULL DEFAULT 1,
          show_page_number_badge INTEGER NOT NULL DEFAULT 1,
          sidebar_collapsed INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL DEFAULT 0
        );

        CREATE INDEX IF NOT EXISTS idx_chapters_manga ON chapters(manga_id, chapter_number);
        CREATE INDEX IF NOT EXISTS idx_progress_manga ON reading_progress(manga_id);
        CREATE INDEX IF NOT EXISTS idx_history_read_at ON reading_history(read_at);
        "#,
    )?;
    Ok(())
}

fn seed(conn: &Connection) -> Result<()> {
    let seed: SeedFile = serde_json::from_str(SEED_JSON).context("parse embedded seed-data.json")?;
    let now = now_millis();

    for s in &seed.sources {
        conn.execute(
            "INSERT OR IGNORE INTO sources
             (id, name, display_alias, badge_code, accent_color, base_url, api_url, referer_url, description, enabled, status, status_note, last_latency_ms, last_checked_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)",
            params![
                s.id, s.name, s.display_alias, s.badge_code, s.accent_color, s.base_url,
                s.api_url, s.referer_url, s.description, s.enabled as i64, s.status,
                s.status_note, s.last_latency_ms, now
            ],
        )?;
    }

    conn.execute(
        "INSERT OR IGNORE INTO reader_settings (id, updated_at) VALUES (1, ?1)",
        params![now],
    )?;

    let manga_count: i64 =
        conn.query_row("SELECT COUNT(*) FROM manga", [], |r| r.get(0))?;
    if manga_count > 0 {
        return Ok(());
    }

    let tx = conn.unchecked_transaction()?;
    for m in &seed.manga {
        tx.execute(
            "INSERT OR IGNORE INTO manga
             (source_id, external_slug, source_url, title, alt_titles, author, artist, description,
              cover_url, fallback_cover, status, format, genres, rating, year,
              latest_chapter_text, latest_chapter_num, is_live_synced, is_showcase, cached_at, updated_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,0,?18,?19,?19)",
            params![
                m.source_id,
                m.external_slug,
                m.source_url,
                m.title,
                m.alt_titles,
                m.author,
                m.artist,
                m.description,
                m.cover_url,
                if m.fallback_cover.is_empty() { "/images/cover-kurogane.png" } else { &m.fallback_cover },
                m.status,
                m.format,
                serde_json::to_string(&m.genres)?,
                m.rating,
                m.year,
                m.latest_chapter_text,
                m.latest_chapter_num,
                m.is_showcase as i64,
                now
            ],
        )?;
        let manga_id: i64 = tx.query_row(
            "SELECT id FROM manga WHERE source_id=?1 AND external_slug=?2",
            params![m.source_id, m.external_slug],
            |r| r.get(0),
        )?;

        let read_up_to = m.in_library.as_ref().map(|l| l.read_up_to).unwrap_or(0.0);

        for ch in &m.chapters {
            let is_read = read_up_to > 0.0 && ch.chapter_number <= read_up_to;
            let pub_at = now - ch.days_ago * 86_400_000;
            let pages_json = ch
                .pages
                .as_ref()
                .map(serde_json::to_string)
                .transpose()?;
            let page_count = ch.pages.as_ref().map(|p| p.len() as i64).unwrap_or(0);
            tx.execute(
                "INSERT OR IGNORE INTO chapters
                 (manga_id, external_id, source_url, chapter_number, chapter_label, title, scanlator,
                  published_text, published_at, page_count, pages_cache, is_read, read_at)
                 VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13)",
                params![
                    manga_id, ch.external_id, ch.source_url, ch.chapter_number, ch.chapter_label,
                    ch.title, ch.scanlator, ch.published_text, pub_at, page_count, pages_json,
                    is_read as i64,
                    if is_read { Some(now - (ch.days_ago + 1) * 3_600_000) } else { None }
                ],
            )?;
        }

        if let Some(lib) = &m.in_library {
            let total: i64 = tx.query_row(
                "SELECT COUNT(*) FROM chapters WHERE manga_id=?1",
                params![manga_id],
                |r| r.get(0),
            )?;
            let unread: i64 = tx.query_row(
                "SELECT COUNT(*) FROM chapters WHERE manga_id=?1 AND is_read=0",
                params![manga_id],
                |r| r.get(0),
            )?;
            let last_read_at = lib
                .in_progress_chapter
                .as_ref()
                .map(|p| now - p.hours_ago * 3_600_000)
                .or(if read_up_to > 0.0 { Some(now - 26 * 3_600_000) } else { None });
            tx.execute(
                "INSERT OR IGNORE INTO library_items
                 (manga_id, reading_status, category, favorite, unread_count, total_chapters, added_at, last_read_at, last_checked_at)
                 VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)",
                params![
                    manga_id, lib.reading_status,
                    if lib.category.is_empty() { "Default" } else { &lib.category },
                    lib.favorite as i64, unread, total,
                    now - 3 * 86_400_000, last_read_at, now
                ],
            )?;

            if let Some(prog) = &lib.in_progress_chapter {
                let ch_row: Option<(i64, String, String)> = tx
                    .query_row(
                        "SELECT id, chapter_label, title FROM chapters WHERE manga_id=?1 AND chapter_number=?2",
                        params![manga_id, prog.chapter_number],
                        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                    )
                    .optional()?;
                if let Some((ch_id, label, title)) = ch_row {
                    let prog_at = now - prog.hours_ago * 3_600_000;
                    tx.execute(
                        "INSERT OR IGNORE INTO reading_progress
                         (manga_id, chapter_id, page_index, total_pages, scroll_ratio, completed, updated_at)
                         VALUES (?1,?2,?3,?4,?5,0,?6)",
                        params![
                            manga_id, ch_id, prog.page_index, prog.total_pages,
                            prog.page_index as f64 / (prog.total_pages as f64 - 1.0).max(1.0),
                            prog_at
                        ],
                    )?;
                    tx.execute(
                        "INSERT INTO reading_history
                         (manga_id, chapter_id, chapter_external_id, chapter_label, chapter_title, page_index, total_pages, read_at)
                         SELECT ?1, ?2, external_id, ?3, ?4, ?5, ?6, ?7 FROM chapters WHERE id=?2",
                        params![manga_id, ch_id, label, title, prog.page_index, prog.total_pages, prog_at],
                    )?;
                }
            } else if lib.reading_status == "completed" {
                let ch_row: Option<(i64, i64, String, String)> = tx
                    .query_row(
                        "SELECT id, page_count, chapter_label, title FROM chapters WHERE manga_id=?1 ORDER BY chapter_number DESC LIMIT 1",
                        params![manga_id],
                        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
                    )
                    .optional()?;
                if let Some((ch_id, page_count, label, title)) = ch_row {
                    let total_pages = if page_count > 0 { page_count } else { 6 };
                    let past = now - 28 * 3_600_000;
                    tx.execute(
                        "INSERT OR IGNORE INTO reading_progress
                         (manga_id, chapter_id, page_index, total_pages, scroll_ratio, completed, updated_at)
                         VALUES (?1,?2,?3,?4,1,1,?5)",
                        params![manga_id, ch_id, total_pages - 1, total_pages, past],
                    )?;
                    tx.execute(
                        "INSERT INTO reading_history
                         (manga_id, chapter_id, chapter_external_id, chapter_label, chapter_title, page_index, total_pages, read_at)
                         SELECT ?1, ?2, external_id, ?3, ?4, ?5, ?6, ?7 FROM chapters WHERE id=?2",
                        params![manga_id, ch_id, label, title, total_pages - 1, total_pages, past],
                    )?;
                }
            }
        }
    }
    tx.commit()?;
    Ok(())
}

pub fn recalc_unread(conn: &Connection, manga_id: i64) -> Result<()> {
    conn.execute(
        "UPDATE library_items SET
           total_chapters = (SELECT COUNT(*) FROM chapters WHERE manga_id=?1),
           unread_count = (SELECT COUNT(*) FROM chapters WHERE manga_id=?1 AND is_read=0)
         WHERE manga_id=?1",
        params![manga_id],
    )?;
    Ok(())
}

pub fn default_settings_json() -> serde_json::Value {
    serde_json::from_str(DEFAULT_SETTINGS_JSON).unwrap_or(serde_json::json!({}))
}
