use rand::RngCore;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::io::{Read, Write};
use std::net::TcpStream;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompanionStatus {
    pub agent_version: Option<String>,
    pub pid: Option<u32>,
    pub uptime_seconds: Option<u64>,
    pub app_url: Option<String>,
    pub gateway_url: Option<String>,
    pub data_dir: Option<String>,
    pub state: String,
    pub paired: bool,
    pub machine_id: Option<String>,
    pub machine_name: Option<String>,
    pub paused: bool,
    pub attempts: Option<u32>,
    pub connected_at: Option<u64>,
    pub last_error: Option<String>,
}

impl Default for CompanionStatus {
    fn default() -> Self {
        Self {
            agent_version: Some("2.0.0".to_string()),
            pid: None,
            uptime_seconds: None,
            app_url: Some("https://wakeup.kavi.live".to_string()),
            gateway_url: Some("wss://gateway.wakeup.kavi.live".to_string()),
            data_dir: None,
            state: "starting".to_string(),
            paired: false,
            machine_id: None,
            machine_name: None,
            paused: false,
            attempts: None,
            connected_at: None,
            last_error: None,
        }
    }
}

struct InnerState {
    token: String,
    control_port: Option<u16>,
    child: Option<CommandChild>,
    shutting_down: bool,
    crash_timestamps: Vec<Instant>,
    last_error: Option<String>,
}

#[derive(Clone)]
pub struct SidecarSupervisor {
    inner: Arc<Mutex<InnerState>>,
}

fn generate_token() -> String {
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    bytes.iter().map(|b| format!("{:02x}", b)).collect()
}

impl SidecarSupervisor {
    pub fn new() -> Self {
        Self {
            inner: Arc::new(Mutex::new(InnerState {
                token: generate_token(),
                control_port: None,
                child: None,
                shutting_down: false,
                crash_timestamps: Vec::new(),
                last_error: None,
            })),
        }
    }

    pub fn start(&self, app: AppHandle) -> Result<(), String> {
        let token = {
            let mut guard = self.inner.lock().map_err(|_| "Lock poisoned")?;
            guard.shutting_down = false;
            guard.control_port = None;
            guard.last_error = None;
            guard.token.clone()
        };

        let cmd = app
            .shell()
            .sidecar("wakeup-agent")
            .map_err(|e| format!("Failed to locate wakeup-agent sidecar: {e}"))?
            .env("WAKEUP_SUPERVISOR_TOKEN", token)
            .env("WAKEUP_COMPANION_MODE", "1")
            .env("WAKEUP_CONTROL_PORT", "0");

        let (mut rx, child) = cmd
            .spawn()
            .map_err(|e| format!("Failed to spawn wakeup-agent sidecar: {e}"))?;

        {
            let mut guard = self.inner.lock().map_err(|_| "Lock poisoned")?;
            guard.child = Some(child);
        }

        let supervisor = self.clone();
        let app_clone = app.clone();
        tauri::async_runtime::spawn(async move {
            while let Some(event) = rx.recv().await {
                match event {
                    CommandEvent::Stdout(line_bytes) => {
                        let line = String::from_utf8_lossy(&line_bytes);
                        if let Ok(parsed) = serde_json::from_str::<Value>(line.trim()) {
                            if parsed.get("event").and_then(|v| v.as_str()) == Some("companion_ready") {
                                if let Some(port) = parsed.get("controlPort").and_then(|v| v.as_u64()) {
                                    if let Ok(mut guard) = supervisor.inner.lock() {
                                        guard.control_port = Some(port as u16);
                                    }
                                    if let Ok(status) = supervisor.get_status() {
                                        let _ = app_clone.emit("companion-status", status);
                                    }
                                }
                            }
                        }
                    }
                    CommandEvent::Terminated(payload) => {
                        let should_restart = {
                            let mut guard = match supervisor.inner.lock() {
                                Ok(g) => g,
                                Err(_) => break,
                            };
                            guard.child = None;
                            guard.control_port = None;
                            if guard.shutting_down {
                                false
                            } else {
                                let now = Instant::now();
                                guard.crash_timestamps.retain(|t| now.duration_since(*t) < Duration::from_secs(60));
                                guard.crash_timestamps.push(now);
                                let count = guard.crash_timestamps.len();
                                if count > 5 {
                                    guard.last_error = Some(format!(
                                        "Sidecar exited repeatedly (code {:?}). Click Restart Companion to retry.",
                                        payload.code
                                    ));
                                    false
                                } else {
                                    guard.last_error = Some(format!("Sidecar exited (code {:?}), restarting...", payload.code));
                                    true
                                }
                            }
                        };

                        if should_restart {
                            let backoff_secs = {
                                let guard = supervisor.inner.lock().ok();
                                let n = guard.map(|g| g.crash_timestamps.len()).unwrap_or(1);
                                1u64 << (n.saturating_sub(1)).min(4)
                            };
                            std::thread::sleep(Duration::from_secs(backoff_secs));
                            let _ = supervisor.start(app_clone.clone());
                        }
                        break;
                    }
                    _ => {}
                }
            }
        });

        Ok(())
    }

    pub fn call_control(&self, method: &str, path: &str, body: Option<&str>) -> Result<Value, String> {
        let (port, token) = {
            let guard = self.inner.lock().map_err(|_| "Lock poisoned")?;
            let port = guard.control_port.ok_or_else(|| {
                guard
                    .last_error
                    .clone()
                    .unwrap_or_else(|| "Companion sidecar is still starting".to_string())
            })?;
            (port, guard.token.clone())
        };

        let mut stream = TcpStream::connect(("127.0.0.1", port))
            .map_err(|e| format!("Failed to reach companion control port {port}: {e}"))?;
        stream.set_read_timeout(Some(Duration::from_secs(10))).ok();
        stream.set_write_timeout(Some(Duration::from_secs(5))).ok();

        let payload = body.unwrap_or("");
        let request = if payload.is_empty() {
            format!(
                "{method} {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nx-supervisor-token: {token}\r\nConnection: close\r\n\r\n"
            )
        } else {
            format!(
                "{method} {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nx-supervisor-token: {token}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{payload}",
                payload.len()
            )
        };

        stream
            .write_all(request.as_bytes())
            .map_err(|e| format!("Failed to send control request: {e}"))?;

        let mut raw = String::new();
        stream
            .read_to_string(&mut raw)
            .map_err(|e| format!("Failed to read control response: {e}"))?;

        let (head, resp_body) = raw
            .split_once("\r\n\r\n")
            .ok_or_else(|| "Malformed HTTP response from companion sidecar".to_string())?;

        let status_code = head
            .lines()
            .next()
            .and_then(|line| line.split_whitespace().nth(1))
            .and_then(|s| s.parse::<u16>().ok())
            .unwrap_or(500);

        let parsed: Value = serde_json::from_str(resp_body.trim())
            .unwrap_or_else(|_| serde_json::json!({ "raw": resp_body }));

        if status_code >= 400 {
            let msg = parsed
                .get("error")
                .and_then(|v| v.as_str())
                .unwrap_or("Sidecar control request failed");
            return Err(msg.to_string());
        }

        Ok(parsed)
    }

    pub fn get_status(&self) -> Result<CompanionStatus, String> {
        match self.call_control("GET", "/companion/status", None) {
            Ok(val) => serde_json::from_value(val).map_err(|e| e.to_string()),
            Err(err) => {
                let mut fallback = CompanionStatus::default();
                fallback.state = "disconnected".to_string();
                fallback.last_error = Some(err);
                Ok(fallback)
            }
        }
    }

    pub fn restart(&self, app: AppHandle) -> Result<(), String> {
        self.shutdown();
        std::thread::sleep(Duration::from_millis(200));
        self.start(app)
    }

    pub fn shutdown(&self) {
        let child_opt = {
            let mut guard = match self.inner.lock() {
                Ok(g) => g,
                Err(_) => return,
            };
            guard.shutting_down = true;
            guard.child.take()
        };

        let _ = self.call_control("POST", "/companion/shutdown", Some("{}"));
        if let Some(child) = child_opt {
            let _ = child.kill();
        }
    }
}
