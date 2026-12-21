use once_cell::sync::Lazy;
use regex::Regex;
use reqwest::Url;

pub const DESKTOP_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

static RE_EXPLICIT_CH: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"(?i)(?:chapter|ch\.?|ep\.?|episode|\bc)[\s._-]*(\d+(?:\.\d+)?)").unwrap());
static RE_ANY_NUM: Lazy<Regex> = Lazy::new(|| Regex::new(r"(\d+(?:\.\d+)?)").unwrap());
static RE_WS: Lazy<Regex> = Lazy::new(|| Regex::new(r"\s+").unwrap());

pub fn clean_text(s: &str) -> String {
    let replaced = s.replace('\u{00a0}', " ");
    RE_WS.replace_all(replaced.trim(), " ").to_string()
}

/// Parse a chapter number out of labels like "Chapter 945-eng-li" or "ch 12.5".
pub fn extract_chapter_number(label: &str, fallback: f64) -> f64 {
    let cleaned = label
        .replace("-eng-li", "")
        .replace("eng-li", "")
        .replace(',', ".");
    if let Some(cap) = RE_EXPLICIT_CH.captures(&cleaned) {
        if let Ok(n) = cap[1].parse::<f64>() {
            return n;
        }
    }
    if let Some(cap) = RE_ANY_NUM.captures(&cleaned) {
        if let Ok(n) = cap[1].parse::<f64>() {
            return n;
        }
    }
    fallback
}

pub fn format_chapter_label(num: f64) -> String {
    if num > 0.0 {
        let s = if num.fract() == 0.0 {
            format!("{}", num as i64)
        } else {
            format!("{}", num)
        };
        format!("Ch. {}", s)
    } else {
        "Ch. 0".to_string()
    }
}

/// Resolve relative or protocol-relative URLs against a base URL.
pub fn normalize_url(raw: &str, base: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.starts_with("data:") {
        return String::new();
    }
    let candidate = if trimmed.starts_with("//") {
        format!("https:{}", trimmed)
    } else {
        trimmed.to_string()
    };
    if Url::parse(&candidate).is_ok() {
        return candidate;
    }
    if let Ok(base_url) = Url::parse(base) {
        if let Ok(joined) = base_url.join(trimmed) {
            return joined.to_string();
        }
    }
    trimmed.to_string()
}

pub fn pick_fallback_cover(seed: &str) -> &'static str {
    const COVERS: [&str; 6] = [
        "/images/cover-kurogane.png",
        "/images/cover-abyss.png",
        "/images/cover-vermilion.png",
        "/images/cover-starlight.png",
        "/images/cover-ashen.png",
        "/images/cover-lotus.png",
    ];
    let mut hash: u32 = 0;
    for b in seed.bytes() {
        hash = hash.wrapping_mul(31).wrapping_add(b as u32);
    }
    COVERS[(hash as usize) % COVERS.len()]
}

/// Detect true image MIME from magic bytes (MangaKatana CDN serves octet-stream).
pub fn detect_image_mime(bytes: &[u8], url: &str, header: Option<&str>) -> &'static str {
    if bytes.len() >= 4 {
        if bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF {
            return "image/jpeg";
        }
        if bytes[0] == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47 {
            return "image/png";
        }
        if bytes[0] == 0x47 && bytes[1] == 0x49 && bytes[2] == 0x46 && bytes[3] == 0x38 {
            return "image/gif";
        }
        if bytes.len() >= 12
            && &bytes[0..4] == b"RIFF"
            && &bytes[8..12] == b"WEBP"
        {
            return "image/webp";
        }
        if bytes.len() >= 12 && &bytes[4..8] == b"ftyp" {
            return "image/avif";
        }
    }
    if let Some(h) = header {
        let h = h.split(';').next().unwrap_or("").trim();
        if h.starts_with("image/") {
            return match h {
                "image/jpeg" => "image/jpeg",
                "image/png" => "image/png",
                "image/gif" => "image/gif",
                "image/webp" => "image/webp",
                "image/avif" => "image/avif",
                "image/svg+xml" => "image/svg+xml",
                _ => "image/jpeg",
            };
        }
    }
    let lower = url.to_lowercase();
    if lower.contains(".webp") {
        "image/webp"
    } else if lower.contains(".png") {
        "image/png"
    } else if lower.contains(".gif") {
        "image/gif"
    } else if lower.contains(".avif") {
        "image/avif"
    } else {
        "image/jpeg"
    }
}

static RE_IP_HOST: Lazy<Regex> = Lazy::new(|| Regex::new(r"^\d+\.\d+\.\d+\.\d+$").unwrap());
static RE_GENERIC_CDN: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"(?i)^imgsrv\d*\.[a-z0-9-]+$").unwrap());
static RE_MANGA_HOST: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"(?i)mgeko|mangakatana|mghcdn|mghub|mangahub").unwrap());

const ALLOWED_HOST_SUFFIXES: [&str; 23] = [
    "mangakatana.com",
    "mgeko.cc",
    "mgeko.com",
    "mangageko.com",
    "imgsrv1.com",
    "imgsrv2.com",
    "imgsrv3.com",
    "imgsrv4.com",
    "imgsrv5.com",
    "imgsrv6.com",
    "imgsrv.com",
    "mangahub.io",
    "mghcdn.com",
    "mghubcdn.com",
    "wp.com",
    "imgur.com",
    "blogspot.com",
    "googleusercontent.com",
    "kakaocdn.net",
    "mangadex.org",
    "mangadex.network",
    "b-cdn.net",
    "imgchest.com",
];

/// SSRF protection for the image proxy: only allow known manga/CDN hosts and
/// reject loopback, private, or IP-literal hosts.
pub fn is_allowed_proxy_url(raw: &str) -> Option<Url> {
    let parsed = Url::parse(raw).ok()?;
    let scheme = parsed.scheme();
    if scheme != "https" && scheme != "http" {
        return None;
    }
    let host = parsed.host_str()?.to_lowercase();
    if host == "localhost"
        || host.ends_with(".local")
        || host.ends_with(".internal")
        || host.contains(':')
        || RE_IP_HOST.is_match(&host)
    {
        return None;
    }
    let allowed = ALLOWED_HOST_SUFFIXES
        .iter()
        .any(|s| host == *s || host.ends_with(&format!(".{}", s)));
    let generic = RE_GENERIC_CDN.is_match(&host) || RE_MANGA_HOST.is_match(&host);
    if !allowed && !generic {
        return None;
    }
    Some(parsed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chapter_number_extraction() {
        assert_eq!(extract_chapter_number("Chapter 945-eng-li", 0.0), 945.0);
        assert_eq!(extract_chapter_number("Ch. 12.5", 0.0), 12.5);
        assert_eq!(extract_chapter_number("magic-emperor-mg1-chapter-12-eng-li", 0.0), 12.0);
        assert_eq!(extract_chapter_number("Update chapter 2", 0.0), 2.0);
    }

    #[test]
    fn proxy_url_guards() {
        assert!(is_allowed_proxy_url("http://127.0.0.1:3000/api/health").is_none());
        assert!(is_allowed_proxy_url("http://localhost/x.jpg").is_none());
        assert!(is_allowed_proxy_url("https://example.com/secret.jpg").is_none());
        assert!(is_allowed_proxy_url("https://i1.mangakatana.com/token/x/0.jpg").is_some());
        assert!(is_allowed_proxy_url("https://imgsrv5.com/sv2/comic/x/0.jpg").is_some());
    }

    #[test]
    fn mime_detection() {
        let jpg = [0xFFu8, 0xD8, 0xFF, 0xE0, 0x10];
        assert_eq!(detect_image_mime(&jpg, "https://i1.mangakatana.com/x.jpg", Some("application/octet-stream")), "image/jpeg");
        let png = [0x89u8, 0x50, 0x4E, 0x47];
        assert_eq!(detect_image_mime(&png, "https://x.mgeko.cc/a", None), "image/png");
    }

    #[test]
    fn url_normalization() {
        assert_eq!(
            normalize_url("/manga/solo/", "https://www.mgeko.cc"),
            "https://www.mgeko.cc/manga/solo/"
        );
        assert_eq!(
            normalize_url("//imgsrv5.com/a.webp", "https://www.mgeko.cc"),
            "https://imgsrv5.com/a.webp"
        );
    }
}
