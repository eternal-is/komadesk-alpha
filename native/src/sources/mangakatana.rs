use crate::models::{ChapterInfo, MangaDetail, MangaSummary, SourceConfig};
use crate::util::{clean_text, extract_chapter_number, format_chapter_label, normalize_url, pick_fallback_cover};
use once_cell::sync::Lazy;
use regex::Regex;
use scraper::{Html, Selector};

static SEL_BOOK_ITEM: Lazy<Selector> = Lazy::new(|| Selector::parse("#book_list > .item").unwrap());
static SEL_ITEM: Lazy<Selector> = Lazy::new(|| Selector::parse(".item").unwrap());
static SEL_TITLE_A: Lazy<Selector> = Lazy::new(|| Selector::parse("h3.title a").unwrap());
static SEL_TITLE_ANY_A: Lazy<Selector> = Lazy::new(|| Selector::parse(".title a").unwrap());
static SEL_WRAP_IMG_A: Lazy<Selector> = Lazy::new(|| Selector::parse(".wrap_img a").unwrap());
static SEL_WRAP_IMG: Lazy<Selector> = Lazy::new(|| Selector::parse(".wrap_img img").unwrap());
static SEL_WRAP_SOURCE: Lazy<Selector> = Lazy::new(|| Selector::parse(".wrap_img source").unwrap());
static SEL_STATUS: Lazy<Selector> = Lazy::new(|| Selector::parse(".status").unwrap());
static SEL_GENRES_A: Lazy<Selector> = Lazy::new(|| Selector::parse(".genres a").unwrap());
static SEL_TITLE_SPAN: Lazy<Selector> = Lazy::new(|| Selector::parse("h3.title span").unwrap());
static SEL_CHAPTERS_A: Lazy<Selector> = Lazy::new(|| Selector::parse(".chapters .chapter a").unwrap());
static SEL_ANY_CHAPTER_A: Lazy<Selector> = Lazy::new(|| Selector::parse(".chapter a").unwrap());
static SEL_UPDATE_TIME: Lazy<Selector> = Lazy::new(|| Selector::parse(".chapters .update_time").unwrap());
static SEL_DATE: Lazy<Selector> = Lazy::new(|| Selector::parse(".date").unwrap());
static SEL_SUMMARY: Lazy<Selector> = Lazy::new(|| Selector::parse(".summary").unwrap());
static SEL_IMG: Lazy<Selector> = Lazy::new(|| Selector::parse("img").unwrap());

static SEL_H1: Lazy<Selector> = Lazy::new(|| Selector::parse("h1.heading").unwrap());
static SEL_ALT_NAME: Lazy<Selector> = Lazy::new(|| Selector::parse(".alt_name").unwrap());
static SEL_AUTHORS: Lazy<Selector> = Lazy::new(|| Selector::parse(".authors a, .author").unwrap());
static SEL_META_GENRES: Lazy<Selector> = Lazy::new(|| Selector::parse(".meta .genres a, .genres a").unwrap());
static SEL_META_STATUS: Lazy<Selector> = Lazy::new(|| Selector::parse(".meta .status, .value.status").unwrap());
static SEL_META_ROWS: Lazy<Selector> =
    Lazy::new(|| Selector::parse(".meta li.d-row-small, li.d-row-small").unwrap());
static SEL_META_LABEL: Lazy<Selector> = Lazy::new(|| Selector::parse(".d-cell-small.label").unwrap());
static SEL_META_VALUE: Lazy<Selector> = Lazy::new(|| Selector::parse(".d-cell-small.value").unwrap());
static SEL_META_VALUE_A: Lazy<Selector> = Lazy::new(|| Selector::parse(".d-cell-small.value a").unwrap());
static SEL_COVER: Lazy<Selector> = Lazy::new(|| Selector::parse(".cover img, #single_book .media img").unwrap());
static SEL_SUMMARY_P: Lazy<Selector> = Lazy::new(|| Selector::parse(".summary p").unwrap());
static SEL_CHAPTER_ROWS: Lazy<Selector> = Lazy::new(|| Selector::parse(".chapters table tbody tr, .chapters tr").unwrap());
static SEL_CH_LINK: Lazy<Selector> = Lazy::new(|| Selector::parse(".chapter a").unwrap());
static SEL_CH_TIME: Lazy<Selector> = Lazy::new(|| Selector::parse(".update_time").unwrap());

static RE_SLUG: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)/manga/([^/?#]+)").unwrap());
static RE_TOKEN_IMG: Lazy<Regex> =
    Lazy::new(|| Regex::new(r#"https?://i\d+\.mangakatana\.com/token/[^'"\s)]+"#).unwrap());
static RE_URL_STR: Lazy<Regex> = Lazy::new(|| Regex::new(r#"['"](https?://[^'"]+)['"]"#).unwrap());

fn text_of(el: &scraper::ElementRef, sel: &Selector) -> String {
    el.select(sel)
        .next()
        .map(|e| clean_text(&e.text().collect::<String>()))
        .unwrap_or_default()
}

pub fn extract_slug(href: &str) -> String {
    RE_SLUG
        .captures(href)
        .map(|c| c[1].trim_end_matches('/').to_string())
        .unwrap_or_default()
}

pub fn parse_list_items(html: &str, base_url: &str) -> Vec<MangaSummary> {
    let doc = Html::parse_document(html);
    let mut items = Vec::new();
    let mut seen = std::collections::HashSet::new();

    let parse_el = |el: scraper::ElementRef, items: &mut Vec<MangaSummary>, seen: &mut std::collections::HashSet<String>| {
        let title_link = el
            .select(&SEL_TITLE_A)
            .next()
            .or_else(|| el.select(&SEL_TITLE_ANY_A).next());
        let href = title_link
            .and_then(|a| a.value().attr("href"))
            .map(|s| s.to_string())
            .or_else(|| {
                el.select(&SEL_WRAP_IMG_A)
                    .next()
                    .and_then(|a| a.value().attr("href").map(|s| s.to_string()))
            })
            .unwrap_or_default();
        let slug = extract_slug(&href);
        if slug.is_empty() || slug.contains('\'') || slug.contains('+') || seen.contains(&slug) {
            return;
        }
        let title = title_link
            .map(|a| clean_text(&a.text().collect::<String>()))
            .filter(|t| !t.is_empty() && t != "[Cover]" && !t.contains("'+title+'"))
            .or_else(|| {
                el.select(&SEL_IMG)
                    .next()
                    .and_then(|i| i.value().attr("alt").map(clean_text))
            })
            .unwrap_or_default();
        if title.is_empty() {
            return;
        }
        seen.insert(slug.clone());

        let cover_raw = el
            .select(&SEL_WRAP_IMG)
            .next()
            .and_then(|i| {
                i.value()
                    .attr("data-src")
                    .or_else(|| i.value().attr("src"))
            })
            .map(|s| s.to_string())
            .or_else(|| {
                el.select(&SEL_WRAP_SOURCE)
                    .next()
                    .and_then(|s| s.value().attr("srcset").map(|v| v.to_string()))
            })
            .unwrap_or_default();
        let first = cover_raw.split_whitespace().next().unwrap_or("");
        let cover_url = {
            let n = normalize_url(first, base_url);
            if n.is_empty() { pick_fallback_cover(&slug).to_string() } else { n }
        };

        let status_text = text_of(&el, &SEL_STATUS).to_lowercase();
        let status = if status_text.contains("complete") {
            "Completed"
        } else if status_text.contains("hiatus") {
            "Hiatus"
        } else {
            "Ongoing"
        }
        .to_string();

        let genres: Vec<String> = el
            .select(&SEL_GENRES_A)
            .map(|g| clean_text(&g.text().collect::<String>()))
            .filter(|g| !g.is_empty())
            .take(6)
            .collect();

        let latest_span = text_of(&el, &SEL_TITLE_SPAN);
        let latest_link = text_of(&el, &SEL_CHAPTERS_A);
        let raw_latest = if !latest_link.is_empty() {
            latest_link
        } else if !latest_span.is_empty() {
            latest_span
        } else {
            text_of(&el, &SEL_ANY_CHAPTER_A)
        };
        let latest_num = extract_chapter_number(&raw_latest, 0.0);
        let latest_chapter_text = if latest_num > 0.0 {
            format_chapter_label(latest_num)
        } else {
            raw_latest.replacen("Update", "", 1).trim_start_matches('-').trim().to_string()
        };

        let mut updated_text = text_of(&el, &SEL_UPDATE_TIME);
        if updated_text.is_empty() {
            updated_text = text_of(&el, &SEL_DATE);
        }
        let description = text_of(&el, &SEL_SUMMARY);

        let format = if genres.iter().any(|g| g.to_lowercase().contains("manhwa") || g.to_lowercase().contains("webtoon")) {
            "Manhwa"
        } else if genres.iter().any(|g| g.to_lowercase().contains("manhua")) {
            "Manhua"
        } else {
            "Manga"
        }
        .to_string();

        items.push(MangaSummary {
            source_id: "mangakatana".into(),
            external_slug: slug.clone(),
            source_url: normalize_url(&href, base_url),
            title,
            cover_url,
            fallback_cover: pick_fallback_cover(&slug).to_string(),
            status,
            format,
            genres,
            rating: 4.7,
            latest_chapter_text,
            latest_chapter_num: latest_num,
            description,
            updated_text,
            is_live: true,
            ..Default::default()
        });
    };

    for el in doc.select(&SEL_BOOK_ITEM) {
        parse_el(el, &mut items, &mut seen);
    }
    if items.is_empty() {
        for el in doc.select(&SEL_ITEM) {
            parse_el(el, &mut items, &mut seen);
        }
    }
    items
}

pub fn parse_detail(html: &str, slug: &str, base_url: &str) -> Option<MangaDetail> {
    let doc = Html::parse_document(html);
    let title = doc
        .select(&SEL_H1)
        .next()
        .map(|e| clean_text(&e.text().collect::<String>()))
        .unwrap_or_default();
    if title.is_empty() {
        return None;
    }

    let alt_titles = doc
        .select(&SEL_ALT_NAME)
        .next()
        .map(|e| clean_text(&e.text().collect::<String>()))
        .unwrap_or_default();

    let mut authors: Vec<String> = Vec::new();
    for a in doc.select(&SEL_AUTHORS) {
        let t = clean_text(&a.text().collect::<String>());
        if !t.is_empty() && !authors.contains(&t) {
            authors.push(t);
        }
    }

    // Read a labelled `li.d-row-small` meta value, e.g. "Status:" or "Update at:".
    let meta_value = |prefix: &str| -> String {
        for row in doc.select(&SEL_META_ROWS) {
            let label = row
                .select(&SEL_META_LABEL)
                .next()
                .map(|e| clean_text(&e.text().collect::<String>()))
                .unwrap_or_default()
                .to_lowercase();
            if label.starts_with(prefix) {
                if let Some(v) = row.select(&SEL_META_VALUE).next() {
                    return clean_text(&v.text().collect::<String>());
                }
            }
        }
        String::new()
    };

    // Genres MUST come from the meta row labelled "Genres:". An unscoped
    // `.genres a` selector also matches MangaKatana's site-wide genre nav
    // (4 koma, Adult, Artbook, Doujinshi, Ecchi, ...) and pollutes every series.
    let mut genres: Vec<String> = Vec::new();
    for row in doc.select(&SEL_META_ROWS) {
        let label = row
            .select(&SEL_META_LABEL)
            .next()
            .map(|e| clean_text(&e.text().collect::<String>()))
            .unwrap_or_default()
            .to_lowercase();
        if !label.contains("genre") {
            continue;
        }
        for g in row.select(&SEL_META_VALUE_A) {
            let t = clean_text(&g.text().collect::<String>());
            if !t.is_empty() && !genres.contains(&t) {
                genres.push(t);
            }
        }
    }
    if genres.is_empty() {
        for g in doc.select(&SEL_META_GENRES) {
            let t = clean_text(&g.text().collect::<String>());
            if !t.is_empty() && !genres.contains(&t) {
                genres.push(t);
            }
        }
    }

    let labeled_status = meta_value("status");
    let status_raw = if labeled_status.is_empty() {
        doc.select(&SEL_META_STATUS)
            .next()
            .map(|e| clean_text(&e.text().collect::<String>()))
            .unwrap_or_default()
            .to_lowercase()
    } else {
        labeled_status.to_lowercase()
    };
    let updated_text = meta_value("update at");
    let status = if status_raw.contains("complete") {
        "Completed"
    } else if status_raw.contains("hiatus") {
        "Hiatus"
    } else {
        "Ongoing"
    }
    .to_string();

    let cover_raw = doc
        .select(&SEL_COVER)
        .next()
        .and_then(|i| i.value().attr("data-src").or_else(|| i.value().attr("src")))
        .unwrap_or("");
    let cover_url = {
        let n = normalize_url(cover_raw, base_url);
        if n.is_empty() { pick_fallback_cover(slug).to_string() } else { n }
    };

    let mut description = doc
        .select(&SEL_SUMMARY_P)
        .map(|p| clean_text(&p.text().collect::<String>()))
        .collect::<Vec<_>>()
        .join(" ");
    if description.is_empty() {
        description = doc
            .select(&SEL_SUMMARY)
            .next()
            .map(|e| clean_text(&e.text().collect::<String>()))
            .unwrap_or_default();
    }
    description = description
        .trim_start_matches("Description")
        .trim()
        .to_string();

    let mut chapters: Vec<ChapterInfo> = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for tr in doc.select(&SEL_CHAPTER_ROWS) {
        let link = match tr.select(&SEL_CH_LINK).next() {
            Some(l) => l,
            None => continue,
        };
        let href = link.value().attr("href").unwrap_or("");
        if href.is_empty() {
            continue;
        }
        let full_url = normalize_url(href, base_url);
        let external_id = full_url
            .split('/')
            .filter(|s| !s.is_empty())
            .last()
            .unwrap_or("")
            .to_string();
        if external_id.is_empty() || seen.contains(&external_id) {
            continue;
        }
        seen.insert(external_id.clone());
        let full_label = clean_text(&link.text().collect::<String>());
        let num = extract_chapter_number(if full_label.is_empty() { &external_id } else { &full_label }, 0.0);
        let ch_title = full_label
            .split_once(':')
            .map(|(_, t)| clean_text(t))
            .filter(|t| !t.is_empty())
            .unwrap_or_else(|| full_label.clone());
        let published_text = text_of(&tr, &SEL_CH_TIME);

        chapters.push(ChapterInfo {
            external_id,
            source_url: full_url,
            chapter_number: num,
            chapter_label: if num > 0.0 { format_chapter_label(num) } else { full_label.clone() },
            title: ch_title,
            scanlator: "MangaKatana".into(),
            published_text,
            ..Default::default()
        });
    }
    chapters.sort_by(|a, b| b.chapter_number.partial_cmp(&a.chapter_number).unwrap_or(std::cmp::Ordering::Equal));
    let latest = chapters.first();

    let format = if genres.iter().any(|g| g.to_lowercase().contains("manhwa") || g.to_lowercase().contains("webtoon")) {
        "Manhwa"
    } else if genres.iter().any(|g| g.to_lowercase().contains("manhua")) {
        "Manhua"
    } else {
        "Manga"
    }
    .to_string();

    Some(MangaDetail {
        summary: MangaSummary {
            source_id: "mangakatana".into(),
            external_slug: slug.into(),
            source_url: format!("{}/manga/{}", base_url.trim_end_matches('/'), slug),
            title,
            cover_url,
            fallback_cover: pick_fallback_cover(slug).to_string(),
            author: authors.join(", "),
            status,
            format,
            genres: genres.into_iter().take(12).collect(),
            rating: 4.75,
            latest_chapter_text: latest.map(|c| c.chapter_label.clone()).unwrap_or_default(),
            latest_chapter_num: latest.map(|c| c.chapter_number).unwrap_or(0.0),
            description,
            updated_text,
            is_live: true,
            ..Default::default()
        },
        alt_titles,
        artist: authors.get(1).cloned().or_else(|| authors.first().cloned()).unwrap_or_default(),
        chapters,
        live_fetch_mode: "live".into(),
        ..Default::default()
    })
}

pub fn browse_url(source: &SourceConfig, mode: &str, page: u32, genre: &str) -> String {
    let base = source.base_url.trim_end_matches('/');
    if !genre.is_empty() && genre != "all" {
        let g = genre.to_lowercase().replace(' ', "-");
        if page > 1 {
            format!("{}/genre/{}/page/{}", base, g, page)
        } else {
            format!("{}/genre/{}", base, g)
        }
    } else if mode == "popular" {
        if page > 1 {
            format!("{}/manga/page/{}?filter=1&order=numc", base, page)
        } else {
            format!("{}/manga?filter=1&order=numc", base)
        }
    } else if page > 1 {
        format!("{}/latest/page/{}", base, page)
    } else {
        format!("{}/latest", base)
    }
}

pub fn search_url(source: &SourceConfig, query: &str, page: u32) -> String {
    let base = source.base_url.trim_end_matches('/');
    let q = urlencoding::encode(query.trim());
    if page > 1 {
        format!("{}/page/{}?search={}&search_by=book_name", base, page, q)
    } else {
        format!("{}/?search={}&search_by=book_name", base, q)
    }
}

pub fn detail_url(source: &SourceConfig, slug: &str) -> String {
    format!("{}/manga/{}", source.base_url.trim_end_matches('/'), slug)
}

pub fn chapter_url(source: &SourceConfig, slug: &str, chapter_id: &str) -> String {
    format!(
        "{}/manga/{}/{}",
        source.base_url.trim_end_matches('/'),
        slug,
        chapter_id
    )
}

/// MangaKatana embeds tokenized chapter image URLs in JS arrays (var thzq=[...]).
pub fn extract_pages(html: &str) -> Vec<String> {
    let mut pages: Vec<String> = Vec::new();
    for name in ["thzq", "ytaw", "htnc", "btps", "data_src"] {
        let pattern = format!(r"(?is)var\s+{}\s*=\s*\[(.*?)\]\s*;", regex::escape(name));
        if let Ok(re) = Regex::new(&pattern) {
            if let Some(cap) = re.captures(html) {
                let mut urls: Vec<String> = Vec::new();
                for m in RE_URL_STR.captures_iter(&cap[1]) {
                    let u = m[1].to_string();
                    if !urls.contains(&u) {
                        urls.push(u);
                    }
                }
                if urls.len() > pages.len() {
                    pages = urls;
                }
            }
        }
    }
    if pages.is_empty() {
        for m in RE_TOKEN_IMG.find_iter(html) {
            let u = m.as_str().to_string();
            if !pages.contains(&u) {
                pages.push(u);
            }
        }
    }
    pages
}

#[allow(dead_code)]
pub fn _unused(_: &Html) {}
