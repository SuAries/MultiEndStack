#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{collections::BTreeMap, fs, path::PathBuf, time::Duration};
use reqwest::{Client, Method, Url};
use serde::{Deserialize, Serialize};
use tauri::Manager;

struct Backend { origin: Url, client: Client }

impl Backend {
    fn origin(&self) -> &Url {
        &self.origin
    }
}

#[derive(Deserialize)]
struct ApiRequest { path: String, method: String, headers: BTreeMap<String, String>, body: Option<String> }
#[derive(Serialize)]
struct ApiResponse { status: u16, headers: BTreeMap<String, String>, body: String }

fn backend(value: &str) -> Result<Backend, String> {
    let origin = Url::parse(value).map_err(|_| "Invalid backend URL")?;
    let local = matches!(origin.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    if !(origin.scheme() == "https" || (origin.scheme() == "http" && local)) || !origin.username().is_empty() || origin.password().is_some() || origin.query().is_some() || origin.fragment().is_some() || origin.path() != "/" {
        return Err("MULTIENDSTACK_BACKEND_URL must be an HTTPS origin or loopback HTTP origin".into());
    }
    let client = Client::builder().cookie_store(true).redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(15)).build().map_err(|error| error.to_string())?;
    Ok(Backend { origin, client })
}

async fn request(state: &Backend, input: ApiRequest) -> Result<ApiResponse, String> {
    let lower = input.path.split('?').next().unwrap_or("").to_lowercase();
    if !input.path.starts_with("/api/") || input.path.chars().any(|character| character.is_whitespace() || character.is_control() || character == '\\') || ["%2f", "%5c", "%2e"].iter().any(|pattern| lower.contains(pattern)) {
        return Err("Only canonical /api/ paths are allowed".into());
    }
    let url = state.origin.join(&input.path).map_err(|_| "Invalid API path")?;
    if url.origin() != state.origin.origin() || !url.path().starts_with("/api/") || url.fragment().is_some() { return Err("Invalid API path".into()); }
    if !["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"].contains(&input.method.as_str()) { return Err("Invalid HTTP method".into()); }
    let method = Method::from_bytes(input.method.as_bytes()).map_err(|_| "Invalid HTTP method")?;
    let mut outgoing = state.client.request(method, url);
    for (key, value) in input.headers {
        if !["accept", "content-type", "x-csrf-token", "authorization"].contains(&key.to_lowercase().as_str()) || value.contains(['\r', '\n']) { return Err("Invalid API header".into()); }
        outgoing = outgoing.header(key, value);
    }
    if let Some(body) = input.body {
        if body.len() > 2_097_152 || ["GET", "HEAD"].contains(&input.method.as_str()) { return Err("Invalid API body".into()); }
        outgoing = outgoing.body(body);
    }
    let mut response = outgoing.send().await.map_err(|error| error.to_string())?;
    if response.status().is_redirection() { return Err("Backend redirects are not allowed".into()); }
    if response.content_length().unwrap_or(0) > 2_097_152 { return Err("API response exceeds limit".into()); }
    let status = response.status().as_u16();
    let content_type = response.headers().get("content-type").and_then(|value| value.to_str().ok()).unwrap_or("application/json").to_string();
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|error| error.to_string())? {
        if bytes.len() + chunk.len() > 2_097_152 { return Err("API response exceeds limit".into()); }
        bytes.extend_from_slice(&chunk);
    }
    Ok(ApiResponse { status, headers: BTreeMap::from([("content-type".into(), content_type)]), body: String::from_utf8(bytes).map_err(|_| "API response must be UTF-8")? })
}

#[tauri::command]
async fn api_request(state: tauri::State<'_, Backend>, input: ApiRequest) -> Result<ApiResponse, String> {
    request(&state, input).await
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DesktopDiagnostics {
    app_name: String,
    app_version: String,
    platform: String,
    backend_url: String,
    user_data_dir: String,
    config_dir: String,
    desktop_target: String,
}

#[tauri::command]
fn desktop_diagnostics(app: tauri::AppHandle, state: tauri::State<'_, Backend>) -> Result<DesktopDiagnostics, String> {
    let user_data = app.path().app_data_dir().map_err(|error| error.to_string())?;
    let config = app.path().app_config_dir().map_err(|error| error.to_string())?;
    Ok(DesktopDiagnostics {
        app_name: app.package_info().name.clone(),
        app_version: app.package_info().version.to_string(),
        platform: std::env::consts::OS.to_string(),
        backend_url: state.origin().as_str().trim_end_matches('/').to_string(),
        user_data_dir: user_data.display().to_string(),
        config_dir: config.display().to_string(),
        desktop_target: "tauri".into(),
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct LogPackResult {
    path: String,
    bytes: u64,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LocalDraft {
    id: String,
    entity: String,
    payload_json: String,
    updated_at: String,
    sync_status: String,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DraftList {
    items: Vec<LocalDraft>,
}

fn user_data_root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path().app_data_dir().map_err(|error| error.to_string())
}

fn draft_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(user_data_root(app)?.join("drafts.json"))
}

fn read_drafts(app: &tauri::AppHandle) -> Result<Vec<LocalDraft>, String> {
    let path = draft_path(app)?;
    let raw = fs::read_to_string(path).unwrap_or_else(|_| "{\"items\":[]}".into());
    let parsed: DraftList = serde_json::from_str(&raw).unwrap_or(DraftList { items: vec![] });
    Ok(parsed.items)
}

fn write_drafts(app: &tauri::AppHandle, items: Vec<LocalDraft>) -> Result<(), String> {
    let path = draft_path(app)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let body = serde_json::to_string(&DraftList { items }).map_err(|error| error.to_string())?;
    fs::write(path, body).map_err(|error| error.to_string())
}

const MAX_LOG_PACK_BYTES: usize = 5 * 1024 * 1024;

#[tauri::command]
fn desktop_log_pack(app: tauri::AppHandle) -> Result<LogPackResult, String> {
    if std::env::var("MULTIENDSTACK_FEATURE_DESKTOP_NATIVE").unwrap_or_default() != "true" {
        return Err("Desktop native feature disabled".into());
    }
    let root = user_data_root(&app)?;
    let logs = root.join("logs");
    fs::create_dir_all(&logs).map_err(|error| error.to_string())?;
    let mut bundle = String::new();
    for entry in fs::read_dir(&logs).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        if entry.file_type().map_err(|error| error.to_string())?.is_file() {
            let data = fs::read_to_string(entry.path()).unwrap_or_default();
            let section = format!("### {}\n{}\n", entry.file_name().to_string_lossy(), data);
            if bundle.len() + section.len() > MAX_LOG_PACK_BYTES {
                let remaining = MAX_LOG_PACK_BYTES.saturating_sub(bundle.len());
                bundle.push_str(&section.chars().take(remaining).collect::<String>());
                break;
            }
            bundle.push_str(&section);
        }
    }
    let target = root.join(format!("multiendstack-logs-{}.log.txt", epoch_millis_string()));
    fs::write(&target, bundle).map_err(|error| error.to_string())?;
    let bytes = fs::metadata(&target).map_err(|error| error.to_string())?.len();
    Ok(LogPackResult { path: target.display().to_string(), bytes })
}

fn epoch_millis_string() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis().to_string()).unwrap_or_else(|_| "0".into())
}

fn iso_utc_now() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let dur = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
    let secs = dur.as_secs() as i64;
    let millis = dur.subsec_millis();
    let days = secs.div_euclid(86_400);
    let rem = secs.rem_euclid(86_400);
    let hour = rem / 3_600;
    let min = (rem % 3_600) / 60;
    let sec = rem % 60;
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if month <= 2 { y + 1 } else { y };
    format!("{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.{:03}Z", year, month, day, hour, min, sec, millis)
}

#[tauri::command]
fn desktop_drafts_list(app: tauri::AppHandle) -> Result<DraftList, String> {
    if std::env::var("MULTIENDSTACK_FEATURE_DESKTOP_LOCAL_FIRST").unwrap_or_default() != "true" {
        return Err("Desktop local-first feature disabled".into());
    }
    Ok(DraftList { items: read_drafts(&app)? })
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DraftInput {
    id: Option<String>,
    entity: String,
    payload_json: String,
    sync_status: Option<String>,
}

#[tauri::command]
fn desktop_drafts_save(app: tauri::AppHandle, input: DraftInput) -> Result<LocalDraft, String> {
    if std::env::var("MULTIENDSTACK_FEATURE_DESKTOP_LOCAL_FIRST").unwrap_or_default() != "true" {
        return Err("Desktop local-first feature disabled".into());
    }
    let id = input.id.filter(|v| !v.trim().is_empty()).unwrap_or_else(|| format!("draft-{}", epoch_millis_string()));
    if input.entity.trim().is_empty() || input.entity.len() > 80 || input.payload_json.len() > 500_000 {
        return Err("Invalid draft payload".into());
    }
    let draft = LocalDraft {
        id,
        entity: input.entity,
        payload_json: input.payload_json,
        updated_at: iso_utc_now(),
        sync_status: input.sync_status.unwrap_or_else(|| "local".into()),
    };
    let mut items = read_drafts(&app)?;
    items.retain(|item| item.id != draft.id);
    items.insert(0, draft.clone());
    items.truncate(200);
    write_drafts(&app, items)?;
    Ok(draft)
}

#[derive(Deserialize)]
struct DraftDeleteInput {
    id: String,
}

#[tauri::command]
fn desktop_drafts_delete(app: tauri::AppHandle, input: DraftDeleteInput) -> Result<serde_json::Value, String> {
    if std::env::var("MULTIENDSTACK_FEATURE_DESKTOP_LOCAL_FIRST").unwrap_or_default() != "true" {
        return Err("Desktop local-first feature disabled".into());
    }
    let mut items = read_drafts(&app)?;
    items.retain(|item| item.id != input.id);
    write_drafts(&app, items)?;
    Ok(serde_json::json!({ "ok": true }))
}

fn main() {
    let state = backend(&std::env::var("MULTIENDSTACK_BACKEND_URL").unwrap_or_else(|_| "http://127.0.0.1:8088".into())).expect("Invalid MultiEndStack backend configuration");
    tauri::Builder::default().manage(state)
        .invoke_handler(tauri::generate_handler![
            api_request,
            desktop_diagnostics,
            desktop_log_pack,
            desktop_drafts_list,
            desktop_drafts_save,
            desktop_drafts_delete
        ])
        .run(tauri::generate_context!())
        .expect("failed to run MultiEndStack desktop");
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn requires_https_for_remote_backend() {
        assert!(backend("http://127.0.0.1:8088").is_ok());
        assert!(backend("https://api.example.com").is_ok());
        for value in ["http://api.example.com", "https://user:password@api.example.com", "https://api.example.com/api", "file:///tmp/backend"] { assert!(backend(value).is_err()); }
    }
}
