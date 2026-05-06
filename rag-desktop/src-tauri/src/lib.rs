#[cfg(not(debug_assertions))]
use tauri_plugin_shell::ShellExt;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Kill any previously running Filemind instance (and its backend) before starting fresh.
    // Needed so the new sidecar can bind to port 8787 without conflict.
    #[cfg(not(debug_assertions))]
    {
        let current_pid = std::process::id();
        let _ = std::process::Command::new("taskkill")
            .args(["/F", "/IM", "Filemind.exe", "/FI", &format!("PID ne {}", current_pid)])
            .output();
        let _ = std::process::Command::new("taskkill")
            .args(["/F", "/IM", "filemind-backend.exe"])
            .output();
        std::thread::sleep(std::time::Duration::from_millis(500));
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|_app| {
            #[cfg(not(debug_assertions))]
            {
                let sidecar = _app.shell()
                    .sidecar("filemind-backend")
                    .expect("filemind-backend sidecar not found");
                sidecar.spawn().expect("failed to start filemind-backend");
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
