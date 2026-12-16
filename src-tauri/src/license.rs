use crate::db::Result;
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use ed25519_dalek::{Signature, VerifyingKey};
use sha2::{Digest, Sha256};
use sqlx::SqliteConnection;
use std::path::PathBuf;
pub fn account(login: &str) -> String {
    format!("{:x}", Sha256::digest(format!("FR-local-v1:{login}")))
}
pub fn directory(root: PathBuf, demo: bool, personal: bool, login: &str) -> PathBuf {
    if demo {
        root.join("demo")
    } else if personal {
        root.join(format!("perfil-{}", account(login)))
    } else {
        root.join("clinica")
    }
}
// This entitlement applies only to a new, independent, local vault.
// It never authorizes access to an existing database or a web account.
pub fn exempt(login: &str) -> bool {
    account(login) == "eff6974a6de0fcf3e08473397c738a69fe355b6910acb7efa5c79a3f95919a7b"
}
pub fn verify(code: &str, login: &str) -> Result<i64> {
    let err = "Licencia anual inválida o vencida";
    let (payload, signature) = code.trim().split_once('.').ok_or(err)?;
    let key = VerifyingKey::from_bytes(include_bytes!("license.pub")).map_err(|_| err)?;
    let sig = Signature::from_slice(&URL_SAFE_NO_PAD.decode(signature).map_err(|_| err)?)
        .map_err(|_| err)?;
    key.verify_strict(payload.as_bytes(), &sig)
        .map_err(|_| err)?;
    let (owner, end) = payload.split_once(':').ok_or(err)?;
    let until = end.parse::<i64>().map_err(|_| err)?;
    if owner != account(login) || until <= chrono::Utc::now().timestamp_millis() {
        return Err(err.into());
    }
    Ok(until)
}
pub async fn end(
    c: &mut SqliteConnection,
    login: &str,
    new: bool,
    personal: bool,
    code: &str,
) -> Result<i64> {
    let err = "No se pudo comprobar la licencia";
    sqlx::query(
        "CREATE TABLE IF NOT EXISTS license (id INTEGER PRIMARY KEY CHECK(id=1),until INTEGER)",
    )
    .execute(&mut *c)
    .await
    .map_err(|_| err)?;
    let mut until = sqlx::query_scalar::<_, i64>("SELECT until FROM license WHERE id=1")
        .fetch_optional(&mut *c)
        .await
        .map_err(|_| err)?
        .unwrap_or(0);
    if personal && (new || until == 0) && !exempt(login) {
        until = chrono::Utc::now().timestamp_millis() + 259200000;
        sqlx::query("INSERT OR REPLACE INTO license VALUES(1,?)")
            .bind(until)
            .execute(&mut *c)
            .await
            .map_err(|_| err)?;
    }
    if !code.trim().is_empty() && personal && until != 0 {
        until = until.max(verify(code, login)?)
    }
    if personal && until != 0 {
        sqlx::query("INSERT OR REPLACE INTO license VALUES(1,?)")
            .bind(until)
            .execute(&mut *c)
            .await
            .map_err(|_| err)?;
    }
    Ok(until)
}
