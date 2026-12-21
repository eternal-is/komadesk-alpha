use crate::db;
use crate::models::{now_millis, MangaSummary};
use crate::sources::{self, SOURCE_IDS};
use crate::util::{detect_image_mime, is_allowed_proxy_url, DESKTOP_UA};
use axum::{
    body::Body,
    extract::{Path, Query, State},
    http::{header, HeaderMap, StatusCode},
    response::{Html, IntoResponse, Response},
    Json,
};
use once_cell::sync::Lazy;
use rusqlite::{params, OptionalExtension};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};

pub struct AppState {
    pub db: Arc<Mutex<rusqlite::Connection>>,
    pub http: reqwest::Client,
}

static FEED_CACHE: Lazy<Mutex<HashMap<String, (i64, Value)>>> =
    Lazy::new(|| Mutex::new(HashMap::new()));

fn bad(msg: &str) -> (StatusCode, Json<Value>) {
    (StatusCode::BAD_REQUEST, Json(json!({ "error": msg })))
}

fn server_err(msg: &str) -> (StatusCode, Json<Value>) {
    (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "error": msg })))
}

// ------------------------------ health ------------------------------

pub async fn health(State(st): State<Arc<AppState>>) -> Json<Value> {
    let ok = {
        let db = st.db.lock().unwrap();
        db.query_row("SELECT 1", [], |_| Ok(())).is_ok()
    };
    Json(json!({ "ok": ok }))
}

// ------------------------------ sources ------------------------------

pub async fn get_sources(
    State(st): State<Arc<AppState>>,
    Query(q): Query<HashMap<String, String>>,
) -> Json<Value> {
    if q.get("ping").map(|v| v == "true").unwrap_or(false) {
        let srcs = {
            let db = st.db.lock().unwrap();
            sources::all_sources(&db)
        };
        let mut handles = Vec::new();
        for src in srcs {
            let http = st.http.clone();
            let db_arc = st.db.clone();
            handles.push(tokio::spawn(async move {
                let (status, latency, note) = sources::ping_source(&http, &src).await;
                let db = db_arc.lock().unwrap();
                sources::update_source_status(&db, &src.id, &status, latency, &note);
            }));
        }
        for h in handles {
            let _ = h.await;
        }
    }
    let db = st.db.lock().unwrap();
    let mut srcs = sources::all_sources(&db);
    let order = ["mangahub", "mangageko", "mangakatana"];
    srcs.sort_by_key(|s| order.iter().position(|o| *o == s.id).unwrap_or(99));
    Json(json!({ "sources": srcs }))
}

pub async fn patch_source(State(st): State<Arc<AppState>>, Json(body): Json<Value>) -> impl IntoResponse {
    let id = body.get("id").and_then(|v| v.as_str()).unwrap_or("");
    if !SOURCE_IDS.contains(&id) {
        return bad("Invalid source id").into_response();
    }
    let db = st.db.lock().unwrap();
    if let Some(enabled) = body.get("enabled").and_then(|v| v.as_bool()) {
        let _ = db.execute("UPDATE sources SET enabled=?1 WHERE id=?2", params![enabled as i64, id]);
    }
    if let Some(v) = body.get("baseUrl").and_then(|v| v.as_str()) {
        if reqwest::Url::parse(v).is_err() {
            return bad("Invalid baseUrl").into_response();
        }
        let _ = db.execute("UPDATE sources SET base_url=?1 WHERE id=?2", params![v.trim_end_matches('/'), id]);
    }
    if let Some(v) = body.get("refererUrl").and_then(|v| v.as_str()) {
        if reqwest::Url::parse(v).is_err() {
            return bad("Invalid refererUrl").into_response();
        }
        let _ = db.execute("UPDATE sources SET referer_url=?1 WHERE id=?2", params![v, id]);
    }
    if body.get("apiUrl").is_some() {
        let v = body.get("apiUrl").and_then(|v| v.as_str()).map(|s| s.to_string());
        let _ = db.execute("UPDATE sources SET api_url=?1 WHERE id=?2", params![v, id]);
    }
    if body.get("authToken").is_some() {
        let v = body.get("authToken").and_then(|v| v.as_str()).map(|s| s.trim().to_string());
        let _ = db.execute("UPDATE sources SET auth_token=?1 WHERE id=?2", params![v, id]);
    }
    if body.get("customCookie").is_some() {
        let v = body.get("customCookie").and_then(|v| v.as_str()).map(|s| s.trim().to_string());
        let _ = db.execute("UPDATE sources SET custom_cookie=?1 WHERE id=?2", params![v, id]);
    }
    match sources::get_source(&db, id) {
        Some(src) => Json(json!({ "source": src })).into_response(),
        None => (StatusCode::NOT_FOUND, Json(json!({ "error": "Source not found" }))).into_response(),
    }
}

// ------------------------------ browse ------------------------------

pub async fn browse(
    State(st): State<Arc<AppState>>,
    Query(q): Query<HashMap<String, String>>,
) -> Json<Value> {
    let raw_source = q.get("source").cloned().unwrap_or_else(|| "all".into()).to_lowercase();
    let source = if raw_source == "mangakakatana" { "mangakatana".to_string() } else { raw_source };
    let source = if source == "all" || SOURCE_IDS.contains(&source.as_str()) { source } else { "all".to_string() };
    let mode = q.get("mode").cloned().unwrap_or_else(|| "popular".into());
    let mode = if mode == "latest" { "latest" } else { "popular" };
    let page: u32 = q.get("page").and_then(|v| v.parse().ok()).unwrap_or(1).clamp(1, 50);
    let genre = q.get("genre").cloned().unwrap_or_else(|| "all".into());
    let query = q.get("q").cloned().unwrap_or_default();
    let refresh = q.get("refresh").map(|v| v == "1" || v == "true").unwrap_or(false);

    let cache_key = format!("{}|{}|{}|{}|{}", source, mode, page, genre, query.to_lowercase());
    if !refresh {
        if let Some((exp, payload)) = FEED_CACHE.lock().unwrap().get(&cache_key) {
            if *exp > now_millis() {
                let mut payload = payload.clone();
                // refresh library flags on cached payloads (payload is already camelCase)
                let lookup_flags = {
                    let db = st.db.lock().unwrap();
                    let mut map = HashMap::new();
                    if let Ok(mut stmt) = db.prepare(
                        "SELECT m.source_id, m.external_slug, l.reading_status, l.unread_count FROM library_items l JOIN manga m ON m.id=l.manga_id",
                    ) {
                        if let Ok(rows) = stmt.query_map([], |r| {
                            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, i64>(3)?))
                        }) {
                            for r in rows.flatten() {
                                map.insert(format!("{}:{}", r.0, r.1), (r.2, r.3));
                            }
                        }
                    }
                    map
                };
                if let Some(items) = payload.get_mut("items").and_then(|v| v.as_array_mut()) {
                    for item in items.iter_mut() {
                        let key = format!(
                            "{}:{}",
                            item.get("sourceId").and_then(|v| v.as_str()).unwrap_or(""),
                            item.get("externalSlug").and_then(|v| v.as_str()).unwrap_or("")
                        );
                        if let Some((status, unread)) = lookup_flags.get(&key) {
                            item["inLibrary"] = json!(true);
                            item["readingStatus"] = json!(status);
                            item["unreadCount"] = json!(unread);
                        }
                    }
                }
                return Json(payload);
            }
        }
    }

    let result = sources::browse_sources(&st.db, &st.http, &source, mode, page, &genre, &query).await;
    // Serialize in camelCase to match the UI contract
    let result = camelize(result);
    let ttl = if query.trim().is_empty() { 120_000 } else { 60_000 };
    FEED_CACHE.lock().unwrap().insert(cache_key, (now_millis() + ttl, result.clone()));
    Json(result)
}

/// Convert snake_case JSON keys to camelCase recursively (top level for items).
fn camelize(v: Value) -> Value {
    fn key(k: &str) -> String {
        let mut out = String::new();
        let mut upper = false;
        for c in k.chars() {
            if c == '_' {
                upper = true;
            } else if upper {
                out.extend(c.to_uppercase());
                upper = false;
            } else {
                out.push(c);
            }
        }
        out
    }
    match v {
        Value::Object(map) => Value::Object(map.into_iter().map(|(k, v)| (key(&k), camelize(v))).collect()),
        Value::Array(arr) => Value::Array(arr.into_iter().map(camelize).collect()),
        other => other,
    }
}

// ------------------------------ manga detail ------------------------------

pub async fn manga_detail(
    State(st): State<Arc<AppState>>,
    Path((source, slug)): Path<(String, String)>,
    Query(q): Query<HashMap<String, String>>,
) -> Response {
    let source = if source == "mangakakatana" { "mangakatana".to_string() } else { source };
    if !SOURCE_IDS.contains(&source.as_str()) {
        return bad("Invalid manga source").into_response();
    }
    let refresh = q.get("refresh").map(|v| v == "1").unwrap_or(false);
    let want_alt = q.get("alternatives").map(|v| v == "1").unwrap_or(false);

    let detail = sources::get_detail(&st.db, &st.http, &source, &slug, refresh).await;
    match detail {
        Some(d) => {
            let detail_json = camelize(json!(d));
            if want_alt {
                let title = d.summary.title.split(':').next().unwrap_or("").trim().chars().take(50).collect::<String>();
                let mut alternatives: Vec<Value> = Vec::new();
                for other in SOURCE_IDS.iter().filter(|s| **s != source) {
                    let res = sources::browse_sources(&st.db, &st.http, other, "popular", 1, "all", &title).await;
                    if let Some(items) = res.get("items").and_then(|v| v.as_array()) {
                        for it in items.iter().take(4) {
                            alternatives.push(camelize(it.clone()));
                        }
                    }
                }
                return Json(json!({ "detail": detail_json, "alternatives": alternatives })).into_response();
            }
            Json(json!({ "detail": detail_json })).into_response()
        }
        None => (StatusCode::NOT_FOUND, Json(json!({ "error": "Manga not found or could not be fetched from source" }))).into_response(),
    }
}

// ------------------------------ chapter pages ------------------------------

pub async fn chapter_pages(
    State(st): State<Arc<AppState>>,
    Path((source, slug, chapter_id)): Path<(String, String, String)>,
    Query(q): Query<HashMap<String, String>>,
) -> Response {
    let source = if source == "mangakakatana" { "mangakatana".to_string() } else { source };
    if !SOURCE_IDS.contains(&source.as_str()) {
        return bad("Invalid manga source").into_response();
    }
    let refresh = q.get("refresh").map(|v| v == "1").unwrap_or(false);

    let detail = match sources::get_detail(&st.db, &st.http, &source, &slug, false).await {
        Some(d) => d,
        None => return (StatusCode::NOT_FOUND, Json(json!({ "error": "Series or chapter not found" }))).into_response(),
    };

    let result = match sources::get_pages(&st.db, &st.http, &source, &slug, &chapter_id, refresh).await {
        Some(r) => r,
        None => return (StatusCode::NOT_FOUND, Json(json!({ "error": "Series or chapter not found" }))).into_response(),
    };

    let settings = {
        let db = st.db.lock().unwrap();
        read_settings(&db)
    };

    let pages: Vec<Value> = result
        .pages
        .iter()
        .enumerate()
        .map(|(i, url)| {
            let proxied = if url.starts_with("/images/") || url.starts_with("/api/proxy/image") {
                url.clone()
            } else {
                format!("/api/proxy/image?source={}&url={}", source, urlencoding::encode(url))
            };
            json!({ "index": i, "rawUrl": url, "url": proxied })
        })
        .collect();

    let series_overrides = {
        let db = st.db.lock().unwrap();
        detail.summary.id.and_then(|mid| {
            db.query_row(
                "SELECT id, preferred_mode, preferred_direction, preferred_fit FROM library_items WHERE manga_id=?1",
                params![mid],
                |r| Ok((r.get::<_, i64>(0)?, r.get::<_, Option<String>>(1)?, r.get::<_, Option<String>>(2)?, r.get::<_, Option<String>>(3)?)),
            )
            .optional()
            .ok()
            .flatten()
            .map(|(id, m, d, f)| json!({ "libraryItemId": id, "preferredMode": m, "preferredDirection": d, "preferredFit": f }))
        })
    };

    Json(json!({
        "pages": pages,
        "mode": result.mode,
        "note": result.note,
        "chapter": result.current.map(|c| camelize(json!(c))),
        "prevChapter": result.prev_chapter.map(|c| camelize(json!(c))),
        "nextChapter": result.next_chapter.map(|c| camelize(json!(c))),
        "allChapters": detail.chapters.iter().map(|c| camelize(json!(c))).collect::<Vec<_>>(),
        "manga": camelize(json!(detail.summary)),
        "savedPageIndex": result.saved_page_index,
        "settings": settings,
        "seriesOverrides": series_overrides,
    }))
    .into_response()
}

// ------------------------------ image proxy ------------------------------

pub async fn proxy_image(
    State(st): State<Arc<AppState>>,
    Query(q): Query<HashMap<String, String>>,
) -> Response {
    let raw_url = q.get("url").cloned().unwrap_or_default();
    let source = q.get("source").cloned().unwrap_or_else(|| "mangakatana".into());
    if raw_url.is_empty() {
        return (StatusCode::BAD_REQUEST, "Missing url parameter").into_response();
    }
    let parsed = match is_allowed_proxy_url(&raw_url) {
        Some(u) => u,
        None => return (StatusCode::FORBIDDEN, "Image host not allowed by proxy policy").into_response(),
    };
    let referer = {
        let db = st.db.lock().unwrap();
        sources::get_source(&db, &source)
            .map(|s| s.referer_url)
            .unwrap_or_else(|| "https://mangakatana.com/".into())
    };

    let resp = st
        .http
        .get(parsed.as_str())
        .header("User-Agent", DESKTOP_UA)
        .header("Referer", referer)
        .header("Accept", "image/avif,image/webp,image/apng,image/*,*/*;q=0.8")
        .header("Accept-Language", "en-US,en;q=0.9")
        .timeout(std::time::Duration::from_millis(14000))
        .send()
        .await;

    let resp = match resp {
        Ok(r) => r,
        Err(e) => return (StatusCode::GATEWAY_TIMEOUT, e.to_string()).into_response(),
    };
    if !resp.status().is_success() {
        let code = if resp.status().as_u16() == 404 { StatusCode::NOT_FOUND } else { StatusCode::BAD_GATEWAY };
        return (code, format!("Upstream image error: {}", resp.status())).into_response();
    }
    let header_type = resp
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());
    let bytes = match resp.bytes().await {
        Ok(b) => b,
        Err(e) => return (StatusCode::BAD_GATEWAY, e.to_string()).into_response(),
    };
    if bytes.is_empty() {
        return (StatusCode::BAD_GATEWAY, "Empty image payload").into_response();
    }
    if bytes.len() > 20 * 1024 * 1024 {
        return (StatusCode::PAYLOAD_TOO_LARGE, "Image exceeds 20MB proxy limit").into_response();
    }
    if header_type.as_deref().map(|h| h.contains("text/html")).unwrap_or(false) && bytes.first() == Some(&0x3C) {
        return (StatusCode::BAD_GATEWAY, "Upstream returned HTML instead of image").into_response();
    }
    let mime = detect_image_mime(&bytes, &raw_url, header_type.as_deref());

    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, mime)
        .header(header::CACHE_CONTROL, "public, max-age=86400, stale-while-revalidate=604800")
        .header("x-content-type-options", "nosniff")
        .header("x-proxy-source", source)
        .body(Body::from(bytes.to_vec()))
        .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
}

// ------------------------------ library ------------------------------

fn library_query_json(db: &rusqlite::Connection, q: &HashMap<String, String>) -> Value {
    let status_filter = q.get("status").cloned().unwrap_or_else(|| "all".into());
    let source_filter = q.get("source").cloned().unwrap_or_else(|| "all".into());
    let category_filter = q.get("category").cloned().unwrap_or_else(|| "all".into());
    let sort = q.get("sort").cloned().unwrap_or_else(|| "last_read".into());
    let search = q.get("q").cloned().unwrap_or_default().to_lowercase();

    let mut stmt = match db.prepare(
        "SELECT l.id, l.manga_id, l.reading_status, l.category, l.favorite, l.unread_count, l.total_chapters,
                l.preferred_mode, l.preferred_direction, l.preferred_fit, l.added_at, l.last_read_at, l.last_checked_at,
                m.source_id, m.external_slug, m.source_url, m.title, m.author, m.cover_url, m.fallback_cover,
                m.status, m.format, m.genres, m.rating, m.latest_chapter_text, m.latest_chapter_num
         FROM library_items l JOIN manga m ON m.id = l.manga_id
         ORDER BY COALESCE(l.last_read_at, 0) DESC, l.added_at DESC",
    ) {
        Ok(s) => s,
        Err(_) => return json!({ "items": [], "statusCounts": {}, "categories": [], "totalUnread": 0 }),
    };

    let rows: Vec<Value> = stmt
        .query_map([], |r| {
            let manga_id: i64 = r.get(1)?;
            let last_progress: Option<Value> = db
                .query_row(
                    "SELECT c.external_id, c.chapter_label, c.title, p.page_index, p.total_pages, p.updated_at
                     FROM reading_progress p JOIN chapters c ON c.id = p.chapter_id
                     WHERE p.manga_id=?1 ORDER BY p.updated_at DESC LIMIT 1",
                    params![manga_id],
                    |r2| {
                        Ok(json!({
                            "chapterExternalId": r2.get::<_, String>(0)?,
                            "chapterLabel": r2.get::<_, String>(1)?,
                            "chapterTitle": r2.get::<_, String>(2)?,
                            "pageIndex": r2.get::<_, i64>(3)?,
                            "totalPages": r2.get::<_, i64>(4)?,
                            "updatedAt": r2.get::<_, i64>(5)?,
                        }))
                    },
                )
                .optional()
                .ok()
                .flatten();
            let genres_json: String = r.get(22)?;
            Ok(json!({
                "id": r.get::<_, i64>(0)?,
                "mangaId": manga_id,
                "readingStatus": r.get::<_, String>(2)?,
                "category": r.get::<_, String>(3)?,
                "favorite": r.get::<_, i64>(4)? == 1,
                "unreadCount": r.get::<_, i64>(5)?,
                "totalChapters": r.get::<_, i64>(6)?,
                "preferredMode": r.get::<_, Option<String>>(7)?,
                "preferredDirection": r.get::<_, Option<String>>(8)?,
                "preferredFit": r.get::<_, Option<String>>(9)?,
                "addedAt": r.get::<_, i64>(10)?,
                "lastReadAt": r.get::<_, Option<i64>>(11)?,
                "lastCheckedAt": r.get::<_, Option<i64>>(12)?,
                "manga": {
                    "id": manga_id,
                    "sourceId": r.get::<_, String>(13)?,
                    "externalSlug": r.get::<_, String>(14)?,
                    "sourceUrl": r.get::<_, String>(15)?,
                    "title": r.get::<_, String>(16)?,
                    "author": r.get::<_, String>(17)?,
                    "coverUrl": r.get::<_, String>(18)?,
                    "fallbackCover": r.get::<_, String>(19)?,
                    "status": r.get::<_, String>(20)?,
                    "format": r.get::<_, String>(21)?,
                    "genres": serde_json::from_str::<Vec<String>>(&genres_json).unwrap_or_default(),
                    "rating": r.get::<_, f64>(23)?,
                    "latestChapterText": r.get::<_, String>(24)?,
                    "latestChapterNum": r.get::<_, f64>(25)?,
                },
                "lastProgress": last_progress,
            }))
        })
        .map(|iter| iter.filter_map(|r| r.ok()).collect())
        .unwrap_or_default();

    let mut status_counts = serde_json::Map::new();
    status_counts.insert("all".into(), json!(rows.len()));
    let mut categories: Vec<String> = Vec::new();
    let mut total_unread: i64 = 0;
    for item in &rows {
        let st = item.get("readingStatus").and_then(|v| v.as_str()).unwrap_or("reading");
        let cur = status_counts.get(st).and_then(|v| v.as_i64()).unwrap_or(0);
        status_counts.insert(st.to_string(), json!(cur + 1));
        let cat = item.get("category").and_then(|v| v.as_str()).unwrap_or("").to_string();
        if !cat.is_empty() && !categories.contains(&cat) {
            categories.push(cat);
        }
        total_unread += item.get("unreadCount").and_then(|v| v.as_i64()).unwrap_or(0);
    }
    categories.sort();

    let mut items: Vec<Value> = rows
        .into_iter()
        .filter(|i| status_filter == "all" || i.get("readingStatus").and_then(|v| v.as_str()) == Some(status_filter.as_str()))
        .filter(|i| source_filter == "all" || i.pointer("/manga/sourceId").and_then(|v| v.as_str()) == Some(source_filter.as_str()))
        .filter(|i| category_filter == "all" || i.get("category").and_then(|v| v.as_str()) == Some(category_filter.as_str()))
        .filter(|i| {
            if search.is_empty() {
                return true;
            }
            let title = i.pointer("/manga/title").and_then(|v| v.as_str()).unwrap_or("").to_lowercase();
            let author = i.pointer("/manga/author").and_then(|v| v.as_str()).unwrap_or("").to_lowercase();
            let cat = i.get("category").and_then(|v| v.as_str()).unwrap_or("").to_lowercase();
            title.contains(&search) || author.contains(&search) || cat.contains(&search)
        })
        .collect();

    match sort.as_str() {
        "title" => items.sort_by(|a, b| {
            a.pointer("/manga/title").and_then(|v| v.as_str()).unwrap_or("")
                .cmp(b.pointer("/manga/title").and_then(|v| v.as_str()).unwrap_or(""))
        }),
        "unread" => items.sort_by_key(|i| std::cmp::Reverse(i.get("unreadCount").and_then(|v| v.as_i64()).unwrap_or(0))),
        "added" => items.sort_by_key(|i| std::cmp::Reverse(i.get("addedAt").and_then(|v| v.as_i64()).unwrap_or(0))),
        _ => items.sort_by_key(|i| {
            std::cmp::Reverse((
                i.get("lastReadAt").and_then(|v| v.as_i64()).unwrap_or(0),
                i.get("addedAt").and_then(|v| v.as_i64()).unwrap_or(0),
            ))
        }),
    }

    json!({
        "items": items,
        "statusCounts": status_counts,
        "categories": categories,
        "totalUnread": total_unread,
    })
}

pub async fn get_library(State(st): State<Arc<AppState>>, Query(q): Query<HashMap<String, String>>) -> Json<Value> {
    let db = st.db.lock().unwrap();
    Json(library_query_json(&db, &q))
}

pub async fn post_library(State(st): State<Arc<AppState>>, Json(body): Json<Value>) -> Response {
    let source_id = body.get("sourceId").and_then(|v| v.as_str()).unwrap_or("");
    let slug = body.get("externalSlug").and_then(|v| v.as_str()).unwrap_or("");
    if !SOURCE_IDS.contains(&source_id) || slug.is_empty() {
        return bad("Invalid library item payload").into_response();
    }
    let reading_status = body
        .get("readingStatus")
        .and_then(|v| v.as_str())
        .filter(|s| ["reading", "plan_to_read", "completed", "on_hold", "dropped"].contains(s))
        .unwrap_or("reading")
        .to_string();
    let category = body
        .get("category")
        .and_then(|v| v.as_str())
        .filter(|c| !c.is_empty() && c.len() <= 60)
        .unwrap_or("Default")
        .to_string();
    let favorite = body.get("favorite").and_then(|v| v.as_bool());

    let manga_id: Option<i64> = {
        let db = st.db.lock().unwrap();
        db.query_row(
            "SELECT id FROM manga WHERE source_id=?1 AND external_slug=?2",
            params![source_id, slug],
            |r| r.get(0),
        )
        .optional()
        .ok()
        .flatten()
    };

    let manga_id = match manga_id {
        Some(id) => id,
        None => {
            // Insert quick stub if metadata provided, otherwise live-fetch detail
            if let Some(title) = body.get("title").and_then(|v| v.as_str()) {
                let db = st.db.lock().unwrap();
                let genres = body
                    .get("genres")
                    .and_then(|v| serde_json::to_string(v).ok())
                    .unwrap_or_else(|| "[]".into());
                let cover = body.get("coverUrl").and_then(|v| v.as_str()).unwrap_or("");
                let fallback = crate::util::pick_fallback_cover(slug);
                let now = now_millis();
                let _ = db.execute(
                    "INSERT OR IGNORE INTO manga
                     (source_id, external_slug, source_url, title, author, cover_url, fallback_cover, status, format, genres, latest_chapter_text, latest_chapter_num, cached_at, updated_at)
                     VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?13)",
                    params![
                        source_id, slug,
                        body.get("sourceUrl").and_then(|v| v.as_str()).unwrap_or(""),
                        title,
                        body.get("author").and_then(|v| v.as_str()).unwrap_or("Unknown"),
                        if cover.is_empty() { fallback } else { cover },
                        fallback,
                        body.get("status").and_then(|v| v.as_str()).unwrap_or("Ongoing"),
                        body.get("format").and_then(|v| v.as_str()).unwrap_or("Manga"),
                        genres,
                        body.get("latestChapterText").and_then(|v| v.as_str()).unwrap_or(""),
                        body.get("latestChapterNum").and_then(|v| v.as_f64()).unwrap_or(0.0),
                        now
                    ],
                );
                db.query_row(
                    "SELECT id FROM manga WHERE source_id=?1 AND external_slug=?2",
                    params![source_id, slug],
                    |r| r.get(0),
                )
                .optional()
                .ok()
                .flatten()
                .unwrap_or(0)
            } else {
                drop(st.db.lock());
                let detail = sources::get_detail(&st.db, &st.http, source_id, slug, false).await;
                detail.and_then(|d| d.summary.id).unwrap_or(0)
            }
        }
    };

    if manga_id == 0 {
        return (StatusCode::NOT_FOUND, Json(json!({ "error": "Could not locate manga to add to library" }))).into_response();
    }

    let now = now_millis();
    let (created, item) = {
        let db = st.db.lock().unwrap();
        let existing: Option<i64> = db
            .query_row("SELECT id FROM library_items WHERE manga_id=?1", params![manga_id], |r| r.get(0))
            .optional()
            .ok()
            .flatten();
        if let Some(lib_id) = existing {
            if let Some(rs) = body.get("readingStatus").and_then(|v| v.as_str()) {
                let _ = db.execute("UPDATE library_items SET reading_status=?1 WHERE id=?2", params![rs, lib_id]);
            }
            if body.get("category").is_some() {
                let _ = db.execute("UPDATE library_items SET category=?1 WHERE id=?2", params![category, lib_id]);
            }
            if let Some(f) = favorite {
                let _ = db.execute("UPDATE library_items SET favorite=?1 WHERE id=?2", params![f as i64, lib_id]);
            }
            let _ = db::recalc_unread(&db, manga_id);
            (false, lib_id)
        } else {
            let _ = db.execute(
                "INSERT INTO library_items (manga_id, reading_status, category, favorite, added_at, last_checked_at)
                 VALUES (?1,?2,?3,?4,?5,?5)",
                params![manga_id, reading_status, category, favorite.unwrap_or(false) as i64, now],
            );
            let lib_id = db.last_insert_rowid();
            let _ = db::recalc_unread(&db, manga_id);
            (true, lib_id)
        }
    };

    let item_json = {
        let db = st.db.lock().unwrap();
        db.query_row(
            "SELECT id, manga_id, reading_status, category, favorite, unread_count, total_chapters FROM library_items WHERE id=?1",
            params![item],
            |r| {
                Ok(json!({
                    "id": r.get::<_, i64>(0)?,
                    "mangaId": r.get::<_, i64>(1)?,
                    "readingStatus": r.get::<_, String>(2)?,
                    "category": r.get::<_, String>(3)?,
                    "favorite": r.get::<_, i64>(4)? == 1,
                    "unreadCount": r.get::<_, i64>(5)?,
                    "totalChapters": r.get::<_, i64>(6)?,
                }))
            },
        )
        .unwrap_or(json!({}))
    };

    let status = if created { StatusCode::CREATED } else { StatusCode::OK };
    (status, Json(json!({ "item": item_json }))).into_response()
}

pub async fn delete_library(State(st): State<Arc<AppState>>, Query(q): Query<HashMap<String, String>>) -> Response {
    let db = st.db.lock().unwrap();
    if let Some(mid) = q.get("mangaId").and_then(|v| v.parse::<i64>().ok()) {
        let _ = db.execute("DELETE FROM library_items WHERE manga_id=?1", params![mid]);
        return Json(json!({ "deleted": true })).into_response();
    }
    let source = q.get("source").cloned().unwrap_or_default();
    let slug = q.get("slug").cloned().unwrap_or_default();
    if SOURCE_IDS.contains(&source.as_str()) && !slug.is_empty() {
        let _ = db.execute(
            "DELETE FROM library_items WHERE manga_id IN (SELECT id FROM manga WHERE source_id=?1 AND external_slug=?2)",
            params![source, slug],
        );
        return Json(json!({ "deleted": true })).into_response();
    }
    bad("Provide mangaId or source & slug").into_response()
}

pub async fn patch_library_item(
    State(st): State<Arc<AppState>>,
    Path(id): Path<i64>,
    Json(body): Json<Value>,
) -> Response {
    let db = st.db.lock().unwrap();
    let exists: Option<i64> = db
        .query_row("SELECT id FROM library_items WHERE id=?1", params![id], |r| r.get(0))
        .optional()
        .ok()
        .flatten();
    if exists.is_none() {
        return (StatusCode::NOT_FOUND, Json(json!({ "error": "Library item not found" }))).into_response();
    }
    if let Some(rs) = body.get("readingStatus").and_then(|v| v.as_str()) {
        if !["reading", "plan_to_read", "completed", "on_hold", "dropped"].contains(&rs) {
            return bad("Invalid readingStatus").into_response();
        }
        let _ = db.execute("UPDATE library_items SET reading_status=?1 WHERE id=?2", params![rs, id]);
    }
    if let Some(c) = body.get("category").and_then(|v| v.as_str()) {
        let _ = db.execute("UPDATE library_items SET category=?1 WHERE id=?2", params![c, id]);
    }
    if let Some(f) = body.get("favorite").and_then(|v| v.as_bool()) {
        let _ = db.execute("UPDATE library_items SET favorite=?1 WHERE id=?2", params![f as i64, id]);
    }
    for (key, col) in [
        ("preferredMode", "preferred_mode"),
        ("preferredDirection", "preferred_direction"),
        ("preferredFit", "preferred_fit"),
    ] {
        if body.get(key).is_some() {
            let v = body.get(key).and_then(|v| v.as_str()).map(|s| s.to_string());
            let _ = db.execute(&format!("UPDATE library_items SET {}=?1 WHERE id=?2", col), params![v, id]);
        }
    }
    let item = db
        .query_row(
            "SELECT id, manga_id, reading_status, category, favorite, unread_count, total_chapters FROM library_items WHERE id=?1",
            params![id],
            |r| {
                Ok(json!({
                    "id": r.get::<_, i64>(0)?,
                    "mangaId": r.get::<_, i64>(1)?,
                    "readingStatus": r.get::<_, String>(2)?,
                    "category": r.get::<_, String>(3)?,
                    "favorite": r.get::<_, i64>(4)? == 1,
                    "unreadCount": r.get::<_, i64>(5)?,
                    "totalChapters": r.get::<_, i64>(6)?,
                }))
            },
        )
        .unwrap_or(json!({}));
    Json(json!({ "item": item })).into_response()
}

pub async fn delete_library_item(State(st): State<Arc<AppState>>, Path(id): Path<i64>) -> Response {
    let db = st.db.lock().unwrap();
    let changed = db.execute("DELETE FROM library_items WHERE id=?1", params![id]).unwrap_or(0);
    if changed == 0 {
        return (StatusCode::NOT_FOUND, Json(json!({ "error": "Library item not found" }))).into_response();
    }
    Json(json!({ "deleted": true, "id": id })).into_response()
}

pub async fn refresh_library(State(st): State<Arc<AppState>>) -> Response {
    let items: Vec<(i64, i64, String, String, String, i64)> = {
        let db = st.db.lock().unwrap();
        let mut stmt = match db.prepare(
            "SELECT l.id, m.id, m.source_id, m.external_slug, m.title, m.is_showcase
             FROM library_items l JOIN manga m ON m.id = l.manga_id",
        ) {
            Ok(s) => s,
            Err(e) => return server_err(&e.to_string()).into_response(),
        };
        stmt.query_map([], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?))
        })
        .map(|i| i.filter_map(|r| r.ok()).collect())
        .unwrap_or_default()
    };

    let mut checked = 0i64;
    let mut updated_series = 0i64;
    let mut new_total = 0i64;
    let mut details: Vec<Value> = Vec::new();

    for chunk in items.chunks(3) {
        let mut handles = Vec::new();
        for (lib_id, manga_id, source_id, slug, title, is_showcase) in chunk {
            let db_arc = st.db.clone();
            let http = st.http.clone();
            let (lib_id, manga_id, source_id, slug, title, is_showcase) =
                (*lib_id, *manga_id, source_id.clone(), slug.clone(), title.clone(), *is_showcase);
            handles.push(tokio::spawn(async move {
                let before: i64 = {
                    let db = db_arc.lock().unwrap();
                    db.query_row("SELECT COUNT(*) FROM chapters WHERE manga_id=?1", params![manga_id], |r| r.get(0)).unwrap_or(0)
                };
                let mut mode = "cached";
                if is_showcase == 0 {
                    if let Some(d) = sources::get_detail(&db_arc, &http, &source_id, &slug, true).await {
                        mode = if d.live_fetch_mode == "live" { "live" } else { "cached" };
                    }
                }
                let after: i64 = {
                    let db = db_arc.lock().unwrap();
                    let _ = db.execute("UPDATE library_items SET last_checked_at=?1 WHERE id=?2", params![now_millis(), lib_id]);
                    db.query_row("SELECT COUNT(*) FROM chapters WHERE manga_id=?1", params![manga_id], |r| r.get(0)).unwrap_or(before)
                };
                let added = (after - before).max(0);
                (title, source_id, added, mode)
            }));
        }
        for h in handles {
            if let Ok((title, source_id, added, mode)) = h.await {
                checked += 1;
                if added > 0 {
                    updated_series += 1;
                    new_total += added;
                }
                details.push(json!({ "title": title, "sourceId": source_id, "newChapters": added, "mode": mode }));
            }
        }
    }

    Json(json!({
        "checked": checked,
        "updatedSeries": updated_series,
        "newChaptersTotal": new_total,
        "details": details,
    }))
    .into_response()
}

// ------------------------------ progress ------------------------------

pub async fn get_progress(State(st): State<Arc<AppState>>, Query(q): Query<HashMap<String, String>>) -> Json<Value> {
    let limit: i64 = q.get("limit").and_then(|v| v.parse().ok()).unwrap_or(12).clamp(1, 30);
    let db = st.db.lock().unwrap();
    let mut stmt = match db.prepare(
        "SELECT p.id, p.page_index, p.total_pages, p.scroll_ratio, p.completed, p.updated_at,
                c.external_id, c.chapter_label, c.title,
                m.id, m.source_id, m.external_slug, m.title, m.cover_url, m.fallback_cover, m.format, m.latest_chapter_text
         FROM reading_progress p
         JOIN chapters c ON c.id = p.chapter_id
         JOIN manga m ON m.id = p.manga_id
         ORDER BY p.updated_at DESC LIMIT ?1",
    ) {
        Ok(s) => s,
        Err(_) => return Json(json!({ "items": [] })),
    };
    let rows: Vec<Value> = stmt
        .query_map(params![limit * 3], |r| {
            Ok(json!({
                "progressId": r.get::<_, i64>(0)?,
                "pageIndex": r.get::<_, i64>(1)?,
                "totalPages": r.get::<_, i64>(2)?,
                "scrollRatio": r.get::<_, f64>(3)?,
                "completed": r.get::<_, i64>(4)? == 1,
                "updatedAt": r.get::<_, i64>(5)?,
                "chapterExternalId": r.get::<_, String>(6)?,
                "chapterLabel": r.get::<_, String>(7)?,
                "chapterTitle": r.get::<_, String>(8)?,
                "mangaId": r.get::<_, i64>(9)?,
                "sourceId": r.get::<_, String>(10)?,
                "externalSlug": r.get::<_, String>(11)?,
                "title": r.get::<_, String>(12)?,
                "coverUrl": r.get::<_, String>(13)?,
                "fallbackCover": r.get::<_, String>(14)?,
                "format": r.get::<_, String>(15)?,
                "latestChapterText": r.get::<_, String>(16)?,
            }))
        })
        .map(|i| i.filter_map(|r| r.ok()).collect())
        .unwrap_or_default();

    let mut seen = std::collections::HashSet::new();
    let mut items = Vec::new();
    for r in rows {
        let mid = r.get("mangaId").and_then(|v| v.as_i64()).unwrap_or(0);
        if seen.insert(mid) {
            items.push(r);
        }
        if items.len() as i64 >= limit {
            break;
        }
    }
    Json(json!({ "items": items }))
}

pub async fn post_progress(State(st): State<Arc<AppState>>, Json(body): Json<Value>) -> Response {
    let source_id = body.get("sourceId").and_then(|v| v.as_str()).unwrap_or("");
    let slug = body.get("externalSlug").and_then(|v| v.as_str()).unwrap_or("");
    let ch_ext = body.get("chapterExternalId").and_then(|v| v.as_str()).unwrap_or("");
    if !SOURCE_IDS.contains(&source_id) || slug.is_empty() || ch_ext.is_empty() {
        return bad("Invalid progress payload").into_response();
    }
    let page_index = body.get("pageIndex").and_then(|v| v.as_i64()).unwrap_or(0).max(0);
    let total_pages = body.get("totalPages").and_then(|v| v.as_i64()).unwrap_or(1).max(1);
    let scroll_ratio = body.get("scrollRatio").and_then(|v| v.as_f64()).unwrap_or(0.0).clamp(0.0, 1.0);

    let db = st.db.lock().unwrap();
    let manga_id: Option<i64> = db
        .query_row("SELECT id FROM manga WHERE source_id=?1 AND external_slug=?2", params![source_id, slug], |r| r.get(0))
        .optional()
        .ok()
        .flatten();
    let Some(manga_id) = manga_id else {
        return (StatusCode::NOT_FOUND, Json(json!({ "error": "Manga not found" }))).into_response();
    };
    let ch_row: Option<(i64, i64, String, String)> = db
        .query_row(
            "SELECT id, is_read, chapter_label, title FROM chapters WHERE manga_id=?1 AND external_id=?2",
            params![manga_id, ch_ext],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .optional()
        .ok()
        .flatten();
    let Some((ch_id, is_read, ch_label, ch_title)) = ch_row else {
        return (StatusCode::NOT_FOUND, Json(json!({ "error": "Chapter not found" }))).into_response();
    };

    let safe_page = page_index.min(total_pages - 1);
    let completed = body
        .get("completed")
        .and_then(|v| v.as_bool())
        .unwrap_or_else(|| {
            if total_pages > 1 {
                safe_page >= total_pages - 1 || scroll_ratio >= 0.92
            } else {
                safe_page == 0
            }
        });
    let now = now_millis();

    let _ = db.execute(
        "INSERT INTO reading_progress (manga_id, chapter_id, page_index, total_pages, scroll_ratio, completed, updated_at)
         VALUES (?1,?2,?3,?4,?5,?6,?7)
         ON CONFLICT(chapter_id) DO UPDATE SET page_index=?3, total_pages=?4, scroll_ratio=?5, completed=?6, updated_at=?7",
        params![manga_id, ch_id, safe_page, total_pages, scroll_ratio, completed as i64, now],
    );

    if completed && is_read == 0 {
        let _ = db.execute("UPDATE chapters SET is_read=1, read_at=?1, page_count=?2 WHERE id=?3", params![now, total_pages, ch_id]);
    }
    let _ = db.execute("UPDATE chapters SET page_count=?1 WHERE id=?2 AND page_count=0", params![total_pages, ch_id]);
    let _ = db.execute("UPDATE library_items SET last_read_at=?1 WHERE manga_id=?2", params![now, manga_id]);
    let _ = db::recalc_unread(&db, manga_id);

    // Coalesce history entries within 15 minutes for the same chapter
    let cutoff = now - 15 * 60 * 1000;
    let recent: Option<i64> = db
        .query_row(
            "SELECT id FROM reading_history WHERE chapter_id=?1 AND read_at > ?2 ORDER BY read_at DESC LIMIT 1",
            params![ch_id, cutoff],
            |r| r.get(0),
        )
        .optional()
        .ok()
        .flatten();
    if let Some(hid) = recent {
        let _ = db.execute(
            "UPDATE reading_history SET page_index=?1, total_pages=?2, read_at=?3 WHERE id=?4",
            params![safe_page, total_pages, now, hid],
        );
    } else {
        let label = body.get("chapterLabel").and_then(|v| v.as_str()).unwrap_or(&ch_label);
        let title = body.get("chapterTitle").and_then(|v| v.as_str()).unwrap_or(&ch_title);
        let _ = db.execute(
            "INSERT INTO reading_history (manga_id, chapter_id, chapter_external_id, chapter_label, chapter_title, page_index, total_pages, read_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8)",
            params![manga_id, ch_id, ch_ext, label, title, safe_page, total_pages, now],
        );
    }

    Json(json!({ "progress": { "pageIndex": safe_page, "totalPages": total_pages, "completed": completed } })).into_response()
}

// ------------------------------ chapters mark ------------------------------

pub async fn mark_chapters(State(st): State<Arc<AppState>>, Json(body): Json<Value>) -> Response {
    let source_id = body.get("sourceId").and_then(|v| v.as_str()).unwrap_or("");
    let slug = body.get("externalSlug").and_then(|v| v.as_str()).unwrap_or("");
    let is_read = body.get("isRead").and_then(|v| v.as_bool()).unwrap_or(true);
    if !SOURCE_IDS.contains(&source_id) || slug.is_empty() {
        return bad("Invalid chapter mark payload").into_response();
    }
    let db = st.db.lock().unwrap();
    let manga_id: Option<i64> = db
        .query_row("SELECT id FROM manga WHERE source_id=?1 AND external_slug=?2", params![source_id, slug], |r| r.get(0))
        .optional()
        .ok()
        .flatten();
    let Some(manga_id) = manga_id else {
        return (StatusCode::NOT_FOUND, Json(json!({ "error": "Manga not found" }))).into_response();
    };
    let read_at: Option<i64> = if is_read { Some(now_millis()) } else { None };

    if body.get("markAll").and_then(|v| v.as_bool()).unwrap_or(false) {
        let _ = db.execute("UPDATE chapters SET is_read=?1, read_at=?2 WHERE manga_id=?3", params![is_read as i64, read_at, manga_id]);
    } else if let Some(up_to) = body.get("upToChapterNumber").and_then(|v| v.as_f64()) {
        let _ = db.execute(
            "UPDATE chapters SET is_read=?1, read_at=?2 WHERE manga_id=?3 AND chapter_number <= ?4",
            params![is_read as i64, read_at, manga_id, up_to],
        );
    } else if let Some(ids) = body.get("chapterExternalIds").and_then(|v| v.as_array()) {
        for ext in ids.iter().filter_map(|v| v.as_str()) {
            let _ = db.execute(
                "UPDATE chapters SET is_read=?1, read_at=?2 WHERE manga_id=?3 AND external_id=?4",
                params![is_read as i64, read_at, manga_id, ext],
            );
        }
    }
    let _ = db::recalc_unread(&db, manga_id);
    Json(json!({ "ok": true })).into_response()
}

// ------------------------------ history ------------------------------

pub async fn get_history(State(st): State<Arc<AppState>>, Query(q): Query<HashMap<String, String>>) -> Json<Value> {
    let limit: i64 = q.get("limit").and_then(|v| v.parse().ok()).unwrap_or(100).clamp(1, 250);
    let db = st.db.lock().unwrap();
    let mut stmt = match db.prepare(
        "SELECT h.id, h.chapter_id, h.chapter_external_id, h.chapter_label, h.chapter_title, h.page_index, h.total_pages, h.read_at,
                m.id, m.source_id, m.external_slug, m.title, m.cover_url, m.fallback_cover, m.format
         FROM reading_history h JOIN manga m ON m.id = h.manga_id
         ORDER BY h.read_at DESC LIMIT ?1",
    ) {
        Ok(s) => s,
        Err(_) => return Json(json!({ "items": [] })),
    };
    let items: Vec<Value> = stmt
        .query_map(params![limit], |r| {
            Ok(json!({
                "id": r.get::<_, i64>(0)?,
                "chapterId": r.get::<_, i64>(1)?,
                "chapterExternalId": r.get::<_, String>(2)?,
                "chapterLabel": r.get::<_, String>(3)?,
                "chapterTitle": r.get::<_, String>(4)?,
                "pageIndex": r.get::<_, i64>(5)?,
                "totalPages": r.get::<_, i64>(6)?,
                "readAt": r.get::<_, i64>(7)?,
                "mangaId": r.get::<_, i64>(8)?,
                "sourceId": r.get::<_, String>(9)?,
                "externalSlug": r.get::<_, String>(10)?,
                "title": r.get::<_, String>(11)?,
                "coverUrl": r.get::<_, String>(12)?,
                "fallbackCover": r.get::<_, String>(13)?,
                "format": r.get::<_, String>(14)?,
            }))
        })
        .map(|i| i.filter_map(|r| r.ok()).collect())
        .unwrap_or_default();
    Json(json!({ "items": items }))
}

pub async fn delete_history(State(st): State<Arc<AppState>>, Query(q): Query<HashMap<String, String>>) -> Json<Value> {
    let db = st.db.lock().unwrap();
    if q.get("clear").map(|v| v == "all").unwrap_or(false) {
        let _ = db.execute("DELETE FROM reading_history", []);
        return Json(json!({ "cleared": true }));
    }
    if let Some(id) = q.get("id").and_then(|v| v.parse::<i64>().ok()) {
        let _ = db.execute("DELETE FROM reading_history WHERE id=?1", params![id]);
        return Json(json!({ "deleted": true, "id": id }));
    }
    Json(json!({ "error": "Missing id or clear=all" }))
}

// ------------------------------ updates ------------------------------

pub async fn get_updates(State(st): State<Arc<AppState>>, Query(q): Query<HashMap<String, String>>) -> Json<Value> {
    let limit: i64 = q.get("limit").and_then(|v| v.parse().ok()).unwrap_or(60).clamp(1, 150);
    let unread_only = q.get("unread").map(|v| v == "1").unwrap_or(false);
    let db = st.db.lock().unwrap();
    let sql = if unread_only {
        "SELECT c.id, c.external_id, c.chapter_number, c.chapter_label, c.title, c.scanlator, c.published_text, c.published_at, c.is_read,
                m.id, m.source_id, m.external_slug, m.title, m.cover_url, m.fallback_cover, l.reading_status
         FROM chapters c
         JOIN manga m ON m.id = c.manga_id
         JOIN library_items l ON l.manga_id = m.id
         WHERE c.is_read = 0
         ORDER BY c.published_at DESC, c.chapter_number DESC LIMIT ?1"
    } else {
        "SELECT c.id, c.external_id, c.chapter_number, c.chapter_label, c.title, c.scanlator, c.published_text, c.published_at, c.is_read,
                m.id, m.source_id, m.external_slug, m.title, m.cover_url, m.fallback_cover, l.reading_status
         FROM chapters c
         JOIN manga m ON m.id = c.manga_id
         JOIN library_items l ON l.manga_id = m.id
         ORDER BY c.published_at DESC, c.chapter_number DESC LIMIT ?1"
    };
    let mut stmt = match db.prepare(sql) {
        Ok(s) => s,
        Err(_) => return Json(json!({ "items": [] })),
    };
    let items: Vec<Value> = stmt
        .query_map(params![limit], |r| {
            Ok(json!({
                "chapterId": r.get::<_, i64>(0)?,
                "chapterExternalId": r.get::<_, String>(1)?,
                "chapterNumber": r.get::<_, f64>(2)?,
                "chapterLabel": r.get::<_, String>(3)?,
                "chapterTitle": r.get::<_, String>(4)?,
                "scanlator": r.get::<_, String>(5)?,
                "publishedText": r.get::<_, String>(6)?,
                "publishedAt": r.get::<_, i64>(7)?,
                "isRead": r.get::<_, i64>(8)? == 1,
                "mangaId": r.get::<_, i64>(9)?,
                "sourceId": r.get::<_, String>(10)?,
                "externalSlug": r.get::<_, String>(11)?,
                "title": r.get::<_, String>(12)?,
                "coverUrl": r.get::<_, String>(13)?,
                "fallbackCover": r.get::<_, String>(14)?,
                "readingStatus": r.get::<_, String>(15)?,
            }))
        })
        .map(|i| i.filter_map(|r| r.ok()).collect())
        .unwrap_or_default();
    Json(json!({ "items": items }))
}

// ------------------------------ settings ------------------------------

fn read_settings(db: &rusqlite::Connection) -> Value {
    db.query_row(
        "SELECT id, reading_mode, reading_direction, fit_mode, max_width_px, zoom_percent, page_gap_px,
                double_page_offset, preload_count, brightness, warm_tint, auto_hide_hud, show_page_number_badge, sidebar_collapsed
         FROM reader_settings WHERE id=1",
        [],
        |r| {
            Ok(json!({
                "id": r.get::<_, i64>(0)?,
                "readingMode": r.get::<_, String>(1)?,
                "readingDirection": r.get::<_, String>(2)?,
                "fitMode": r.get::<_, String>(3)?,
                "maxWidthPx": r.get::<_, i64>(4)?,
                "zoomPercent": r.get::<_, i64>(5)?,
                "pageGapPx": r.get::<_, i64>(6)?,
                "doublePageOffset": r.get::<_, i64>(7)? == 1,
                "preloadCount": r.get::<_, i64>(8)?,
                "brightness": r.get::<_, i64>(9)?,
                "warmTint": r.get::<_, i64>(10)? == 1,
                "autoHideHud": r.get::<_, i64>(11)? == 1,
                "showPageNumberBadge": r.get::<_, i64>(12)? == 1,
                "sidebarCollapsed": r.get::<_, i64>(13)? == 1,
            }))
        },
    )
    .unwrap_or_else(|_| db::default_settings_json())
}

pub async fn get_settings(State(st): State<Arc<AppState>>) -> Json<Value> {
    let db = st.db.lock().unwrap();
    Json(json!({ "settings": read_settings(&db) }))
}

pub async fn patch_settings(State(st): State<Arc<AppState>>, Json(body): Json<Value>) -> Response {
    let db = st.db.lock().unwrap();
    let _ = db.execute("INSERT OR IGNORE INTO reader_settings (id) VALUES (1)", []);

    let text_cols: [(&str, &str, &[&str]); 3] = [
        ("readingMode", "reading_mode", &["long_strip", "single_page", "double_page"]),
        ("readingDirection", "reading_direction", &["rtl", "ltr"]),
        ("fitMode", "fit_mode", &["fit_width", "fit_height", "original"]),
    ];
    for (key, col, allowed) in text_cols {
        if let Some(v) = body.get(key).and_then(|v| v.as_str()) {
            if allowed.contains(&v) {
                let _ = db.execute(&format!("UPDATE reader_settings SET {}=?1 WHERE id=1", col), params![v]);
            }
        }
    }
    let num_cols: [(&str, &str, i64, i64); 5] = [
        ("maxWidthPx", "max_width_px", 480, 1920),
        ("zoomPercent", "zoom_percent", 50, 180),
        ("pageGapPx", "page_gap_px", 0, 48),
        ("preloadCount", "preload_count", 1, 12),
        ("brightness", "brightness", 40, 120),
    ];
    for (key, col, min, max) in num_cols {
        if let Some(v) = body.get(key).and_then(|v| v.as_i64()) {
            let v = v.clamp(min, max);
            let _ = db.execute(&format!("UPDATE reader_settings SET {}=?1 WHERE id=1", col), params![v]);
        }
    }
    let bool_cols: [(&str, &str); 5] = [
        ("doublePageOffset", "double_page_offset"),
        ("warmTint", "warm_tint"),
        ("autoHideHud", "auto_hide_hud"),
        ("showPageNumberBadge", "show_page_number_badge"),
        ("sidebarCollapsed", "sidebar_collapsed"),
    ];
    for (key, col) in bool_cols {
        if let Some(v) = body.get(key).and_then(|v| v.as_bool()) {
            let _ = db.execute(&format!("UPDATE reader_settings SET {}=?1 WHERE id=1", col), params![v as i64]);
        }
    }
    let _ = db.execute("UPDATE reader_settings SET updated_at=?1 WHERE id=1", params![now_millis()]);
    Json(json!({ "settings": read_settings(&db) })).into_response()
}

// ------------------------------ backup ------------------------------

pub async fn export_backup(State(st): State<Arc<AppState>>) -> Response {
    let db = st.db.lock().unwrap();
    let mut stmt = match db.prepare(
        "SELECT m.source_id, m.external_slug, m.source_url, m.title, m.cover_url, m.author, m.status, m.format, m.genres,
                l.reading_status, l.category, l.favorite, m.id
         FROM library_items l JOIN manga m ON m.id = l.manga_id",
    ) {
        Ok(s) => s,
        Err(_) => return server_err("db error").into_response(),
    };
    let rows: Vec<(String, String, String, String, String, String, String, String, String, String, String, i64, i64)> = stmt
        .query_map([], |r| {
            Ok((
                r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?,
                r.get(8)?, r.get(9)?, r.get(10)?, r.get::<_, i64>(11)?, r.get::<_, i64>(12)?,
            ))
        })
        .map(|i| i.filter_map(|r| r.ok()).collect())
        .unwrap_or_default();

    let mut library = Vec::new();
    for (sid, slug, url, title, cover, author, status, format, genres, rs, cat, fav, mid) in rows {
        let read_chapters: Vec<String> = db
            .prepare("SELECT external_id FROM chapters WHERE manga_id=?1 AND is_read=1")
            .ok()
            .and_then(|mut s| {
                s.query_map(params![mid], |r| r.get::<_, String>(0))
                    .ok()
                    .map(|i| i.filter_map(|r| r.ok()).collect())
            })
            .unwrap_or_default();
        library.push(json!({
            "sourceId": sid, "externalSlug": slug, "sourceUrl": url, "title": title, "coverUrl": cover,
            "author": author, "status": status, "format": format,
            "genres": serde_json::from_str::<Vec<String>>(&genres).unwrap_or_default(),
            "readingStatus": rs, "category": cat, "favorite": fav == 1,
            "readChapters": read_chapters,
        }));
    }
    let payload = json!({
        "app": "KomaDesk",
        "version": 1,
        "exportedAt": now_millis(),
        "settings": read_settings(&db),
        "library": library,
    });
    let body = serde_json::to_string_pretty(&payload).unwrap_or_default();
    let date = chrono_free_date();
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "application/json")
        .header(header::CONTENT_DISPOSITION, format!("attachment; filename=\"komadesk-backup-{}.json\"", date))
        .body(Body::from(body))
        .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
}

fn chrono_free_date() -> String {
    let secs = now_millis() / 1000;
    let days = secs / 86400;
    // civil-from-days algorithm
    let z = days + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    format!("{:04}-{:02}-{:02}", y, m, d)
}

pub async fn import_backup(State(st): State<Arc<AppState>>, Json(body): Json<Value>) -> Response {
    let Some(library) = body.get("library").and_then(|v| v.as_array()) else {
        return bad("Invalid KomaDesk backup JSON").into_response();
    };
    let mut imported = 0i64;
    let now = now_millis();
    let db = st.db.lock().unwrap();
    for entry in library {
        let source_id = entry.get("sourceId").and_then(|v| v.as_str()).unwrap_or("");
        let slug = entry.get("externalSlug").and_then(|v| v.as_str()).unwrap_or("");
        let title = entry.get("title").and_then(|v| v.as_str()).unwrap_or("");
        if !SOURCE_IDS.contains(&source_id) || slug.is_empty() || title.is_empty() {
            continue;
        }
        let existing: Option<i64> = db
            .query_row("SELECT id FROM manga WHERE source_id=?1 AND external_slug=?2", params![source_id, slug], |r| r.get(0))
            .optional()
            .ok()
            .flatten();
        let manga_id = match existing {
            Some(id) => id,
            None => {
                let genres = entry.get("genres").and_then(|v| serde_json::to_string(v).ok()).unwrap_or_else(|| "[]".into());
                let _ = db.execute(
                    "INSERT INTO manga (source_id, external_slug, source_url, title, cover_url, fallback_cover, author, status, format, genres, cached_at, updated_at)
                     VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?11)",
                    params![
                        source_id, slug,
                        entry.get("sourceUrl").and_then(|v| v.as_str()).unwrap_or(""),
                        title,
                        entry.get("coverUrl").and_then(|v| v.as_str()).unwrap_or(""),
                        crate::util::pick_fallback_cover(slug),
                        entry.get("author").and_then(|v| v.as_str()).unwrap_or("Unknown"),
                        entry.get("status").and_then(|v| v.as_str()).unwrap_or("Ongoing"),
                        entry.get("format").and_then(|v| v.as_str()).unwrap_or("Manga"),
                        genres, now
                    ],
                );
                db.last_insert_rowid()
            }
        };
        let rs = entry
            .get("readingStatus")
            .and_then(|v| v.as_str())
            .filter(|s| ["reading", "plan_to_read", "completed", "on_hold", "dropped"].contains(s))
            .unwrap_or("reading");
        let cat = entry.get("category").and_then(|v| v.as_str()).unwrap_or("Default");
        let fav = entry.get("favorite").and_then(|v| v.as_bool()).unwrap_or(false);
        let _ = db.execute(
            "INSERT INTO library_items (manga_id, reading_status, category, favorite, added_at, last_checked_at)
             VALUES (?1,?2,?3,?4,?5,?5)
             ON CONFLICT(manga_id) DO UPDATE SET reading_status=?2, category=?3, favorite=?4",
            params![manga_id, rs, cat, fav as i64, now],
        );
        if let Some(read_ch) = entry.get("readChapters").and_then(|v| v.as_array()) {
            for ext in read_ch.iter().filter_map(|v| v.as_str()) {
                let _ = db.execute(
                    "UPDATE chapters SET is_read=1, read_at=?1 WHERE manga_id=?2 AND external_id=?3",
                    params![now, manga_id, ext],
                );
            }
        }
        let _ = db::recalc_unread(&db, manga_id);
        imported += 1;
    }
    Json(json!({ "imported": imported })).into_response()
}

// ------------------------------ static UI ------------------------------

const INDEX_HTML: &str = include_str!("../ui/index.html");
const APP_CSS: &str = include_str!("../ui/app.css");
const APP_JS: &str = include_str!("../ui/app.js");

pub async fn ui_index() -> Html<&'static str> {
    Html(INDEX_HTML)
}

pub async fn ui_css() -> impl IntoResponse {
    ([(header::CONTENT_TYPE, "text/css; charset=utf-8")], APP_CSS)
}

pub async fn ui_js() -> impl IntoResponse {
    (
        [(header::CONTENT_TYPE, "application/javascript; charset=utf-8")],
        APP_JS,
    )
}

pub async fn ui_image(Path(name): Path<String>) -> Response {
    let (bytes, mime): (&[u8], &str) = match name.as_str() {
        "cover-kurogane.png" => (include_bytes!("../assets/images/cover-kurogane.png"), "image/png"),
        "cover-abyss.png" => (include_bytes!("../assets/images/cover-abyss.png"), "image/png"),
        "cover-vermilion.png" => (include_bytes!("../assets/images/cover-vermilion.png"), "image/png"),
        "cover-starlight.png" => (include_bytes!("../assets/images/cover-starlight.png"), "image/png"),
        "cover-ashen.png" => (include_bytes!("../assets/images/cover-ashen.png"), "image/png"),
        "cover-lotus.png" => (include_bytes!("../assets/images/cover-lotus.png"), "image/png"),
        "manga-page-01.png" => (include_bytes!("../assets/images/manga-page-01.png"), "image/png"),
        "manga-page-02.png" => (include_bytes!("../assets/images/manga-page-02.png"), "image/png"),
        "manga-page-03.png" => (include_bytes!("../assets/images/manga-page-03.png"), "image/png"),
        "manga-page-04.png" => (include_bytes!("../assets/images/manga-page-04.png"), "image/png"),
        _ => return StatusCode::NOT_FOUND.into_response(),
    };
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, mime)
        .header(header::CACHE_CONTROL, "public, max-age=31536000, immutable")
        .body(Body::from(bytes.to_vec()))
        .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
}

// keep header map import used
#[allow(dead_code)]
fn _headers(_: HeaderMap) {}

// keep MangaSummary import used
#[allow(dead_code)]
fn _summary(_: MangaSummary) {}
