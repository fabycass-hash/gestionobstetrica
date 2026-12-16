#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod db;
use serde_json::Value;
use tauri::{AppHandle, Manager, State};
use tokio::sync::Mutex;
type Store = Mutex<Option<sqlx::SqliteConnection>>;

#[tauri::command]
async fn unlock(
    app: AppHandle,
    state: State<'_, Store>,
    password: String,
    demo: bool,
) -> db::Result<Value> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|_| "Directorio no disponible")?;
    std::fs::create_dir_all(&dir).map_err(|_| "No se pudo crear la carpeta")?;
    let mut guard = state.lock().await;
    let mut c = db::open(
        &dir.join(if demo { "demo.db" } else { "clinica.db" }),
        &password,
    )
    .await?;
    let data = db::snapshot(&mut c).await?;
    *guard = Some(c);
    Ok(data)
}
#[tauri::command]
async fn lock(state: State<'_, Store>) -> db::Result<()> {
    use sqlx::Connection;
    if let Some(c) = state.lock().await.take() {
        c.close().await.map_err(|_| "Error al cerrar")?
    }
    Ok(())
}
#[tauri::command]
async fn save(state: State<'_, Store>, batch: Vec<(String, Value)>) -> db::Result<Value> {
    let mut guard = state.lock().await;
    let c = guard.as_mut().ok_or("Sesión cerrada")?;
    db::save(c, batch).await?;
    db::snapshot(c).await
}
#[tauri::command]
fn export_file(
    app: AppHandle,
    state: State<'_, Store>,
    bytes: Vec<u8>,
    ext: String,
) -> db::Result<String> {
    use std::io::Write;
    if state.blocking_lock().is_none() || !matches!(ext.as_str(), "pdf" | "jpg" | "png") {
        return Err("Exportación no permitida".into());
    }
    let name = format!(
        "FR-{}.{}",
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
        .invoke_handler(tauri::generate_handler![unlock, lock, save, export_file])
        .run(tauri::generate_context!())
        .expect("Error de inicio");
}
