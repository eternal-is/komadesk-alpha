use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct MangaSummary {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id: Option<i64>,
    pub source_id: String,
    pub external_slug: String,
    pub source_url: String,
    pub title: String,
    pub cover_url: String,
    pub fallback_cover: String,
    #[serde(default)]
    pub author: String,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub format: String,
    #[serde(default)]
    pub genres: Vec<String>,
    #[serde(default)]
    pub rating: f64,
    #[serde(default)]
    pub latest_chapter_text: String,
    #[serde(default)]
    pub latest_chapter_num: f64,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub updated_text: String,
    #[serde(default)]
    pub is_live: bool,
    #[serde(default)]
    pub in_library: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reading_status: Option<String>,
    #[serde(default)]
    pub unread_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct ChapterInfo {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id: Option<i64>,
    pub external_id: String,
    pub source_url: String,
    pub chapter_number: f64,
    pub chapter_label: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub scanlator: String,
    #[serde(default)]
    pub published_text: String,
    #[serde(default)]
    pub page_count: i64,
    #[serde(default)]
    pub is_read: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub page_index: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub total_pages: Option<i64>,
    #[serde(default)]
    pub completed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct MangaDetail {
    #[serde(flatten)]
    pub summary: MangaSummary,
    #[serde(default)]
    pub alt_titles: String,
    #[serde(default)]
    pub artist: String,
    #[serde(default)]
    pub chapters: Vec<ChapterInfo>,
    #[serde(default)]
    pub live_fetch_mode: String,
    #[serde(default)]
    pub live_message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SourceConfig {
    pub id: String,
    pub name: String,
    pub display_alias: String,
    pub badge_code: String,
    pub accent_color: String,
    pub base_url: String,
    pub api_url: Option<String>,
    pub referer_url: String,
    pub description: String,
    pub enabled: bool,
    pub auth_token: Option<String>,
    pub custom_cookie: Option<String>,
    pub status: String,
    pub status_note: String,
    pub last_latency_ms: Option<i64>,
    pub last_checked_at: Option<i64>,
}

// ---------- Seed JSON structures (exported from the web app's seed-data.ts) ----------

#[derive(Debug, Deserialize)]
pub struct SeedFile {
    pub sources: Vec<SeedSource>,
    pub manga: Vec<SeedManga>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SeedSource {
    pub id: String,
    pub name: String,
    pub display_alias: String,
    pub badge_code: String,
    pub accent_color: String,
    pub base_url: String,
    pub api_url: Option<String>,
    pub referer_url: String,
    pub description: String,
    pub enabled: bool,
    pub status: String,
    pub status_note: String,
    pub last_latency_ms: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub struct SeedManga {
    #[serde(rename = "sourceId")]
    pub source_id: String,
    #[serde(rename = "externalSlug")]
    pub external_slug: String,
    #[serde(rename = "sourceUrl")]
    pub source_url: String,
    pub title: String,
    #[serde(default, rename = "altTitles")]
    pub alt_titles: String,
    #[serde(default)]
    pub author: String,
    #[serde(default)]
    pub artist: String,
    #[serde(default)]
    pub description: String,
    #[serde(rename = "coverUrl")]
    pub cover_url: String,
    #[serde(default, rename = "fallbackCover")]
    pub fallback_cover: String,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub format: String,
    #[serde(default)]
    pub genres: Vec<String>,
    #[serde(default)]
    pub rating: f64,
    #[serde(default)]
    pub year: Option<i64>,
    #[serde(default, rename = "latestChapterText")]
    pub latest_chapter_text: String,
    #[serde(default, rename = "latestChapterNum")]
    pub latest_chapter_num: f64,
    #[serde(default, rename = "isShowcase")]
    pub is_showcase: bool,
    #[serde(default, rename = "inLibrary")]
    pub in_library: Option<SeedLibrary>,
    #[serde(default)]
    pub chapters: Vec<SeedChapter>,
}

#[derive(Debug, Deserialize)]
pub struct SeedLibrary {
    #[serde(rename = "readingStatus")]
    pub reading_status: String,
    #[serde(default)]
    pub category: String,
    #[serde(default)]
    pub favorite: bool,
    #[serde(default, rename = "readUpTo")]
    pub read_up_to: f64,
    #[serde(default, rename = "inProgressChapter")]
    pub in_progress_chapter: Option<SeedProgress>,
}

#[derive(Debug, Deserialize)]
pub struct SeedProgress {
    #[serde(rename = "chapterNumber")]
    pub chapter_number: f64,
    #[serde(rename = "pageIndex")]
    pub page_index: i64,
    #[serde(rename = "totalPages")]
    pub total_pages: i64,
    #[serde(rename = "hoursAgo")]
    pub hours_ago: i64,
}

#[derive(Debug, Deserialize)]
pub struct SeedChapter {
    #[serde(rename = "externalId")]
    pub external_id: String,
    #[serde(rename = "sourceUrl")]
    pub source_url: String,
    #[serde(rename = "chapterNumber")]
    pub chapter_number: f64,
    #[serde(rename = "chapterLabel")]
    pub chapter_label: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub scanlator: String,
    #[serde(default, rename = "publishedText")]
    pub published_text: String,
    #[serde(default, rename = "daysAgo")]
    pub days_ago: i64,
    #[serde(default)]
    pub pages: Option<Vec<String>>,
}

pub const SHOWCASE_INK_PAGES: [&str; 6] = [
    "/images/manga-page-01.png",
    "/images/manga-page-02.png",
    "/images/manga-page-03.png",
    "/images/manga-page-04.png",
    "/images/manga-page-02.png",
    "/images/manga-page-03.png",
];

pub fn now_millis() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

pub const DEFAULT_SETTINGS_JSON: &str = r#"{
  "id": 1,
  "readingMode": "long_strip",
  "readingDirection": "rtl",
  "fitMode": "fit_width",
  "maxWidthPx": 980,
  "zoomPercent": 100,
  "pageGapPx": 6,
  "doublePageOffset": true,
  "preloadCount": 4,
  "brightness": 100,
  "warmTint": false,
  "autoHideHud": true,
  "showPageNumberBadge": true,
  "sidebarCollapsed": false
}"#;
