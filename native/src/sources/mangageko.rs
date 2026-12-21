use crate::models::{ChapterInfo, MangaDetail, MangaSummary, SourceConfig};
use crate::util::{clean_text, extract_chapter_number, format_chapter_label, normalize_url, pick_fallback_cover};
use once_cell::sync::Lazy;
use regex::Regex;
use scraper::{Html, Selector};

static SEL_NOVEL_ITEM: Lazy<Selector> =
    Lazy::new(|| Selector::parse("li.novel-item, .novel-list .novel-item, article.novel-item").unwrap());
static SEL_MANGA_LINK: Lazy<Selector> = Lazy::new(|| Selector::parse("a[href*=\"/manga/\"]").unwrap());
static SEL_NOVEL_TITLE: Lazy<Selector> = Lazy::new(|| Selector::parse(".novel-title").unwrap());
static SEL_COVER_IMG: Lazy<Selector> =
    Lazy::new(|| Selector::parse("figure img, .cover-wrap img, img.lazy").unwrap());
static SEL_CHAPTER_TITLE: Lazy<Selector> = Lazy::new(|| Selector::parse(".chapter-title").unwrap());
static SEL_STATS_STRONG: Lazy<Selector> = Lazy::new(|| Selector::parse(".novel-stats strong").unwrap());
static SEL_H6: Lazy<Selector> = Lazy::new(|| Selector::parse("h6").unwrap());
static SEL_SCORE: Lazy<Selector> = Lazy::new(|| Selector::parse(".score").unwrap());
static SEL_STATS_SPAN: Lazy<Selector> = Lazy::new(|| Selector::parse(".novel-stats span").unwrap());
static SEL_SUMMARY: Lazy<Selector> = Lazy::new(|| Selector::parse(".summary").unwrap());
static SEL_FLAG_IMG: Lazy<Selector> = Lazy::new(|| Selector::parse("img[src*=\"-sv.svg\"]").unwrap());

static SEL_H1_TITLE: Lazy<Selector> =
    Lazy::new(|| Selector::parse("h1.novel-title, h1[itemprop='name']").unwrap());
static SEL_ALT_TITLE: Lazy<Selector> = Lazy::new(|| Selector::parse(".alternative-title").unwrap());
static SEL_AUTHOR_IP: Lazy<Selector> = Lazy::new(|| Selector::parse("[itemprop='author']").unwrap());
static SEL_AUTHOR_A: Lazy<Selector> = Lazy::new(|| Selector::parse(".author a").unwrap());
static SEL_DETAIL_COVER: Lazy<Selector> = Lazy::new(|| {
    Selector::parse(".fixed-img .cover img, .novel-header img.lazy, figure.cover img").unwrap()
});
static SEL_CATEGORIES_A: Lazy<Selector> = Lazy::new(|| Selector::parse(".categories a").unwrap());
static SEL_HEADER_STATS: Lazy<Selector> =
    Lazy::new(|| Selector::parse(".header-stats .ongoing, .header-stats .completed, .header-stats strong").unwrap());
static SEL_RATING: Lazy<Selector> = Lazy::new(|| Selector::parse(".rating-star strong, .score").unwrap());
static SEL_DESCRIPTION: Lazy<Selector> = Lazy::new(|| Selector::parse(".description").unwrap());
static SEL_CHAPTER_LINKS: Lazy<Selector> =
    Lazy::new(|| Selector::parse("ul.chapter-list li a, a[href*=\"/reader/\"]").unwrap());
static SEL_CH_TIME: Lazy<Selector> = Lazy::new(|| Selector::parse("time.chapter-update, time").unwrap());
static SEL_READER_IMGS: Lazy<Selector> = Lazy::new(|| {
    Selector::parse("#chapter-reader img.mgr-page, #chapter-reader img, section.page-in img").unwrap()
});

static RE_SLUG: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)/manga/([^/?#]+)").unwrap());
static RE_READER_ID: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)/reader/[^/]+/([^/?#]+)").unwrap());

fn resolve_cover(raw: &str, base: &str, slug: &str) -> String {
    if raw.is_empty() || raw.contains("loading.gif") || raw.contains("default-placeholder") {
        return pick_fallback_cover(slug).to_string();
    }
    let n = normalize_url(raw, base);
    if n.is_empty() { pick_fallback_cover(slug).to_string() } else { n }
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

    for el in doc.select(&SEL_NOVEL_ITEM) {
        let link = match el.select(&SEL_MANGA_LINK).next() {
            Some(l) => l,
            None => continue,
        };
        let href = link.value().attr("href").unwrap_or("");
        let slug = extract_slug(href);
        if slug.is_empty() || seen.contains(&slug) {
            continue;
        }
        let title = el
            .select(&SEL_NOVEL_TITLE)
            .next()
            .map(|t| clean_text(&t.text().collect::<String>()))
            .filter(|t| !t.is_empty())
            .or_else(|| link.value().attr("title").map(clean_text))
            .filter(|t| !t.is_empty())
            .or_else(|| {
                el.select(&SEL_COVER_IMG)
                    .next()
                    .and_then(|i| i.value().attr("alt").map(clean_text))
            })
            .unwrap_or_default();
        if title.is_empty() {
            continue;
        }
        seen.insert(slug.clone());

        let cover_raw = el
            .select(&SEL_COVER_IMG)
            .next()
            .and_then(|i| i.value().attr("data-src").or_else(|| i.value().attr("src")))
            .unwrap_or("");
        let cover_url = resolve_cover(cover_raw, base_url, &slug);

        let ch_raw = {
            let t1 = el
                .select(&SEL_CHAPTER_TITLE)
                .next()
                .map(|e| clean_text(&e.text().collect::<String>()))
                .unwrap_or_default();
            if !t1.is_empty() {
                t1
            } else {
                el.select(&SEL_STATS_STRONG)
                    .next()
                    .map(|e| clean_text(&e.text().collect::<String>()))
                    .unwrap_or_default()
            }
        };
        let ch_num = extract_chapter_number(&ch_raw, 0.0);
        let latest_chapter_text = if ch_num > 0.0 {
            format_chapter_label(ch_num)
        } else {
            ch_raw.replace("-eng-li", "").trim().to_string()
        };

        let author = el
            .select(&SEL_H6)
            .next()
            .map(|e| clean_text(&e.text().collect::<String>()))
            .unwrap_or_default()
            .replacen("Author(S):", "", 1)
            .trim()
            .to_string();

        let rating = el
            .select(&SEL_SCORE)
            .next()
            .map(|e| clean_text(&e.text().collect::<String>()))
            .and_then(|t| t.chars().filter(|c| c.is_ascii_digit() || *c == '.').collect::<String>().parse::<f64>().ok())
            .filter(|r| *r > 0.0 && *r <= 5.0)
            .unwrap_or(4.6);

        let updated_text = el
            .select(&SEL_STATS_SPAN)
            .next()
            .map(|e| clean_text(&e.text().collect::<String>()))
            .unwrap_or_default()
            .replacen("update", "", 1)
            .replacen("Added", "", 1)
            .trim()
            .to_string();

        let description = el
            .select(&SEL_SUMMARY)
            .next()
            .map(|e| clean_text(&e.text().collect::<String>()))
            .unwrap_or_default();

        let flag_src = el
            .select(&SEL_FLAG_IMG)
            .next()
            .and_then(|i| i.value().attr("src").map(|s| s.to_string()))
            .unwrap_or_default()
            .to_lowercase();
        let format = if flag_src.contains("manhua") {
            "Manhua"
        } else if flag_src.contains("manga") {
            "Manga"
        } else {
            "Manhwa"
        }
        .to_string();

        items.push(MangaSummary {
            source_id: "mangageko".into(),
            external_slug: slug.clone(),
            source_url: normalize_url(href, base_url),
            title,
            cover_url,
            fallback_cover: pick_fallback_cover(&slug).to_string(),
            author,
            status: "Ongoing".into(),
            format,
            rating,
            latest_chapter_text,
            latest_chapter_num: ch_num,
            description,
            updated_text,
            is_live: true,
            ..Default::default()
        });
    }

    // Prefer entries with parsed chapter numbers first when scraping the jumbo feed
    let with_ch: Vec<_> = items.iter().filter(|i| i.latest_chapter_num > 0.0).cloned().collect();
    if with_ch.len() >= 12 {
        let without: Vec<_> = items.into_iter().filter(|i| i.latest_chapter_num == 0.0).collect();
        return with_ch.into_iter().chain(without).collect();
    }
    items
}

pub fn browse_urls(source: &SourceConfig, mode: &str, page: u32, genre: &str) -> Vec<String> {
    let base = source.base_url.trim_end_matches('/');
    if !genre.is_empty() && genre != "all" {
        vec![
            format!("{}/browse-comics/?genre_included={}&results={}&minchaps=0", base, urlencoding::encode(genre), page),
            format!("{}/jumbo/manga/?page={}", base, page),
        ]
    } else if mode == "popular" {
        vec![
            format!("{}/jumbo/manga/?page={}&order=popular", base, page),
            format!("{}/jumbo/manga/?page={}", base, page),
        ]
    } else {
        vec![format!("{}/jumbo/manga/?page={}", base, page)]
    }
}

pub fn search_url(source: &SourceConfig, query: &str) -> String {
    format!(
        "{}/search/?search={}",
        source.base_url.trim_end_matches('/'),
        urlencoding::encode(query.trim())
    )
}

pub fn detail_url(source: &SourceConfig, slug: &str) -> String {
    format!("{}/manga/{}/", source.base_url.trim_end_matches('/'), slug)
}

pub fn all_chapters_url(source: &SourceConfig, slug: &str) -> String {
    format!("{}/manga/{}/all-chapters/", source.base_url.trim_end_matches('/'), slug)
}

pub fn reader_url(source: &SourceConfig, chapter_id: &str) -> String {
    format!("{}/reader/en/{}/", source.base_url.trim_end_matches('/'), chapter_id)
}

pub fn parse_detail(detail_html: &str, chapters_html: &str, slug: &str, base_url: &str) -> Option<MangaDetail> {
    let doc = Html::parse_document(detail_html);
    let title = doc
        .select(&SEL_H1_TITLE)
        .next()
        .map(|e| clean_text(&e.text().collect::<String>()))
        .unwrap_or_default();
    if title.is_empty() {
        return None;
    }

    let alt_titles = doc
        .select(&SEL_ALT_TITLE)
        .next()
        .map(|e| clean_text(&e.text().collect::<String>()))
        .unwrap_or_default();

    let author = doc
        .select(&SEL_AUTHOR_IP)
        .next()
        .map(|e| clean_text(&e.text().collect::<String>()))
        .or_else(|| {
            doc.select(&SEL_AUTHOR_A)
                .next()
                .map(|e| clean_text(&e.text().collect::<String>()))
        })
        .unwrap_or_else(|| "Unknown".into())
        .trim_end_matches(',')
        .trim()
        .to_string();

    let cover_raw = doc
        .select(&SEL_DETAIL_COVER)
        .next()
        .and_then(|i| i.value().attr("data-src").or_else(|| i.value().attr("src")))
        .unwrap_or("");
    let cover_url = resolve_cover(cover_raw, base_url, slug);

    let mut genres: Vec<String> = Vec::new();
    for g in doc.select(&SEL_CATEGORIES_A) {
        let t = clean_text(&g.text().collect::<String>());
        if !t.is_empty() && !genres.contains(&t) {
            genres.push(t);
        }
    }

    let status_raw = doc
        .select(&SEL_HEADER_STATS)
        .map(|e| clean_text(&e.text().collect::<String>()))
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase();
    let status = if status_raw.contains("completed") {
        "Completed"
    } else if status_raw.contains("hiatus") {
        "Hiatus"
    } else {
        "Ongoing"
    }
    .to_string();

    let rating = doc
        .select(&SEL_RATING)
        .next()
        .map(|e| clean_text(&e.text().collect::<String>()))
        .and_then(|t| t.chars().filter(|c| c.is_ascii_digit() || *c == '.').collect::<String>().parse::<f64>().ok())
        .filter(|r| *r > 0.0 && *r <= 5.0)
        .unwrap_or(4.7);

    let mut description = doc
        .select(&SEL_DESCRIPTION)
        .next()
        .map(|e| clean_text(&e.text().collect::<String>()))
        .unwrap_or_default();
    if let Some((_, after)) = description.split_once("The Summary is") {
        if after.trim().len() > 20 {
            description = after.trim().to_string();
        }
    }

    let mut chapters: Vec<ChapterInfo> = Vec::new();
    let mut seen = std::collections::HashSet::new();
    let ch_doc = Html::parse_document(chapters_html);
    for a in ch_doc.select(&SEL_CHAPTER_LINKS) {
        let href = a.value().attr("href").unwrap_or("");
        let external_id = match RE_READER_ID.captures(href) {
            Some(c) => c[1].trim_end_matches('/').to_string(),
            None => continue,
        };
        if external_id.is_empty() || seen.contains(&external_id) {
            continue;
        }
        seen.insert(external_id.clone());
        let raw_title = a
            .select(&SEL_CHAPTER_TITLE)
            .next()
            .map(|e| clean_text(&e.text().collect::<String>()))
            .filter(|t| !t.is_empty())
            .unwrap_or_else(|| external_id.clone());
        let cleaned = raw_title
            .replace("-eng-li", "")
            .replace("-raw", "")
            .trim()
            .to_string();
        let num = extract_chapter_number(if cleaned.is_empty() { &external_id } else { &cleaned }, 0.0);
        let published_text = a
            .select(&SEL_CH_TIME)
            .next()
            .map(|e| clean_text(&e.text().collect::<String>()))
            .unwrap_or_default();
        chapters.push(ChapterInfo {
            external_id,
            source_url: normalize_url(href, base_url),
            chapter_number: num,
            chapter_label: if num > 0.0 { format_chapter_label(num) } else { cleaned.clone() },
            title: if num > 0.0 { format!("Chapter {}", if num.fract() == 0.0 { format!("{}", num as i64) } else { format!("{}", num) }) } else { cleaned },
            scanlator: "MangaGeko".into(),
            published_text,
            ..Default::default()
        });
    }
    chapters.sort_by(|a, b| b.chapter_number.partial_cmp(&a.chapter_number).unwrap_or(std::cmp::Ordering::Equal));
    let latest = chapters.first();

    let format = if genres.iter().any(|g| g.to_lowercase().contains("manhua")) {
        "Manhua"
    } else if genres.iter().any(|g| g.to_lowercase().contains("manga")) {
        "Manga"
    } else {
        "Manhwa"
    }
    .to_string();

    Some(MangaDetail {
        summary: MangaSummary {
            source_id: "mangageko".into(),
            external_slug: slug.into(),
            source_url: detail_url(
                &SourceConfig {
                    id: "mangageko".into(),
                    name: "MangaGeko".into(),
                    display_alias: "mgeko.cc".into(),
                    badge_code: "MG".into(),
                    accent_color: "#22C55E".into(),
                    base_url: base_url.into(),
                    api_url: None,
                    referer_url: format!("{}/", base_url),
                    description: String::new(),
                    enabled: true,
                    auth_token: None,
                    custom_cookie: None,
                    status: "online".into(),
                    status_note: String::new(),
                    last_latency_ms: None,
                    last_checked_at: None,
                },
                slug,
            ),
            title,
            cover_url,
            fallback_cover: pick_fallback_cover(slug).to_string(),
            author,
            status,
            format,
            genres: genres.into_iter().take(12).collect(),
            rating,
            latest_chapter_text: latest.map(|c| c.chapter_label.clone()).unwrap_or_default(),
            latest_chapter_num: latest.map(|c| c.chapter_number).unwrap_or(0.0),
            description,
            is_live: true,
            ..Default::default()
        },
        alt_titles,
        chapters,
        live_fetch_mode: "live".into(),
        ..Default::default()
    })
}

/// Extract vertical-strip page images from the MangaGeko reader page.
pub fn extract_pages(html: &str, base_url: &str) -> Vec<String> {
    let doc = Html::parse_document(html);
    let mut pages: Vec<String> = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for img in doc.select(&SEL_READER_IMGS) {
        let raw = img
            .value()
            .attr("src")
            .or_else(|| img.value().attr("data-src"))
            .unwrap_or("");
        let resolved = normalize_url(raw, base_url);
        if resolved.is_empty() {
            continue;
        }
        let lower = resolved.to_lowercase();
        if lower.contains("loading.gif")
            || lower.contains("placeholder")
            || lower.contains("credits-mgeko")
            || lower.contains("/static/")
            || lower.ends_with(".svg")
        {
            continue;
        }
        if seen.insert(resolved.clone()) {
            pages.push(resolved);
        }
    }
    pages
}
