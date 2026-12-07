mod sidecar;
mod tray;

use serde_json::Value;
use sidecar::{CompanionStatus, SidecarSupervisor};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_shell::ShellExt;

#[tauri::command]
fn get_companion_status(
    app: AppHandle,
    supervisor: State<'_, SidecarSupervisor>,
) -> Result<CompanionStatus, String> {
    let status = supervisor.get_status()?;
    tray::update_tray_status(&app, &status);
    Ok(status)
}

#[tauri::command]
fn pair_computer(app: AppHandle, supervisor: State<'_, SidecarSupervisor>) -> Result<Value, String> {
    let res = supervisor.call_control("POST", "/companion/pair", Some("{}"))?;
    if let Some(url) = res.get("verificationUrl").and_then(|v| v.as_str()) {
        let _ = app.shell().open(url, None);
    }
    Ok(res)
}

#[tauri::command]
fn pause_companion(supervisor: State<'_, SidecarSupervisor>) -> Result<Value, String> {
    supervisor.call_control("POST", "/companion/pause", Some("{}"))
}

#[tauri::command]
fn resume_companion(supervisor: State<'_, SidecarSupervisor>) -> Result<Value, String> {
    supervisor.call_control("POST", "/companion/resume", Some("{}"))
}

#[tauri::command]
fn restart_companion(app: AppHandle, supervisor: State<'_, SidecarSupervisor>) -> Result<(), String> {
    supervisor.restart(app)
}

#[tauri::command]
fn update_companion_config(
    supervisor: State<'_, SidecarSupervisor>,
    app_url: String,
    gateway_url: String,
) -> Result<Value, String> {
    let body = serde_json::json!({
        "appUrl": app_url,
        "gatewayUrl": gateway_url,
    })
    .to_string();
    supervisor.call_control("POST", "/companion/config", Some(&body))
}

#[tauri::command]
fn unpair_computer(supervisor: State<'_, SidecarSupervisor>) -> Result<Value, String> {
    supervisor.call_control("POST", "/companion/unpair", Some("{}"))
}

#[tauri::command]
fn open_dashboard(app: AppHandle, supervisor: State<'_, SidecarSupervisor>) -> Result<(), String> {
    let status = supervisor.get_status()?;
    let base = status.app_url.unwrap_or_else(|| "https://wakeup.kavi.live".to_string());
    app.shell()
        .open(format!("{}/dashboard", base.trim_end_matches('/')), None)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn open_machine_control(app: AppHandle, supervisor: State<'_, SidecarSupervisor>) -> Result<(), String> {
    let status = supervisor.get_status()?;
    let base = status.app_url.unwrap_or_else(|| "https://wakeup.kavi.live".to_string());
    app.shell()
        .open(format!("{}/dashboard", base.trim_end_matches('/')), None)
        .map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let supervisor = SidecarSupervisor::new();
    let supervisor_for_exit = supervisor.clone();

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            tray::show_main_window(app);
        }))
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ))
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_shell::init())
        .manage(supervisor)
        .invoke_handler(tauri::generate_handler![
            get_companion_status,
            pair_computer,
            pause_companion,
            resume_companion,
            restart_companion,
            update_companion_config,
            unpair_computer,
            open_dashboard,
            open_machine_control,
        ])
        .setup(|app| {
            tray::build_tray(app.handle())?;

            // Enable user-level HKCU autostart by default on first run (no admin needed)
            let autostart_manager = app.autolaunch();
            if let Ok(false) = autostart_manager.is_enabled() {
                let first_run_flag = app
                    .path()
                    .app_local_data_dir()
                    .map(|p| p.join(".autostart-initialized"))
                    .ok();
                if let Some(flag_path) = first_run_flag {
                    if !flag_path.exists() {
                        let _ = autostart_manager.enable();
                        if let Some(parent) = flag_path.parent() {
                            let _ = std::fs::create_dir_all(parent);
                        }
                        let _ = std::fs::write(flag_path, b"1");
                    }
                }
            }

            if std::env::args().any(|a| a == "--minimized") {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.hide();
                }
            }

            // Clean up legacy Node-only autostart key if present to prevent duplicate launches
            #[cfg(target_os = "windows")]
            {
                let _ = std::process::Command::new("reg.exe")
                    .args([
                        "delete",
                        r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                        "/v",
                        "WakeupCompanion",
                        "/f",
                    ])
                    .status();
            }

            let supervisor = app.state::<SidecarSupervisor>().inner().clone();
            let _ = supervisor.start(app.handle().clone());

            let app_handle = app.handle().clone();
            let supervisor_poll = supervisor.clone();
            std::thread::spawn(move || {
                loop {
                    std::thread::sleep(Duration::from_secs(5));
                    if let Ok(status) = supervisor_poll.get_status() {
                        tray::update_tray_status(&app_handle, &status);
                        let _ = app_handle.emit("companion-status", status);
                    }
                }
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                // Close hides to tray instead of killing the companion
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building Wakeup Companion")
        .run(move |_app, event| {
            if let tauri::RunEvent::ExitRequested { .. } | tauri::RunEvent::Exit = event {
                supervisor_for_exit.shutdown();
            }
        });
}
