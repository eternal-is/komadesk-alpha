//! Shared desktop entry used by both the binary and (optionally) mobile builds.

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            // Start the embedded KomaDesk Rust core (scrapers + SQLite + image proxy
            // + bundled UI) on a background thread, then point the native window at it.
            let port = komadesk_core::serve_background(31337);
            let url = format!("http://127.0.0.1:{}/", port)
                .parse()
                .expect("valid loopback url");

            tauri::WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::External(url))
                .title("KomaDesk")
                .inner_size(1460.0, 920.0)
                .min_inner_size(1024.0, 640.0)
                .resizable(true)
                .fullscreen(false)
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running KomaDesk desktop shell");
}
