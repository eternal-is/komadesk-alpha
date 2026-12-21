pub mod api;
pub mod db;
pub mod models;
pub mod sources;
pub mod util;

use api::AppState;
use anyhow::{Context, Result};
use axum::{
    routing::{get, patch, post},
    Router,
};
use std::net::TcpListener;
use std::sync::{Arc, Mutex};

pub fn build_router(state: Arc<AppState>) -> Router {
    Router::new()
        .route("/", get(api::ui_index))
        .route("/app.css", get(api::ui_css))
        .route("/app.js", get(api::ui_js))
        .route("/images/{name}", get(api::ui_image))
        .route("/api/health", get(api::health))
        .route("/api/sources", get(api::get_sources).patch(api::patch_source))
        .route("/api/browse", get(api::browse))
        .route("/api/manga/{source}/{slug}", get(api::manga_detail))
        .route(
            "/api/manga/{source}/{slug}/chapters/{chapterId}",
            get(api::chapter_pages),
        )
        .route("/api/proxy/image", get(api::proxy_image))
        .route(
            "/api/library",
            get(api::get_library)
                .post(api::post_library)
                .delete(api::delete_library),
        )
        .route("/api/library/refresh", post(api::refresh_library))
        .route(
            "/api/library/{id}",
            patch(api::patch_library_item).delete(api::delete_library_item),
        )
        .route("/api/progress", get(api::get_progress).post(api::post_progress))
        .route("/api/chapters/mark", post(api::mark_chapters))
        .route(
            "/api/history",
            get(api::get_history).delete(api::delete_history),
        )
        .route("/api/updates", get(api::get_updates))
        .route(
            "/api/settings",
            get(api::get_settings).patch(api::patch_settings),
        )
        .route(
            "/api/backup",
            get(api::export_backup).post(api::import_backup),
        )
        .fallback(get(api::ui_index))
        .with_state(state)
}

pub fn build_state() -> Result<Arc<AppState>> {
    let conn = db::open_db().context("open database")?;
    let http = reqwest::Client::builder()
        .user_agent(util::DESKTOP_UA)
        .redirect(reqwest::redirect::Policy::limited(5))
        .connect_timeout(std::time::Duration::from_millis(8000))
        .build()
        .context("build http client")?;
    Ok(Arc::new(AppState {
        db: Arc::new(Mutex::new(conn)),
        http,
    }))
}

fn bind_first_available(port_start: u16) -> Result<(TcpListener, u16)> {
    for port in port_start..port_start.saturating_add(64) {
        if let Ok(listener) = TcpListener::bind(("127.0.0.1", port)) {
            return Ok((listener, port));
        }
    }
    anyhow::bail!("no free port in range {}..{}", port_start, port_start + 64)
}

/// Standalone native mode: serve the full app on localhost and open the browser.
pub async fn run_cli(port_start: u16, open_browser: bool) -> Result<u16> {
    let state = build_state()?;
    let app = build_router(state);
    let (listener, port) = bind_first_available(port_start)?;
    let url = format!("http://127.0.0.1:{}", port);

    eprintln!();
    eprintln!("  ██╗  ██╗ ██████╗ ███╗   ███╗ █████╗ ");
    eprintln!("  ██║ ██╔╝██╔═══██╗████╗ ████║██╔══██╗");
    eprintln!("  █████╔╝ ██║   ██║██╔████╔██║███████║");
    eprintln!("  ██╔═██╗ ██║   ██║██║╚██╔╝██║██╔══██║");
    eprintln!("  ██║  ██╗╚██████╔╝██║ ╚═╝ ██║██║  ██║");
    eprintln!("  ╚═╝  ╚═╝ ╚═════╝ ╚═╝     ╚═╝╚═╝  ╚═╝  Desk v1.0 (native Rust build)");
    eprintln!();
    eprintln!("  ➜ Local:    {}", url);
    eprintln!("  ➜ Database: {}", db::data_dir().join("komadesk.db").display());
    eprintln!("  ➜ Sources:  MangaHub · MangaGeko (mgeko.cc) · MangaKatana (mangakatana.com)");
    eprintln!();
    eprintln!("  Press Ctrl+C to quit.");

    if open_browser {
        let _ = webbrowser::open(&url);
    }

    let std_listener = listener;
    std_listener.set_nonblocking(true)?;
    let tokio_listener = tokio::net::TcpListener::from_std(std_listener)?;
    axum::serve(tokio_listener, app).await?;
    Ok(port)
}

/// Used by the optional Tauri desktop shell: starts the server on a background
/// thread with its own Tokio runtime and returns the bound port.
pub fn serve_background(port_start: u16) -> u16 {
    let (tx, rx) = std::sync::mpsc::channel::<u16>();
    std::thread::spawn(move || {
        let rt = tokio::runtime::Runtime::new().expect("tokio runtime");
        rt.block_on(async move {
            let state = match build_state() {
                Ok(s) => s,
                Err(e) => {
                    eprintln!("KomaDesk: failed to init state: {e}");
                    return;
                }
            };
            let app = build_router(state);
            let (listener, port) = match bind_first_available(port_start) {
                Ok(v) => v,
                Err(e) => {
                    eprintln!("KomaDesk: no free port: {e}");
                    return;
                }
            };
            let _ = tx.send(port);
            listener.set_nonblocking(true).expect("nonblocking");
            let tokio_listener = tokio::net::TcpListener::from_std(listener).expect("tokio listener");
            let _ = axum::serve(tokio_listener, app).await;
        });
    });
    rx.recv_timeout(std::time::Duration::from_secs(15))
        .unwrap_or(port_start)
}
