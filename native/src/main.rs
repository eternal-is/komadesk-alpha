use anyhow::Result;

#[tokio::main]
async fn main() -> Result<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let mut port: u16 = 31337;
    let mut open_browser = true;

    let mut i = 0;
    while i < args.len() {
        match args[i].as_str() {
            "--port" | "-p" => {
                if let Some(v) = args.get(i + 1) {
                    if let Ok(p) = v.parse::<u16>() {
                        port = p;
                    }
                    i += 1;
                }
            }
            "--no-open" => open_browser = false,
            "--data-dir" => {
                if let Some(v) = args.get(i + 1) {
                    std::env::set_var("KOMADESK_DATA_DIR", v);
                    i += 1;
                }
            }
            "--help" | "-h" => {
                eprintln!("KomaDesk — native desktop manga reader");
                eprintln!();
                eprintln!("USAGE:");
                eprintln!("    komadesk [OPTIONS]");
                eprintln!();
                eprintln!("OPTIONS:");
                eprintln!("    -p, --port <PORT>      Local port to serve on (default: 31337)");
                eprintln!("        --no-open          Do not auto-open the app window/browser");
                eprintln!("        --data-dir <DIR>   Override SQLite data directory");
                eprintln!("    -h, --help             Print help");
                return Ok(());
            }
            _ => {}
        }
        i += 1;
    }

    komadesk_core::run_cli(port, open_browser).await?;
    Ok(())
}
