#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod auth;
mod db;
mod license;
use serde_json::Value;
use tauri::{AppHandle, Manager, State};
use tokio::sync::Mutex;
type Store = Mutex<Option<auth::Session>>;

#[tauri::command]
fn exists(app: AppHandle, demo: bool) -> db::Result<bool> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|_| "Ruta no disponible")?
        .join(if demo { "demo" } else { "clinica" })
        .join("data.db")
        .exists())
}
#[tauri::command]
fn personal_exists(app: AppHandle, login: String) -> db::Result<bool> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|_| "Directorio no disponible")?;
    Ok(license::directory(root, false, true, &login)
        .join("data.db")
        .exists())
}
#[tauri::command]
async fn unlock(
    app: AppHandle,
    state: State<'_, Store>,
    password: String,
    login: String,
    demo: bool,
    personal: bool,
    code: String,
    workspace: String,
) -> db::Result<Value> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|_| "Directorio no disponible")?;
    if !personal && !demo && !dir.join("clinica/data.db").exists() {
        return Err("Usa un perfil personal".into());
    }
    let mut guard = state.lock().await;
    let member = !workspace.is_empty() && personal && !demo;
    let path = license::directory(
        dir,
        demo,
        personal,
        if member { &workspace } else { &login },
    );
    if member && (!path.join("data.db").is_file() || !code.is_empty()) {
        return Err("Revisa el usuario titular de la clínica".into());
    }
    let mut session =
        auth::access(path, login, password, personal && !demo && !member, code).await?;
    #[cfg(target_os = "macos")]
    {
        extern "C" {
            fn fr_touch() -> i32;
        }
        if tauri::async_runtime::spawn_blocking(|| unsafe { fr_touch() })
            .await
            .map_err(|_| "Error de Touch ID")?
            == 0
        {
            return Err("Touch ID no autorizado".into());
        }
    }
    let data = session.view().await?;
    *guard = Some(session);
    Ok(data)
}
#[tauri::command]
async fn lock(state: State<'_, Store>) -> db::Result<()> {
    use sqlx::Connection;
    if let Some(c) = state.lock().await.take() {
        c.c.close().await.map_err(|_| "Error al cerrar")?
    }
    Ok(())
}
#[tauri::command]
async fn save(state: State<'_, Store>, batch: Vec<(String, Value)>) -> db::Result<Value> {
    let mut guard = state.lock().await;
    let c = guard.as_mut().ok_or("Sesión cerrada")?;
    c.store(batch).await?;
    c.view().await
}
#[tauri::command]
async fn heartbeat(state: State<'_, Store>, backup: bool) -> db::Result<()> {
    let mut guard = state.lock().await;
    let s = guard.as_mut().ok_or("Sesión cerrada")?;
    s.check()?;
    if backup {
        s.backup().await?
    } else {
        s.active = std::time::Instant::now()
    }
    Ok(())
}
#[tauri::command]
async fn restore(state: State<'_, Store>, data: Value) -> db::Result<Value> {
    let mut guard = state.lock().await;
    let session = guard.as_mut().ok_or("Sesión cerrada")?;
    session.restore(data).await?;
    session.view().await
}
#[tauri::command]
async fn attachment(state: State<'_, Store>, id: String) -> db::Result<String> {
    let mut guard = state.lock().await;
    let s = guard.as_mut().ok_or("Sesión cerrada")?;
    s.attachment(id).await
}
#[tauri::command]
async fn export_file(
    app: AppHandle,
    state: State<'_, Store>,
    bytes: Vec<u8>,
    ext: String,
) -> db::Result<String> {
    use std::io::Write;
    if state
        .lock()
        .await
        .as_ref()
        .is_none_or(|s| s.check().is_err())
        || !matches!(ext.as_str(), "pdf" | "jpg" | "png" | "csv" | "frc")
    {
        return Err("Exportación no permitida".into());
    }
    let name = format!(
        "Ayelen-{}.{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis(),
        ext
    );
    let path = app
        .path()
        .download_dir()
        .map_err(|_| "Sin carpeta de descargas")?
        .join(&name);
    std::fs::File::create_new(path)
        .and_then(|mut f| f.write_all(&bytes))
        .map_err(|_| "No se pudo exportar")?;
    Ok(name)
}
fn main() {
    tauri::Builder::default()
        .manage(Store::default())
        .invoke_handler(tauri::generate_handler![
            personal_exists,
            exists,
            unlock,
            lock,
            save,
            heartbeat,
            restore,
            attachment,
            export_file
        ])
        .run(tauri::generate_context!())
        .expect("Error de inicio");
}
