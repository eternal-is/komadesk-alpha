# KomaDesk — Native (Rust)

The complete KomaDesk manga reading application, ported to **pure Rust**. One
self-contained binary embeds the entire UI, the three live source connectors,
the Referer image proxy, and a local SQLite database.

> Sources: **MangaHub** (`mangahub.io`, GraphQL + optional `x-mhub-access` token),
> **MangaGeko** (`mgeko.cc`, live HTML), **MangaKatana / MangaKakatana**
> (`mangakatana.com`, live HTML + tokenized chapter arrays).

---

## 1. Quick start (standalone native binary)

Requires only the Rust toolchain (https://rustup.rs) — no Node, no PostgreSQL,
no system webview dependencies.

```bash
cd native
cargo build --release
./target/release/komadesk            # serves the app and opens your browser
```

Options:

```bash
komadesk --port 4000          # default port is 31337 (auto-increments if busy)
komadesk --no-open            # don't auto-open a browser window
komadesk --data-dir ~/manga   # override the SQLite data directory
```

Your library, reading progress, history, and reader settings live in a single
SQLite file:

| Platform | Default data directory |
|----------|------------------------|
| Windows  | `%LOCALAPPDATA%\komadesk\komadesk.db` |
| macOS    | `~/Library/Application Support/komadesk/komadesk.db` |
| Linux    | `~/.local/share/komadesk/komadesk.db` |

Cross-compile for any laptop, e.g.:

```bash
rustup target add x86_64-pc-windows-msvc aarch64-apple-darwin
cargo build --release --target x86_64-pc-windows-msvc   # produces komadesk.exe
cargo build --release --target aarch64-apple-darwin     # Apple Silicon
```

## 2. Native window app (Tauri v2 desktop shell)

Wraps the exact same Rust core in a real desktop window with an icon, native
titlebar, and OS installers (`.exe` / `.msi`, `.app` / `.dmg`, `.AppImage` /
`.deb`).

```bash
# one-time platform prerequisites:
#   macOS:   xcode-select --install          (that's it)
#   Windows: Microsoft C++ Build Tools + WebView2 (already on Win10/11)
#   Ubuntu:  sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev
cargo install tauri-cli --locked
cd native/tauri-shell
cargo tauri build          # installers land in native/target/release/bundle/
cargo tauri dev            # dev mode with hot-reloadable window
```

Tip: run `cargo tauri icon path/to/square-icon.png` first to generate a proper
icon set for bundling.

## 3. What's inside

```
native/
├── Cargo.toml               # core crate (axum + reqwest + scraper + rusqlite)
├── seed-data.json           # curated MangaHub archive catalog (embedded)
├── assets/images/           # embedded cover art & manga ink pages
├── ui/                      # embedded zero-dependency web UI (hash-routed SPA)
│   ├── index.html
│   ├── app.css              # Obsidian OLED + vermilion theme
│   └── app.js               # Discover/Browse/Library/Detail/Reader/Settings
└── src/
    ├── main.rs              # CLI entrypoint (flags, banner, browser open)
    ├── lib.rs               # axum router + server bootstrap
    ├── api.rs               # all 16 REST endpoints (same contract as web app)
    ├── db.rs                # SQLite schema, migrations, idempotent seeding
    ├── models.rs            # shared types + seed structs
    ├── util.rs              # chapter parsing, SSRF guard, MIME sniffing (tested)
    └── sources/
        ├── mod.rs           # orchestration: parallel live fetch + cache fallback
        ├── mangakatana.rs   # mangakatana.com adapter
        ├── mangageko.rs     # mgeko.cc adapter
        └── mangahub.rs      # mangahub.io GraphQL adapter (token-aware)
```

### Feature parity with the web version

- Discover spotlight, Continue Reading with progress bars, unified live feed
- Browse: per-source tabs, Popular/Latest, genre chips, live search, pagination
- Ctrl+K command palette with multi-source search & direct-URL opening
- Series detail: save-to-library, statuses, Switch Source cross-provider
  lookup, chapter list with read/unread toggles, Mark All / Mark Previous
- Cinema reader: Long Strip / Single Page / Double-Page Spread (auto wide-page
  detection + cover offset), RTL/LTR, Fit Width/Height/Original, container
  width, zoom, page gap, brightness, warm tint, preload-ahead, auto-hiding
  pinnable HUD, page scrubber, chapter switcher, end-of-chapter navigation,
  full desktop keyboard shortcuts, per-page retry
- Library with statuses/favorites/categories, Check Updates, Updates feed,
  reading History, JSON backup export/import
- Referer-protected image proxy with SSRF allowlist + magic-byte MIME detection
  (MangaKatana tokenized `octet-stream` pages render correctly)

## 4. Configuration

Open **Sources & Settings** in the app to:

- toggle each source on/off, change mirror/base URLs and Referer headers
- paste a MangaHub `x-mhub-access` token (from your browser session on
  mangahub.io) to unlock live GraphQL search/detail/pages past Cloudflare
- set default reader mode, direction, scaling, width, brightness, preload count

## 5. Tests

```bash
cd native
cargo test        # chapter-number parsing, SSRF guard, MIME detection, URL joins
```
