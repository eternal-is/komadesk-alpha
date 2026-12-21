pub mod mangahub;
pub mod mangakatana;
pub mod mangageko;

use crate::models::{ChapterInfo, MangaDetail, MangaSummary, SourceConfig, SHOWCASE_INK_PAGES, now_millis};
use crate::util::{pick_fallback_cover, DESKTOP_UA};
use anyhow::Result;
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

pub const SOURCE_IDS: [&str; 3] = ["mangahub", "mangageko", "mangakatana"];

pub struct FetchOut {
    pub ok: bool,
    pub status: u16,
    pub final_url: String,
    pub text: String,
    pub latency_ms: i64,
    pub error: Option<String>,
}

pub async fn fetch_text(
    http: &reqwest::Client,
    url: &str,
    referer: &str,
    cookie: Option<&str>,
    timeout_ms: u64,
) -> FetchOut {
    let start = Instant::now();
    let mut req = http
        .get(url)
        .header("User-Agent", DESKTOP_UA)
        .header("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8")
        .header("Accept-Language", "en-US,en;q=0.9")
        .timeout(Duration::from_millis(timeout_ms));
    if !referer.is_empty() {
        req = req.header("Referer", referer);
    }
    if let Some(c) = cookie {
        if !c.trim().is_empty() {
            req = req.header("Cookie", c.trim());
        }
    }
    match req.send().await {
        Ok(resp) => {
            let status = resp.status().as_u16();
            let final_url = resp.url().to_string();
            let text = resp.text().await.unwrap_or_default();
            FetchOut {
                ok: (200..300).contains(&status),
                status,
                final_url,
                text,
                latency_ms: start.elapsed().as_millis() as i64,
                error: None,
            }
        }
        Err(e) => FetchOut {
            ok: false,
            status: 0,
            final_url: url.to_string(),
            text: String::new(),
            latency_ms: start.elapsed().as_millis() as i64,
            error: Some(e.to_string()),
        },
    }
}

async fn graphql_post(
    http: &reqwest::Client,
    source: &SourceConfig,
    query: &str,
) -> FetchOut {
    let endpoint = source
        .api_url
        .clone()
        .filter(|u| !u.trim().is_empty())
        .unwrap_or_else(|| "https://api.mghcdn.com/graphql".to_string());
    let start = Instant::now();
    let mut req = http
        .post(&endpoint)
        .header("User-Agent", DESKTOP_UA)
        .header("Accept", "application/json")
        .header("Content-Type", "application/json")
        .header("Referer", source.referer_url.clone())
        .header("Origin", source.base_url.trim_end_matches('/'))
        .timeout(Duration::from_millis(5500))
        .body(json!({ "query": query }).to_string());
    if let Some(token) = &source.auth_token {
        if !token.trim().is_empty() {
            req = req.header("x-mhub-access", token.trim());
        }
    }
    if let Some(c) = &source.custom_cookie {
        if !c.trim().is_empty() {
            req = req.header("Cookie", c.trim());
        }
    }
    match req.send().await {
        Ok(resp) => {
            let status = resp.status().as_u16();
            let final_url = resp.url().to_string();
            let text = resp.text().await.unwrap_or_default();
            FetchOut {
                ok: (200..300).contains(&status),
                status,
                final_url,
                text,
                latency_ms: start.elapsed().as_millis() as i64,
                error: None,
            }
        }
        Err(e) => FetchOut {
            ok: false,
            status: 0,
            final_url: endpoint,
            text: String::new(),
            latency_ms: start.elapsed().as_millis() as i64,
            error: Some(e.to_string()),
        },
    }
}

pub fn get_source(conn: &Connection, id: &str) -> Option<SourceConfig> {
    conn.query_row(
        "SELECT id, name, display_alias, badge_code, accent_color, base_url, api_url, referer_url,
                description, enabled, auth_token, custom_cookie, status, status_note, last_latency_ms, last_checked_at
         FROM sources WHERE id=?1",
        params![id],
        |r| {
            Ok(SourceConfig {
                id: r.get(0)?,
                name: r.get(1)?,
                display_alias: r.get(2)?,
                badge_code: r.get(3)?,
                accent_color: r.get(4)?,
                base_url: r.get(5)?,
                api_url: r.get(6)?,
                referer_url: r.get(7)?,
                description: r.get(8)?,
                enabled: r.get::<_, i64>(9)? == 1,
                auth_token: r.get(10)?,
                custom_cookie: r.get(11)?,
                status: r.get(12)?,
                status_note: r.get(13)?,
                last_latency_ms: r.get(14)?,
                last_checked_at: r.get(15)?,
            })
        },
    )
    .optional()
    .ok()
    .flatten()
}

pub fn all_sources(conn: &Connection) -> Vec<SourceConfig> {
    let mut stmt = match conn.prepare(
        "SELECT id, name, display_alias, badge_code, accent_color, base_url, api_url, referer_url,
                description, enabled, auth_token, custom_cookie, status, status_note, last_latency_ms, last_checked_at
         FROM sources",
    ) {
        Ok(s) => s,
        Err(_) => return Vec::new(),
    };
    let rows = stmt
        .query_map([], |r| {
            Ok(SourceConfig {
                id: r.get(0)?,
                name: r.get(1)?,
                display_alias: r.get(2)?,
                badge_code: r.get(3)?,
                accent_color: r.get(4)?,
                base_url: r.get(5)?,
                api_url: r.get(6)?,
                referer_url: r.get(7)?,
                description: r.get(8)?,
                enabled: r.get::<_, i64>(9)? == 1,
                auth_token: r.get(10)?,
                custom_cookie: r.get(11)?,
                status: r.get(12)?,
                status_note: r.get(13)?,
                last_latency_ms: r.get(14)?,
                last_checked_at: r.get(15)?,
            })
        })
        .ok();
    match rows {
        Some(iter) => iter.filter_map(|r| r.ok()).collect(),
        None => Vec::new(),
    }
}

pub fn update_source_status(conn: &Connection, id: &str, status: &str, latency: i64, note: &str) {
    let _ = conn.execute(
        "UPDATE sources SET status=?1, last_latency_ms=?2, status_note=?3, last_checked_at=?4 WHERE id=?5",
        params![status, latency, note, now_millis(), id],
    );
}

fn row_to_summary(
    id: i64,
    source_id: &str,
    slug: &str,
    source_url: &str,
    title: &str,
    cover_url: &str,
    fallback: &str,
    author: &str,
    status: &str,
    format: &str,
    genres_json: &str,
    rating: f64,
    latest_text: &str,
    latest_num: f64,
    description: &str,
    is_live_synced: bool,
) -> MangaSummary {
    MangaSummary {
        id: Some(id),
        source_id: source_id.into(),
        external_slug: slug.into(),
        source_url: source_url.into(),
        title: title.into(),
        cover_url: cover_url.into(),
        fallback_cover: if fallback.is_empty() { pick_fallback_cover(slug).to_string() } else { fallback.into() },
        author: author.into(),
        status: status.into(),
        format: format.into(),
        genres: serde_json::from_str(genres_json).unwrap_or_default(),
        rating,
        latest_chapter_text: latest_text.into(),
        latest_chapter_num: latest_num,
        description: description.into(),
        is_live: is_live_synced,
        ..Default::default()
    }
}

pub fn cached_manga_for_source(conn: &Connection, source_id: &str, query: &str, genre: &str) -> Vec<MangaSummary> {
    let q = query.trim().to_lowercase();
    let g = genre.trim().to_lowercase();
    let mut stmt = match conn.prepare(
        "SELECT id, source_id, external_slug, source_url, title, cover_url, fallback_cover, author, status, format, genres, rating, latest_chapter_text, latest_chapter_num, description, is_live_synced
         FROM manga WHERE source_id=?1 ORDER BY is_showcase DESC, rating DESC, updated_at DESC LIMIT 40",
    ) {
        Ok(s) => s,
        Err(_) => return Vec::new(),
    };
    let iter = match stmt.query_map(params![source_id], |r| {
        Ok(row_to_summary(
            r.get(0)?, &r.get::<_, String>(1)?, &r.get::<_, String>(2)?, &r.get::<_, String>(3)?,
            &r.get::<_, String>(4)?, &r.get::<_, String>(5)?, &r.get::<_, String>(6)?,
            &r.get::<_, String>(7)?, &r.get::<_, String>(8)?, &r.get::<_, String>(9)?,
            &r.get::<_, String>(10)?, r.get(11)?, &r.get::<_, String>(12)?, r.get(13)?,
            &r.get::<_, String>(14)?, r.get::<_, i64>(15)? == 1,
        ))
    }) {
        Ok(i) => i,
        Err(_) => return Vec::new(),
    };
    iter.filter_map(|r| r.ok())
        .filter(|m| {
            if q.is_empty() {
                return true;
            }
            m.title.to_lowercase().contains(&q)
                || m.author.to_lowercase().contains(&q)
                || m.external_slug.to_lowercase().contains(&q)
        })
        .filter(|m| {
            if g.is_empty() || g == "all" {
                return true;
            }
            m.genres.iter().any(|mg| mg.to_lowercase().contains(&g))
        })
        .collect()
}

fn library_lookup(conn: &Connection) -> HashMap<String, (String, i64, i64)> {
    let mut map = HashMap::new();
    if let Ok(mut stmt) = conn.prepare(
        "SELECT m.source_id, m.external_slug, m.id, l.reading_status, l.unread_count
         FROM library_items l JOIN manga m ON m.id = l.manga_id",
    ) {
        if let Ok(rows) = stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, i64>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, i64>(4)?,
            ))
        }) {
            for r in rows.flatten() {
                map.insert(format!("{}:{}", r.0, r.1), (r.3, r.4, r.2));
            }
        }
    }
    map
}

fn attach_library_flags(items: Vec<MangaSummary>, lookup: &HashMap<String, (String, i64, i64)>) -> Vec<MangaSummary> {
    items
        .into_iter()
        .map(|mut item| {
            if let Some((status, unread, mid)) = lookup.get(&format!("{}:{}", item.source_id, item.external_slug)) {
                item.in_library = true;
                item.reading_status = Some(status.clone());
                item.unread_count = *unread;
                if item.id.is_none() {
                    item.id = Some(*mid);
                }
            }
            item
        })
        .collect()
}

// ------------------------------ browse / search ------------------------------

pub async fn browse_sources(
    conn: &Arc<Mutex<Connection>>,
    http: &reqwest::Client,
    source: &str,
    mode: &str,
    page: u32,
    genre: &str,
    query: &str,
) -> Value {
    let lookup = {
        let db = conn.lock().unwrap();
        library_lookup(&db)
    };

    let target_ids: Vec<String> = if source == "all" || source.is_empty() {
        let db = conn.lock().unwrap();
        all_sources(&db)
            .into_iter()
            .filter(|s| s.enabled)
            .map(|s| s.id)
            .collect()
    } else {
        vec![source.to_string()]
    };

    let sources: Vec<SourceConfig> = {
        let db = conn.lock().unwrap();
        target_ids.iter().filter_map(|id| get_source(&db, id)).collect()
    };

    let mut status_map = serde_json::Map::new();
    let mut buckets: Vec<Vec<MangaSummary>> = Vec::new();
    let query_trimmed = query.trim();
    let mut join_set = Vec::new();

    for src in sources {
        let http_c = http.clone();
        let mode_c = mode.to_string();
        let query_c = query_trimmed.to_string();
        let genre_c = genre.to_string();
        join_set.push(tokio::spawn(async move {
            let sid = src.id.clone();
            let mut out = (Vec::new(), 0i64, false, None::<String>);
            let sid_str = sid.as_str();
            if !query_c.is_empty() {
                match sid_str {
                    "mangakatana" => {
                        let url = mangakatana::search_url(&src, &query_c, page);
                        let res = fetch_text(&http_c, &url, &src.referer_url, src.custom_cookie.as_deref(), 8500).await;
                        if res.ok {
                            if mangakatana::extract_slug(&res.final_url).len() > 0 && res.final_url.contains("/manga/") {
                                let slug = mangakatana::extract_slug(&res.final_url);
                                if let Some(detail) = mangakatana::parse_detail(&res.text, &slug, &src.base_url) {
                                    out = (vec![detail.summary], res.latency_ms, true, None);
                                }
                            } else {
                                out = (mangakatana::parse_list_items(&res.text, &src.base_url), res.latency_ms, true, None);
                            }
                        } else {
                            out.1 = res.latency_ms;
                            out.3 = res.error.or(Some(format!("HTTP {}", res.status)));
                        }
                    }
                    "mangageko" => {
                        let url = mangageko::search_url(&src, &query_c);
                        let res = fetch_text(&http_c, &url, &src.referer_url, src.custom_cookie.as_deref(), 8500).await;
                        if res.ok {
                            out = (mangageko::parse_list_items(&res.text, &src.base_url), res.latency_ms, true, None);
                        } else {
                            out.1 = res.latency_ms;
                            out.3 = res.error.or(Some(format!("HTTP {}", res.status)));
                        }
                    }
                    _ => {
                        // mangahub GraphQL
                        if !mangahub::has_credentials(&src) {
                            out.3 = Some("Cloudflare protected — showing indexed MangaHub catalog (add x-mhub-access token in Sources for live GraphQL)".into());
                        } else {
                            let gql = mangahub::search_query(&query_c, "popular", page, "all");
                            let res = graphql_post(&http_c, &src, &gql).await;
                            out.1 = res.latency_ms;
                            if res.ok {
                                if let Ok(v) = serde_json::from_str::<Value>(&res.text) {
                                    let rows = mangahub::parse_search_rows(&v["data"], &src.base_url);
                                    if !rows.is_empty() {
                                        out = (rows, res.latency_ms, true, None);
                                    } else {
                                        out.3 = Some("Empty GraphQL response".into());
                                    }
                                } else {
                                    out.3 = Some("MangaHub requires x-mhub-access token (Cloudflare/API gate active)".into());
                                }
                            } else {
                                out.3 = res.error.or(Some(format!("HTTP {}", res.status)));
                            }
                        }
                    }
                }
            } else {
                match sid_str {
                    "mangakatana" => {
                        let mut found: Vec<MangaSummary> = Vec::new();
                        let mut latency;
                        let mut err: Option<String> = None;
                        let url = mangakatana::browse_url(&src, &mode_c, page, &genre_c);
                        let res = fetch_text(&http_c, &url, &src.referer_url, src.custom_cookie.as_deref(), 8500).await;
                        latency = res.latency_ms;
                        if res.ok {
                            found = mangakatana::parse_list_items(&res.text, &src.base_url);
                        } else {
                            err = res.error.or(Some(format!("HTTP {}", res.status)));
                        }
                        if found.is_empty() && mode_c == "popular" && page == 1 && (genre_c.is_empty() || genre_c == "all") {
                            let fallback_url = format!("{}/manga", src.base_url.trim_end_matches('/'));
                            let res2 = fetch_text(&http_c, &fallback_url, &src.referer_url, src.custom_cookie.as_deref(), 8500).await;
                            if res2.ok {
                                found = mangakatana::parse_list_items(&res2.text, &src.base_url);
                                latency = res2.latency_ms;
                            }
                        }
                        let is_empty = found.is_empty();
                        out = (found, latency, !is_empty, if is_empty { err } else { None });
                    }
                    "mangageko" => {
                        let mut found: Vec<MangaSummary> = Vec::new();
                        let mut latency = 0i64;
                        let mut err: Option<String> = None;
                        for url in mangageko::browse_urls(&src, &mode_c, page, &genre_c) {
                            let res = fetch_text(&http_c, &url, &src.referer_url, src.custom_cookie.as_deref(), 8500).await;
                            latency = res.latency_ms;
                            if res.ok {
                                found = mangageko::parse_list_items(&res.text, &src.base_url);
                                if !found.is_empty() {
                                    err = None;
                                    break;
                                }
                            } else {
                                err = res.error.or(Some(format!("HTTP {}", res.status)));
                            }
                        }
                        out = (found.clone(), latency, !found.is_empty(), if found.is_empty() { err } else { None });
                    }
                    _ => {
                        if !mangahub::has_credentials(&src) {
                            out.3 = Some("Cloudflare protected — showing indexed MangaHub catalog (add x-mhub-access token in Sources for live GraphQL)".into());
                        } else {
                            let gql = mangahub::search_query("", &mode_c, page, &genre_c);
                            let res = graphql_post(&http_c, &src, &gql).await;
                            out.1 = res.latency_ms;
                            if res.ok {
                                if let Ok(v) = serde_json::from_str::<Value>(&res.text) {
                                    let rows = mangahub::parse_search_rows(&v["data"], &src.base_url);
                                    if !rows.is_empty() {
                                        out = (rows, res.latency_ms, true, None);
                                    } else {
                                        out.3 = Some("Empty GraphQL response".into());
                                    }
                                } else {
                                    out.3 = Some("MangaHub requires x-mhub-access token (Cloudflare/API gate active)".into());
                                }
                            } else {
                                out.3 = res.error.or(Some(format!("HTTP {}", res.status)));
                            }
                        }
                    }
                }
            }
            (sid, out)
        }));
    }

    let db_arc = conn.clone();
    let results: Vec<(String, (Vec<MangaSummary>, i64, bool, Option<String>))> = {
        let mut acc = Vec::new();
        for h in join_set {
            if let Ok(v) = h.await {
                acc.push(v);
            }
        }
        acc
    };

    for (sid, (items, latency, live, err)) in results {
        if live && !items.is_empty() {
            status_map.insert(
                sid.clone(),
                json!({ "live": true, "latencyMs": latency, "count": items.len(), "mode": "live" }),
            );
            {
                let db = db_arc.lock().unwrap();
                update_source_status(&db, &sid, "online", latency, "Direct live scrape verified");
            }
            buckets.push(items);
        } else {
            let fallback = {
                let db = db_arc.lock().unwrap();
                cached_manga_for_source(&db, &sid, query_trimmed, genre)
            };
            status_map.insert(
                sid.clone(),
                json!({
                    "live": false,
                    "latencyMs": latency,
                    "count": fallback.len(),
                    "mode": "cached",
                    "note": err.unwrap_or_else(|| "Serving indexed catalog".into())
                }),
            );
            if !fallback.is_empty() {
                buckets.push(fallback);
            }
        }
    }

    // Interleave buckets when aggregating all sources
    let mut merged: Vec<MangaSummary> = Vec::new();
    if (source == "all" || source.is_empty()) && buckets.len() > 1 {
        let max_len = buckets.iter().map(|b| b.len()).max().unwrap_or(0);
        for i in 0..max_len {
            for b in &buckets {
                if let Some(it) = b.get(i) {
                    merged.push(it.clone());
                }
            }
        }
    } else {
        for b in buckets {
            merged.extend(b);
        }
    }

    let merged = attach_library_flags(merged, &lookup);

    json!({
        "items": merged,
        "sourceStatus": Value::Object(status_map),
    })
}

// ------------------------------ detail caching ------------------------------

pub fn persist_detail(conn: &Connection, detail: &MangaDetail) -> Result<i64> {
    let m = &detail.summary;
    let now = now_millis();
    let existing: Option<i64> = conn
        .query_row(
            "SELECT id FROM manga WHERE source_id=?1 AND external_slug=?2",
            params![m.source_id, m.external_slug],
            |r| r.get(0),
        )
        .optional()?;

    let genres_json = serde_json::to_string(&m.genres)?;
    let manga_id = if let Some(id) = existing {
        conn.execute(
            "UPDATE manga SET source_url=?1, title=?2, alt_titles=?3,
               author=CASE WHEN ?4 != '' AND ?4 != 'Unknown' THEN ?4 ELSE author END,
               artist=CASE WHEN ?5 != '' THEN ?5 ELSE artist END,
               description=CASE WHEN ?6 != '' THEN ?6 ELSE description END,
               cover_url=CASE WHEN ?7 != '' THEN ?7 ELSE cover_url END,
               status=CASE WHEN ?8 != '' THEN ?8 ELSE status END,
               format=CASE WHEN ?9 != '' THEN ?9 ELSE format END,
               genres=CASE WHEN ?10 != '[]' THEN ?10 ELSE genres END,
               rating=CASE WHEN ?11 > 0 THEN ?11 ELSE rating END,
               latest_chapter_text=CASE WHEN ?12 != '' THEN ?12 ELSE latest_chapter_text END,
               latest_chapter_num=MAX(?13, latest_chapter_num),
               is_live_synced=CASE WHEN ?14 = 1 THEN 1 ELSE is_live_synced END,
               cached_at=?15, updated_at=?15
             WHERE id=?16",
            params![
                m.source_url, m.title, detail.alt_titles, m.author, detail.artist, m.description,
                m.cover_url, m.status, m.format, genres_json, m.rating, m.latest_chapter_text,
                m.latest_chapter_num, (detail.live_fetch_mode == "live") as i64, now, id
            ],
        )?;
        id
    } else {
        conn.execute(
            "INSERT INTO manga
             (source_id, external_slug, source_url, title, alt_titles, author, artist, description,
              cover_url, fallback_cover, status, format, genres, rating, latest_chapter_text, latest_chapter_num,
              is_live_synced, is_showcase, cached_at, updated_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,0,?18,?18)",
            params![
                m.source_id, m.external_slug, m.source_url, m.title, detail.alt_titles, m.author,
                detail.artist, m.description, m.cover_url, m.fallback_cover, m.status, m.format,
                genres_json, m.rating, m.latest_chapter_text, m.latest_chapter_num,
                (detail.live_fetch_mode == "live") as i64, now
            ],
        )?;
        conn.last_insert_rowid()
    };

    if !detail.chapters.is_empty() {
        for ch in &detail.chapters {
            conn.execute(
                "INSERT OR IGNORE INTO chapters
                 (manga_id, external_id, source_url, chapter_number, chapter_label, title, scanlator, published_text, published_at, page_count, is_read)
                 VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,0)",
                params![
                    manga_id, ch.external_id, ch.source_url, ch.chapter_number, ch.chapter_label,
                    ch.title, ch.scanlator, ch.published_text, now, ch.page_count
                ],
            )?;
        }
        crate::db::recalc_unread(conn, manga_id)?;
    }
    Ok(manga_id)
}

pub fn build_detail_from_db(conn: &Connection, manga_id: i64) -> Option<MangaDetail> {
    let row = conn
        .query_row(
            "SELECT id, source_id, external_slug, source_url, title, alt_titles, author, artist, description,
                    cover_url, fallback_cover, status, format, genres, rating, year,
                    latest_chapter_text, latest_chapter_num, is_live_synced, is_showcase, cached_at
             FROM manga WHERE id=?1",
            params![manga_id],
            |r| {
                Ok((
                    r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?, r.get::<_, String>(4)?, r.get::<_, String>(5)?,
                    r.get::<_, String>(6)?, r.get::<_, String>(7)?, r.get::<_, String>(8)?,
                    r.get::<_, String>(9)?, r.get::<_, String>(10)?, r.get::<_, String>(11)?,
                    r.get::<_, String>(12)?, r.get::<_, String>(13)?, r.get::<_, f64>(14)?,
                    r.get::<_, Option<i64>>(15)?, r.get::<_, String>(16)?, r.get::<_, f64>(17)?,
                    r.get::<_, i64>(18)?, r.get::<_, i64>(19)?, r.get::<_, i64>(20)?,
                ))
            },
        )
        .optional()
        .ok()
        .flatten()?;

    let (
        id, source_id, slug, source_url, title, alt_titles, author, artist, description,
        cover_url, fallback_cover, status, format, genres_json, rating, _year,
        latest_text, latest_num, live_synced, is_showcase, _cached_at,
    ) = row;

    // chapters with read/progress state
    let mut stmt = conn.prepare(
        "SELECT c.id, c.external_id, c.source_url, c.chapter_number, c.chapter_label, c.title, c.scanlator,
                c.published_text, c.page_count, c.is_read,
                p.page_index, p.total_pages, p.completed
         FROM chapters c
         LEFT JOIN reading_progress p ON p.chapter_id = c.id
         WHERE c.manga_id=?1 ORDER BY c.chapter_number DESC, c.id DESC",
    ).ok()?;
    let ch_iter = stmt.query_map(params![manga_id], |r| {
        Ok(ChapterInfo {
            id: Some(r.get(0)?),
            external_id: r.get(1)?,
            source_url: r.get(2)?,
            chapter_number: r.get(3)?,
            chapter_label: r.get(4)?,
            title: r.get(5)?,
            scanlator: r.get(6)?,
            published_text: r.get(7)?,
            page_count: r.get(8)?,
            is_read: r.get::<_, i64>(9)? == 1,
            page_index: r.get(10)?,
            total_pages: r.get(11)?,
            completed: r.get::<_, Option<i64>>(12)?.map(|v| v == 1).unwrap_or(false),
        })
    }).ok()?;
    let chapters: Vec<ChapterInfo> = ch_iter.filter_map(|r| r.ok()).collect();

    let lib: Option<(String, i64)> = conn
        .query_row(
            "SELECT reading_status, unread_count FROM library_items WHERE manga_id=?1",
            params![manga_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .ok()
        .flatten();

    Some(MangaDetail {
        summary: MangaSummary {
            id: Some(id),
            source_id: source_id.clone(),
            external_slug: slug.clone(),
            source_url,
            title,
            cover_url,
            fallback_cover: if fallback_cover.is_empty() { pick_fallback_cover(&slug).to_string() } else { fallback_cover },
            author,
            status,
            format,
            genres: serde_json::from_str(&genres_json).unwrap_or_default(),
            rating,
            latest_chapter_text: chapters.first().map(|c| c.chapter_label.clone()).unwrap_or(latest_text),
            latest_chapter_num: chapters.first().map(|c| c.chapter_number).unwrap_or(latest_num),
            description,
            is_live: live_synced == 1,
            in_library: lib.is_some(),
            reading_status: lib.as_ref().map(|l| l.0.clone()),
            unread_count: lib.as_ref().map(|l| l.1).unwrap_or(0),
            ..Default::default()
        },
        alt_titles,
        artist,
        chapters,
        live_fetch_mode: if live_synced == 1 { "live".into() } else { "cached".into() },
        live_message: if is_showcase == 1 && source_id == "mangahub" {
            Some("Offline-ready curated MangaHub archive with built-in ink pages".into())
        } else {
            None
        },
    })
}

pub async fn get_detail(
    conn: &Arc<Mutex<Connection>>,
    http: &reqwest::Client,
    source_id: &str,
    slug: &str,
    force_refresh: bool,
) -> Option<MangaDetail> {
    let src = {
        let db = conn.lock().unwrap();
        get_source(&db, source_id)?
    };

    let existing_row: Option<(i64, i64, i64, i64)> = {
        let db = conn.lock().unwrap();
        db.query_row(
            "SELECT id, is_showcase, is_live_synced, cached_at FROM manga WHERE source_id=?1 AND external_slug=?2",
            params![source_id, slug],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .optional()
        .ok()
        .flatten()
    };

    let fresh = existing_row
        .map(|(_, showcase, live_synced, cached_at)| {
            !force_refresh
                && (showcase == 1
                    || (live_synced == 1 && now_millis() - cached_at < 30 * 60 * 1000))
        })
        .unwrap_or(false);

    if fresh {
        if let Some(id) = existing_row.map(|r| r.0) {
            let db = conn.lock().unwrap();
            return build_detail_from_db(&db, id);
        }
    }

    // live fetch
    let live: Option<MangaDetail> = match source_id {
        "mangakatana" => {
            let url = mangakatana::detail_url(&src, slug);
            let res = fetch_text(http, &url, &src.referer_url, src.custom_cookie.as_deref(), 9000).await;
            if res.ok {
                mangakatana::parse_detail(&res.text, slug, &src.base_url)
            } else {
                None
            }
        }
        "mangageko" => {
            let detail_url = mangageko::detail_url(&src, slug);
            let ch_url = mangageko::all_chapters_url(&src, slug);
            let http2 = http.clone();
            let src2 = src.clone();
            let d_fut = fetch_text(http, &detail_url, &src.referer_url, src.custom_cookie.as_deref(), 9000);
            let c_fut = async move {
                fetch_text(&http2, &ch_url, &src2.referer_url, src2.custom_cookie.as_deref(), 9500).await
            };
            let (d_res, c_res) = tokio::join!(d_fut, c_fut);
            if d_res.ok {
                mangageko::parse_detail(&d_res.text, &c_res.text, slug, &src.base_url)
            } else {
                None
            }
        }
        _ => {
            if !mangahub::has_credentials(&src) {
                None
            } else {
                let gql = mangahub::detail_query(slug);
                let res = graphql_post(http, &src, &gql).await;
                if res.ok {
                    serde_json::from_str::<Value>(&res.text)
                        .ok()
                        .and_then(|v| mangahub::parse_detail(&v["data"], slug, &src.base_url))
                } else {
                    None
                }
            }
        }
    };

    match live {
        Some(detail) => {
            let db = conn.lock().unwrap();
            let id = persist_detail(&db, &detail).ok()?;
            let mut built = build_detail_from_db(&db, id)?;
            built.live_fetch_mode = "live".into();
            Some(built)
        }
        None => {
            if let Some((id, _, live_synced, _)) = existing_row {
                let db = conn.lock().unwrap();
                let mut built = build_detail_from_db(&db, id)?;
                if live_synced == 0 && built.live_message.is_none() {
                    built.live_fetch_mode = if built.summary.is_live { "live".into() } else { "cached".into() };
                }
                Some(built)
            } else {
                None
            }
        }
    }
}

// ------------------------------ chapter pages ------------------------------

pub struct PagesResult {
    pub pages: Vec<String>,
    pub mode: String,
    pub note: Option<String>,
    pub prev_chapter: Option<ChapterInfo>,
    pub next_chapter: Option<ChapterInfo>,
    pub current: Option<ChapterInfo>,
    pub saved_page_index: i64,
}

pub async fn get_pages(
    conn: &Arc<Mutex<Connection>>,
    http: &reqwest::Client,
    source_id: &str,
    slug: &str,
    chapter_ext_id: &str,
    force_refresh: bool,
) -> Option<PagesResult> {
    let detail = get_detail(conn, http, source_id, slug, false).await?;
    let src = {
        let db = conn.lock().unwrap();
        get_source(&db, source_id)?
    };
    let manga_id = detail.summary.id?;

    let idx = detail.chapters.iter().position(|c| c.external_id == chapter_ext_id);
    let current = idx.map(|i| detail.chapters[i].clone());
    let next_ch = idx.and_then(|i| if i > 0 { Some(detail.chapters[i - 1].clone()) } else { None });
    let prev_ch = idx.and_then(|i| detail.chapters.get(i + 1).cloned());

    let saved_page_index = current.as_ref().and_then(|c| c.page_index).unwrap_or(0);

    // ensure chapter row exists
    let ch_row: Option<(i64, Option<String>, i64)> = {
        let db = conn.lock().unwrap();
        let row: Option<(i64, Option<String>, i64)> = db
            .query_row(
                "SELECT id, pages_cache, page_count FROM chapters WHERE manga_id=?1 AND external_id=?2",
                params![manga_id, chapter_ext_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()
            .ok()
            .flatten();
        match row {
            Some(r) => Some(r),
            None => {
                let _ = db.execute(
                    "INSERT OR IGNORE INTO chapters (manga_id, external_id, source_url, chapter_number, chapter_label, title, scanlator, published_at)
                     VALUES (?1,?2,?3,0,?4,?4,?5,?6)",
                    params![
                        manga_id,
                        chapter_ext_id,
                        format!("{}/{}", src.base_url.trim_end_matches('/'), chapter_ext_id),
                        chapter_ext_id,
                        src.name,
                        now_millis()
                    ],
                );
                db.query_row(
                    "SELECT id, pages_cache, page_count FROM chapters WHERE manga_id=?1 AND external_id=?2",
                    params![manga_id, chapter_ext_id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )
                .optional()
                .ok()
                .flatten()
            }
        }
    };

    // showcase / built-in local ink pages: serve instantly
    if !force_refresh {
        if let Some((_, Some(cache), _)) = &ch_row {
            if let Ok(cached) = serde_json::from_str::<Vec<String>>(cache) {
                if cached.first().map(|s| s.starts_with("/images/")).unwrap_or(false) && !cached.is_empty() {
                    return Some(PagesResult {
                        pages: cached,
                        mode: "cached".into(),
                        note: Some("High-res built-in monochrome manga ink pages".into()),
                        prev_chapter: prev_ch,
                        next_chapter: next_ch,
                        current,
                        saved_page_index,
                    });
                }
            }
        }
    }

    let mut live_pages: Vec<String> = Vec::new();
    let mut error_note: Option<String> = None;

    match source_id {
        "mangakatana" => {
            let url = mangakatana::chapter_url(&src, slug, chapter_ext_id);
            let referer = mangakatana::detail_url(&src, slug);
            let res = fetch_text(http, &url, &referer, src.custom_cookie.as_deref(), 9500).await;
            if res.ok {
                live_pages = mangakatana::extract_pages(&res.text);
                if live_pages.is_empty() {
                    error_note = Some("No chapter images found in MangaKatana script".into());
                }
            } else {
                error_note = res.error.or(Some(format!("HTTP {}", res.status)));
            }
        }
        "mangageko" => {
            let url = mangageko::reader_url(&src, chapter_ext_id);
            let res = fetch_text(http, &url, &src.referer_url, src.custom_cookie.as_deref(), 9500).await;
            if res.ok {
                live_pages = mangageko::extract_pages(&res.text, &src.base_url);
                if live_pages.is_empty() {
                    error_note = Some("No chapter images parsed on MangaGeko reader page".into());
                }
            } else {
                error_note = res.error.or(Some(format!("HTTP {}", res.status)));
            }
        }
        _ => {
            if mangahub::has_credentials(&src) {
                let gql = mangahub::chapter_query(slug, chapter_ext_id);
                let res = graphql_post(http, &src, &gql).await;
                if res.ok {
                    match serde_json::from_str::<Value>(&res.text)
                        .ok()
                        .map(|v| mangahub::parse_pages(&v["data"]))
                    {
                        Some(Ok(p)) => live_pages = p,
                        Some(Err(e)) => error_note = Some(e.to_string()),
                        None => error_note = Some("Invalid MangaHub GraphQL response".into()),
                    }
                } else {
                    error_note = res.error.or(Some(format!("HTTP {}", res.status)));
                }
            } else {
                error_note = Some("Indexed MangaHub cache active".into());
            }
        }
    }

    if !live_pages.is_empty() {
        if let Some((ch_id, _, _)) = &ch_row {
            let db = conn.lock().unwrap();
            // MangaKatana token URLs expire — never cache them
            let cache_json = if source_id == "mangakatana" {
                None
            } else {
                serde_json::to_string(&live_pages).ok()
            };
            let _ = db.execute(
                "UPDATE chapters SET page_count=?1, pages_cache=?2 WHERE id=?3",
                params![live_pages.len() as i64, cache_json, ch_id],
            );
        }
        let mut cur = current;
        if let Some(c) = &mut cur {
            c.page_count = live_pages.len() as i64;
        }
        return Some(PagesResult {
            pages: live_pages,
            mode: "live".into(),
            note: None,
            prev_chapter: prev_ch,
            next_chapter: next_ch,
            current: cur,
            saved_page_index,
        });
    }

    // cached fallback
    if let Some((_, Some(cache), _)) = &ch_row {
        if let Ok(cached) = serde_json::from_str::<Vec<String>>(cache) {
            if !cached.is_empty() {
                return Some(PagesResult {
                    pages: cached,
                    mode: "cached".into(),
                    note: error_note,
                    prev_chapter: prev_ch,
                    next_chapter: next_ch,
                    current,
                    saved_page_index,
                });
            }
        }
    }

    // final offline fallback: built-in ink pages
    Some(PagesResult {
        pages: SHOWCASE_INK_PAGES.iter().map(|s| s.to_string()).collect(),
        mode: "fallback".into(),
        note: Some(error_note.unwrap_or_else(|| "Live source temporarily unavailable — showing fallback ink preview".into())),
        prev_chapter: prev_ch,
        next_chapter: next_ch,
        current: current.or(Some(ChapterInfo {
            external_id: chapter_ext_id.into(),
            source_url: detail.summary.source_url.clone(),
            chapter_number: 1.0,
            chapter_label: chapter_ext_id.into(),
            scanlator: src.name.clone(),
            page_count: 6,
            ..Default::default()
        })),
        saved_page_index,
    })
}

// ------------------------------ ping ------------------------------

pub async fn ping_source(http: &reqwest::Client, src: &SourceConfig) -> (String, i64, String) {
    match src.id.as_str() {
        "mangahub" => {
            let res = graphql_post(http, src, mangahub::ping_query()).await;
            if res.ok {
                if let Ok(v) = serde_json::from_str::<Value>(&res.text) {
                    if v.pointer("/data/latestPopular").is_some() {
                        return ("online".into(), res.latency_ms, "Live GraphQL API authenticated".into());
                    }
                }
            }
            (
                "cached".into(),
                res.latency_ms,
                if src.auth_token.as_ref().map(|t| !t.is_empty()).unwrap_or(false) {
                    "Token rejected — falling back to indexed catalog".into()
                } else {
                    "Cloudflare / API gate active — serving indexed catalog (add x-mhub-access token for live GraphQL)".into()
                },
            )
        }
        "mangageko" => {
            let url = format!("{}/jumbo/manga/", src.base_url.trim_end_matches('/'));
            let res = fetch_text(http, &url, &src.referer_url, src.custom_cookie.as_deref(), 6500).await;
            if res.ok {
                ("online".into(), res.latency_ms, format!("HTTP {} — Live HTML ready", res.status))
            } else if res.status == 403 || res.status == 503 {
                ("degraded".into(), res.latency_ms, format!("HTTP {} — Challenge active", res.status))
            } else {
                ("offline".into(), res.latency_ms, res.error.unwrap_or_else(|| format!("HTTP {}", res.status)))
            }
        }
        _ => {
            let res = fetch_text(http, &src.base_url, &src.referer_url, src.custom_cookie.as_deref(), 6500).await;
            if res.ok {
                ("online".into(), res.latency_ms, format!("HTTP {} — Live HTML ready", res.status))
            } else if res.status == 403 || res.status == 503 {
                ("degraded".into(), res.latency_ms, format!("HTTP {} — Rate-limited or challenge active", res.status))
            } else {
                ("offline".into(), res.latency_ms, res.error.unwrap_or_else(|| format!("HTTP {}", res.status)))
            }
        }
    }
}
