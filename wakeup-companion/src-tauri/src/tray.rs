use crate::sidecar::{CompanionStatus, SidecarSupervisor};
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, Wry,
};
use tauri_plugin_shell::ShellExt;

#[derive(Clone)]
pub struct TrayHandles {
    pub status_item: MenuItem<Wry>,
    pub pause_resume_item: MenuItem<Wry>,
}

pub fn update_tray_status(app: &AppHandle, status: &CompanionStatus) {
    if let Some(handles) = app.try_state::<TrayHandles>() {
        let label = match status.state.as_str() {
            "connected" => "Status: Connected",
            "connecting" => "Status: Connecting...",
            "paused" => "Status: Paused",
            "unpaired" => "Status: Not Paired",
            _ => "Status: Offline",
        };
        let _ = handles.status_item.set_text(label);
        let pause_label = if status.paused {
            "Resume Connection"
        } else {
            "Pause Connection"
        };
        let _ = handles.pause_resume_item.set_text(pause_label);
    }
}

pub fn build_tray(app: &AppHandle) -> Result<(), String> {
    let status_item = MenuItem::with_id(app, "status", "Status: Starting...", false, None::<&str>)
        .map_err(|e| e.to_string())?;
    let open_app = MenuItem::with_id(app, "open_app", "Open Wakeup", true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let open_mc = MenuItem::with_id(app, "open_mc", "Open Machine Control", true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let pair = MenuItem::with_id(app, "pair", "Pair Computer", true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let pause_resume = MenuItem::with_id(app, "pause_resume", "Pause Connection", true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let restart = MenuItem::with_id(app, "restart", "Restart Companion", true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let settings = MenuItem::with_id(app, "settings", "Settings & Status", true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)
        .map_err(|e| e.to_string())?;

    let sep1 = PredefinedMenuItem::separator(app).map_err(|e| e.to_string())?;
    let sep2 = PredefinedMenuItem::separator(app).map_err(|e| e.to_string())?;

    let menu = Menu::with_items(
        app,
        &[
            &status_item,
            &sep1,
            &open_app,
            &open_mc,
            &pair,
            &pause_resume,
            &restart,
            &settings,
            &sep2,
            &quit,
        ],
    )
    .map_err(|e| e.to_string())?;

    let mut builder = TrayIconBuilder::with_id("main-tray")
        .menu(&menu)
        .tooltip("Wakeup Companion")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| {
            let supervisor = app.state::<SidecarSupervisor>().inner().clone();
            match event.id.as_ref() {
                "open_app" => {
                    if let Ok(status) = supervisor.get_status() {
                        let url = status.app_url.unwrap_or_else(|| "https://wakeup.kavi.live".to_string());
                        let _ = app.shell().open(format!("{url}/dashboard"), None);
                    }
                }
                "open_mc" => {
                    if let Ok(status) = supervisor.get_status() {
                        let url = status.app_url.unwrap_or_else(|| "https://wakeup.kavi.live".to_string());
                        let _ = app.shell().open(format!("{url}/dashboard"), None);
                    }
                }
                "pair" => {
                    if let Ok(res) = supervisor.call_control("POST", "/companion/pair", Some("{}")) {
                        if let Some(url) = res.get("verificationUrl").and_then(|v| v.as_str()) {
                            let _ = app.shell().open(url, None);
                        }
                    }
                    show_main_window(app);
                }
                "pause_resume" => {
                    if let Ok(status) = supervisor.get_status() {
                        let endpoint = if status.paused {
                            "/companion/resume"
                        } else {
                            "/companion/pause"
                        };
                        let _ = supervisor.call_control("POST", endpoint, Some("{}"));
                    }
                }
                "restart" => {
                    let _ = supervisor.restart(app.clone());
                }
                "settings" => {
                    show_main_window(app);
                }
                "quit" => {
                    supervisor.shutdown();
                    app.exit(0);
                }
                _ => {}
            }
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }

    builder.build(app).map_err(|e| e.to_string())?;
    app.manage(TrayHandles {
        status_item,
        pause_resume_item: pause_resume,
    });
    Ok(())
}

pub fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}
