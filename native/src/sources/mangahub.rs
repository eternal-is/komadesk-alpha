use crate::models::{ChapterInfo, MangaDetail, MangaSummary, SourceConfig};
use crate::util::{format_chapter_label, pick_fallback_cover};
use anyhow::{anyhow, Result};
use serde_json::{json, Value};

const THUMB_CDN: &str = "https://thumb.mghcdn.com/";
const IMG_CDN: &str = "https://imgx.mghcdn.com/";

fn map_search_item(item: &Value, base_url: &str) -> Option<MangaSummary> {
    let slug = item.get("slug")?.as_str()?.to_string();
    let title = item.get("title")?.as_str()?.to_string();
    let image = item.get("image").and_then(|v| v.as_str()).unwrap_or("");
    let cover_url = if image.is_empty() {
        pick_fallback_cover(&slug).to_string()
    } else if image.starts_with("http") {
        image.to_string()
    } else {
        format!("{}{}", THUMB_CDN, image.trim_start_matches('/'))
    };
    let genres: Vec<String> = item
        .get("genres")
        .and_then(|v| v.as_str())
        .map(|s| s.split(',').map(|g| g.trim().to_string()).filter(|g| !g.is_empty()).take(6).collect())
        .unwrap_or_default();
    let num = item.get("latestChapter").and_then(|v| v.as_f64()).unwrap_or(0.0);
    let status = if item.get("status").and_then(|v| v.as_str()) == Some("completed") {
        "Completed"
    } else {
        "Ongoing"
    };
    Some(MangaSummary {
        source_id: "mangahub".into(),
        external_slug: slug.clone(),
        source_url: format!("{}/manga/{}", base_url.trim_end_matches('/'), slug),
        title,
        cover_url,
        fallback_cover: pick_fallback_cover(&slug).to_string(),
        author: item.get("author").and_then(|v| v.as_str()).unwrap_or("Unknown").to_string(),
        status: status.into(),
        format: if genres.iter().any(|g| g.to_lowercase().contains("manhwa") || g.to_lowercase().contains("webtoon")) {
            "Manhwa"
        } else {
            "Manga"
        }
        .into(),
        genres,
        rating: 4.8,
        latest_chapter_text: if num > 0.0 { format_chapter_label(num) } else { "Latest".into() },
        latest_chapter_num: num,
        description: item.get("description").and_then(|v| v.as_str()).unwrap_or("").to_string(),
        is_live: true,
        ..Default::default()
    })
}

pub fn has_credentials(source: &SourceConfig) -> bool {
    source
        .auth_token
        .as_ref()
        .map(|t| !t.trim().is_empty())
        .unwrap_or(false)
        || source
            .custom_cookie
            .as_ref()
            .map(|c| !c.trim().is_empty())
            .unwrap_or(false)
}

pub fn search_query(query: &str, mode: &str, page: u32, genre: &str) -> String {
    let offset = page.saturating_sub(1) * 24;
    let order = if mode == "latest" { "LATEST" } else { "POPULAR" };
    let g = if genre.is_empty() || genre == "all" {
        "all".to_string()
    } else {
        genre.to_lowercase().replace(' ', "-")
    };
    let safe_q = query.replace(['"', '\\'], "");
    format!(
        "{{ search(x:m01,q:\"{}\",genre:\"{}\",mod:{},limit:24,offset:{}){{ rows{{ id title slug image author status genres latestChapter }} }} }}",
        safe_q.trim(), g, order, offset
    )
}

pub fn detail_query(slug: &str) -> String {
    let safe = slug.replace(['"', '\\'], "");
    format!(
        "{{ manga(x:m01,slug:\"{}\"){{ id title alternativeTitle slug image author artist status genres description latestChapter chapters{{ id number title slug date }} }} }}",
        safe
    )
}

pub fn chapter_query(slug: &str, chapter_id: &str) -> String {
    let safe = slug.replace(['"', '\\'], "");
    let num = crate::util::extract_chapter_number(chapter_id, 1.0);
    let num_str = if num.fract() == 0.0 { format!("{}", num as i64) } else { format!("{}", num) };
    format!("{{ chapter(x:m01,slug:\"{}\",number:{}){{ pages }} }}", safe, num_str)
}

pub fn parse_search_rows(data: &Value, base_url: &str) -> Vec<MangaSummary> {
    data.pointer("/search/rows")
        .and_then(|v| v.as_array())
        .map(|rows| rows.iter().filter_map(|r| map_search_item(r, base_url)).collect())
        .unwrap_or_default()
}

pub fn parse_detail(data: &Value, slug: &str, base_url: &str) -> Option<MangaDetail> {
    let m = data.get("manga")?;
    let title = m.get("title")?.as_str()?.to_string();
    let base = base_url.trim_end_matches('/');
    let image = m.get("image").and_then(|v| v.as_str()).unwrap_or("");
    let cover_url = if image.is_empty() {
        pick_fallback_cover(slug).to_string()
    } else if image.starts_with("http") {
        image.to_string()
    } else {
        format!("{}{}", THUMB_CDN, image.trim_start_matches('/'))
    };
    let genres: Vec<String> = m
        .get("genres")
        .and_then(|v| v.as_str())
        .map(|s| s.split(',').map(|g| g.trim().to_string()).filter(|g| !g.is_empty()).collect())
        .unwrap_or_default();

    let mut chapters: Vec<ChapterInfo> = m
        .get("chapters")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .map(|c| {
                    let num = c.get("number").and_then(|v| v.as_f64()).unwrap_or(0.0);
                    let ext = c
                        .get("slug")
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string())
                        .unwrap_or_else(|| format!("chapter-{}", if num.fract() == 0.0 { format!("{}", num as i64) } else { format!("{}", num) }));
                    ChapterInfo {
                        source_url: format!("{}/chapter/{}/{}", base, slug, ext),
                        external_id: ext,
                        chapter_number: num,
                        chapter_label: format_chapter_label(num),
                        title: c
                            .get("title")
                            .and_then(|v| v.as_str())
                            .map(|s| s.to_string())
                            .unwrap_or_else(|| format!("Chapter {}", if num.fract() == 0.0 { format!("{}", num as i64) } else { format!("{}", num) })),
                        scanlator: "MangaHub".into(),
                        published_text: c
                            .get("date")
                            .and_then(|v| v.as_str())
                            .map(|s| s.chars().take(10).collect())
                            .unwrap_or_default(),
                        ..Default::default()
                    }
                })
                .collect()
        })
        .unwrap_or_default();
    chapters.sort_by(|a, b| b.chapter_number.partial_cmp(&a.chapter_number).unwrap_or(std::cmp::Ordering::Equal));

    let latest_num = chapters
        .first()
        .map(|c| c.chapter_number)
        .or_else(|| m.get("latestChapter").and_then(|v| v.as_f64()))
        .unwrap_or(0.0);

    Some(MangaDetail {
        summary: MangaSummary {
            source_id: "mangahub".into(),
            external_slug: slug.into(),
            source_url: format!("{}/manga/{}", base, slug),
            title,
            cover_url,
            fallback_cover: pick_fallback_cover(slug).to_string(),
            author: m.get("author").and_then(|v| v.as_str()).unwrap_or("Unknown").to_string(),
            status: if m.get("status").and_then(|v| v.as_str()) == Some("completed") { "Completed" } else { "Ongoing" }.into(),
            format: if genres.iter().any(|g| g.to_lowercase().contains("manhwa") || g.to_lowercase().contains("webtoon")) { "Manhwa" } else { "Manga" }.into(),
            genres,
            rating: 4.8,
            latest_chapter_text: chapters.first().map(|c| c.chapter_label.clone()).unwrap_or_else(|| format_chapter_label(latest_num)),
            latest_chapter_num: latest_num,
            description: m.get("description").and_then(|v| v.as_str()).unwrap_or("").to_string(),
            is_live: true,
            ..Default::default()
        },
        alt_titles: m.get("alternativeTitle").and_then(|v| v.as_str()).unwrap_or("").to_string(),
        artist: m.get("artist").and_then(|v| v.as_str()).unwrap_or("").to_string(),
        chapters,
        live_fetch_mode: "live".into(),
        ..Default::default()
    })
}

pub fn parse_pages(data: &Value) -> Result<Vec<String>> {
    let raw = data
        .pointer("/chapter/pages")
        .and_then(|v| v.as_str())
        .ok_or_else(|| anyhow!("no pages in MangaHub response"))?;
    let parsed: Value = serde_json::from_str(raw)?;
    if let Some(imgs) = parsed.get("i").and_then(|v| v.as_array()) {
        let prefix = parsed.get("p").and_then(|v| v.as_str()).unwrap_or("");
        return Ok(imgs
            .iter()
            .filter_map(|i| i.as_str())
            .map(|i| format!("{}{}{}", IMG_CDN, prefix, i))
            .collect());
    }
    if let Some(obj) = parsed.as_object() {
        let mut keys: Vec<(i64, String)> = obj
            .iter()
            .filter_map(|(k, v)| {
                let idx = k.parse::<i64>().ok()?;
                let url = v.as_str()?.to_string();
                Some((idx, url))
            })
            .collect();
        keys.sort_by_key(|(k, _)| *k);
        return Ok(keys
            .into_iter()
            .map(|(_, u)| if u.starts_with("http") { u } else { format!("{}{}", IMG_CDN, u.trim_start_matches('/')) })
            .collect());
    }
    Err(anyhow!("invalid pages payload"))
}

pub fn ping_query() -> &'static str {
    "{ latestPopular(x:m01){ id } }"
}

pub fn graphql_body(query: &str) -> Value {
    json!({ "query": query })
}
