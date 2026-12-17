use crate::db::{self, Result};
use argon2::Argon2;
use base64::{engine::general_purpose::STANDARD as B, Engine};
use chacha20poly1305::{
    aead::{rand_core::RngCore, Aead, OsRng},
    ChaCha20Poly1305, KeyInit,
};
use serde_json::{json, Value};
use sqlx::SqliteConnection;
use std::{
    fs,
    path::{Path, PathBuf},
};
const DENIED: &str = "Usuario o contraseña incorrectos";
fn random<const N: usize>() -> [u8; N] {
    let mut b = [0; N];
    OsRng.fill_bytes(&mut b);
    b
}
fn cipher(pass: &str, salt: &[u8]) -> Result<ChaCha20Poly1305> {
    let mut key = [0; 32];
    Argon2::default()
        .hash_password_into(pass.as_bytes(), salt, &mut key)
        .map_err(|_| DENIED)?;
    Ok(ChaCha20Poly1305::new((&key).into()))
}
fn wrap(pass: &str, key: &str) -> Result<String> {
    if pass.chars().count() < 9 {
        return Err("Contraseña mínima de 12 caracteres".into());
    }
    let salt = random::<16>();
    let nonce = random::<12>();
    let data = cipher(pass, &salt)?
        .encrypt((&nonce).into(), key.as_bytes())
        .map_err(|_| DENIED)?;
    Ok(B.encode([&salt[..], &nonce[..], &data].concat()))
}
fn unwrap(pass: &str, text: &str) -> Result<String> {
    let b = B.decode(text).map_err(|_| DENIED)?;
    if b.len() < 44 {
        return Err(DENIED.into());
    }
    let data = cipher(pass, &b[..16])?
        .decrypt((&b[16..28]).into(), &b[28..])
        .map_err(|_| DENIED)?;
    String::from_utf8(data).map_err(|_| DENIED.into())
}
pub struct Session {
    pub c: SqliteConnection,
    dir: PathBuf,
    key: String,
    pub uid: String,
    role: String,
    until: i64,
    pub active: std::time::Instant,
}
fn credential(dir: &Path, login: &str) -> Result<PathBuf> {
    if login.is_empty()
        || login.len() > 48
        || !login.bytes().all(|b| {
            b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_' || b == b'.' || b == b'-'
        })
    {
        return Err("Usuario: usa minúsculas, números o guion bajo.".into());
    }
    Ok(dir.join(format!("login-{login}.key")))
}
fn write_new(path: &Path, data: &str) -> Result<()> {
    use std::io::Write;
    fs::File::create_new(path)
        .and_then(|mut f| f.write_all(data.as_bytes()))
        .map_err(|_| "No se pudo crear el acceso. Verifica el nombre de usuario.".into())
}
#[cfg(test)]
pub async fn login(dir: PathBuf, login: String, pass: String) -> Result<Session> {
    access(dir, login, pass, false, String::new()).await
}
pub async fn access(
    dir: PathBuf,
    login: String,
    pass: String,
    personal: bool,
    code: String,
) -> Result<Session> {
    fs::create_dir_all(&dir).map_err(|_| "Directorio no disponible")?;
    let path = dir.join("data.db");
    let file = credential(&dir, &login)?;
    let first = !path.exists() && !file.exists();
    let envelope = if first {
        if !personal && login != "admin" {
            return Err("Inicia primero como admin".into());
        }
        if pass.chars().count() < 12 && !(personal && crate::license::exempt(&login)) {
            return Err("Usa al menos 12 caracteres".into());
        }
        let text = wrap(&pass, &B.encode(random::<32>()))?;
        write_new(&file, &text)?;
        text
    } else {
        fs::read_to_string(file).map_err(|_| DENIED)?
    };
    let key = unwrap(&pass, &envelope)?;
    let mut c = db::open(&path, &key).await?;
    if (personal || login == "admin")
        && sqlx::query_scalar::<_, i64>("SELECT count(*) FROM users")
            .fetch_one(&mut c)
            .await
            .map_err(|_| DENIED)?
            == 0
    {
        db::save(&mut c,vec![("users".into(),json!({"id":"admin","login":login,"role":"Admin","name":if personal{login.as_str()}else{"Profesional local"},"password_hash":envelope}))]).await?;
    }
    let until = crate::license::end(&mut c, &login, first, personal, &code).await?;
    let (uid, role) = sqlx::query_as::<_, (String, String)>(
        "SELECT id,role FROM users WHERE json_extract(data,'$.login')=? AND password_hash=?",
    )
    .bind(login)
    .bind(envelope)
    .fetch_one(&mut c)
    .await
    .map_err(|_| DENIED)?;
    Ok(Session {
        c,
        dir,
        key,
        uid,
        role,
        until,
        active: std::time::Instant::now(),
    })
}
fn valid_rut(value: &str) -> bool {
    let Some((body, digit)) = value.split_once('-') else {
        return false;
    };
    if !(7..=8).contains(&body.len())
        || body.starts_with('0')
        || !body.bytes().all(|b| b.is_ascii_digit())
    {
        return false;
    }
    let sum = body
        .bytes()
        .rev()
        .enumerate()
        .map(|(i, b)| (b - b'0') as usize * (2 + i % 6))
        .sum::<usize>();
    digit.as_bytes() == [b"0K987654321"[sum % 11]]
}
impl Session {
    pub fn check(&self) -> Result<()> {
        if self.active.elapsed().as_secs() >= 1800 {
            return Err("Sesión cerrada".into());
        }
        Ok(())
    }
    pub async fn view(&mut self) -> Result<Value> {
        let mut d = db::snapshot(&mut self.c).await?;
        let admin = self.role == "Admin";
        for user in d["users"].as_array_mut().unwrap() {
            user.as_object_mut().unwrap().remove("password_hash");
        }
        if admin {
            d["audit_log"]=json!(sqlx::query_scalar::<_,String>("SELECT json_object('id',id,'action',action,'user',created_by,'table_name',table_name,'record_id',record_id,'date',created_at) FROM audit_log ORDER BY id DESC").fetch_all(&mut self.c).await.map_err(|_|"Error de auditoría")?.iter().filter_map(|s|serde_json::from_str::<Value>(s).ok()).collect::<Vec<_>>());
        } else {
            for clinic in d["clinic"].as_array_mut().unwrap() {
                for k in ["certificate", "backup", "environment"] {
                    clinic.as_object_mut().unwrap().remove(k);
                }
            }
            if self.role == "Recepción" {
                for t in [
                    "clinical_notes",
                    "prenatal_controls",
                    "gyne_controls",
                    "exams",
                    "prescriptions",
                    "scales_results",
                    "files",
                    "templates",
                    "exam_states",
                ] {
                    d[t] = json!([])
                }
                for p in d["patients"].as_array_mut().unwrap() {
                    for k in ["allergies", "history", "blood_type"] {
                        p.as_object_mut().unwrap().remove(k);
                    }
                }
            } else {
                d["invoices"] = json!([]);
                d["services"] = json!([]);
                d["appointments"]
                    .as_array_mut()
                    .unwrap()
                    .retain(|r| r["professional_id"] == self.uid);
            }
        }
        let plan = if self.until == 0 {
            "Ilimitado"
        } else if self.until <= chrono::Utc::now().timestamp_millis() {
            "Vencido"
        } else {
            "Activo"
        };
        d["session"] =
            json!([{"id":self.uid,"role":self.role,"plan":plan,"expires":self.until.to_string()}]);
        Ok(d)
    }
    pub async fn restore(&mut self, data: Value) -> Result<()> {
        self.check()?;
        if self.uid != "admin"
            || self.role != "Admin"
            || self.dir.ends_with("demo")
            || self.until > 0 && self.until <= chrono::Utc::now().timestamp_millis()
        {
            return Err("Necesitas el perfil titular activo.".into());
        }
        if !data["patients"].as_array().is_some_and(|ps| {
            !ps.is_empty()
                && ps
                    .iter()
                    .all(|p| valid_rut(p["rut"].as_str().unwrap_or("")))
        }) {
            return Err("La copia debe incluir pacientes con RUT válido.".into());
        }
        db::restore(&mut self.c, data).await
    }
    pub async fn attachment(&mut self, id: String) -> Result<String> {
        self.check()?;
        if self.role == "Recepción" {
            return Err("Sin permiso".into());
        }
        sqlx::query_scalar("SELECT json_extract(data,'$.content') FROM files WHERE id=?")
            .bind(id)
            .fetch_one(&mut self.c)
            .await
            .map_err(|_| "Archivo no disponible".into())
    }
    pub async fn store(&mut self, mut batch: Vec<(String, Value)>) -> Result<()> {
        self.check()?;
        if self.until > 0 && self.until <= chrono::Utc::now().timestamp_millis() {
            return Err(
                "Acceso vencido. Tus datos siguen disponibles para consulta y exportación.".into(),
            );
        }
        let mut pending = None;
        for (t, v) in &mut batch {
            let allowed = match self.role.as_str() {
                "Admin" => true,
                "Profesional" => !matches!(
                    t.as_str(),
                    "users" | "clinic" | "invoices" | "templates" | "services"
                ),
                "Recepción" => matches!(t.as_str(), "patients" | "appointments" | "invoices"),
                _ => false,
            };
            if !allowed {
                return Err("Sin permiso".into());
            }
            if t == "patients" {
                let rut = v["rut"].as_str().unwrap_or("");
                if !valid_rut(rut)
                    && !(self.dir.ends_with("demo")
                        && matches!(rut, "DEMO-001" | "DEMO-002" | "DEMO-003"))
                {
                    return Err("RUT inválido".into());
                }
            }
            if t == "appointments" && self.role == "Profesional" {
                let owner = sqlx::query_scalar::<_, String>(
                    "SELECT professional_id FROM appointments WHERE id=?",
                )
                .bind(v["id"].as_str())
                .fetch_optional(&mut self.c)
                .await
                .map_err(|_| DENIED)?;
                if owner.is_some_and(|s| s != self.uid) || v["professional_id"] != self.uid {
                    return Err("Solo agenda propia".into());
                }
            }
            if t == "patients"
                && self.role == "Recepción"
                && sqlx::query_scalar::<_, i64>("SELECT count(*) FROM patients WHERE id=?")
                    .bind(v["id"].as_str())
                    .fetch_one(&mut self.c)
                    .await
                    .map_err(|_| DENIED)?
                    > 0
            {
                return Err("Solo creación de pacientes".into());
            }
            if t == "clinical_notes" && v["void_reason"].is_string() {
                let envelope =
                    sqlx::query_scalar::<_, String>("SELECT password_hash FROM users WHERE id=?")
                        .bind(&self.uid)
                        .fetch_one(&mut self.c)
                        .await
                        .map_err(|_| DENIED)?;
                if v["void_reason"].as_str().unwrap_or("").trim().is_empty()
                    || !v["previous_version_id"].is_string()
                    || unwrap(v["signature"].as_str().unwrap_or(""), &envelope)? != self.key
                {
                    return Err("Firma o motivo inválido".into());
                }
                v.as_object_mut().ok_or(DENIED)?.remove("signature");
                v["signed_by"] = json!(self.uid);
            }
            if t == "users" {
                if pending.is_some() {
                    return Err("Un usuario por operación".into());
                }
                let login = v["login"].as_str().ok_or(DENIED)?;
                let file = credential(&self.dir, login)?;
                if v["id"] == "admin" && v["role"] != "Admin" {
                    return Err("No se puede cambiar el acceso principal".into());
                }
                let previous = sqlx::query_scalar::<_, String>(
                    "SELECT password_hash FROM users WHERE id=? AND json_extract(data,'$.login')=?",
                )
                .bind(v["id"].as_str())
                .bind(login)
                .fetch_optional(&mut self.c)
                .await
                .map_err(|_| DENIED)?;
                if v["id"] == "admin" && previous.is_none() {
                    return Err("Usuario principal inmutable".into());
                }
                let envelope = if let Some(text) = previous {
                    text
                } else {
                    if file.exists() {
                        return Err("El usuario ya existe".into());
                    }
                    if v["password"].as_str().unwrap_or("").chars().count() < 12 {
                        return Err("Usa al menos 12 caracteres".into());
                    }
                    let text = wrap(v["password"].as_str().unwrap_or(""), &self.key)?;
                    pending = Some((file, text.clone()));
                    text
                };
                v.as_object_mut().ok_or(DENIED)?.remove("password");
                v["password_hash"] = json!(envelope);
            }
            v["actor"] = json!(self.uid);
            if t == "clinical_notes" {
                v["created_by"] = json!(self.uid)
            }
            if self.role == "Profesional" && t != "patients" {
                v["professional_id"] = json!(self.uid)
            }
        }
        if let Some((file, data)) = &pending {
            write_new(file, data)?
        }
        let result = db::save(&mut self.c, batch).await;
        if result.is_err() {
            if let Some((file, _)) = pending {
                let _ = fs::remove_file(file);
            }
        }
        result
    }
    pub async fn backup(&mut self) -> Result<()> {
        self.check()?;
        let dest = sqlx::query_scalar::<_, Option<String>>(
            "SELECT json_extract(data,'$.backup') FROM clinic LIMIT 1",
        )
        .fetch_optional(&mut self.c)
        .await
        .map_err(|_| "Error de configuración")?
        .flatten()
        .unwrap_or_default();
        let root = if dest.is_empty() {
            self.dir.join("respaldos")
        } else {
            PathBuf::from(dest)
        };
        if !root.is_absolute() {
            return Err("Usa una ruta absoluta para respaldos".into());
        }
        let target = root.join(format!(
            "Ayelen-{}-{}",
            self.dir.file_name().unwrap().to_string_lossy(),
            chrono::Local::now().date_naive()
        ));
        if target.exists() {
            return Ok(());
        }
        let tmp = target.with_extension("partial");
        fn copy(dir: &Path, tmp: &Path, target: &Path) -> std::io::Result<()> {
            fs::create_dir_all(tmp)?;
            for entry in fs::read_dir(dir)? {
                let p = entry?.path();
                if p.extension().is_some_and(|s| s == "key" || s == "db") {
                    fs::copy(&p, tmp.join(p.file_name().unwrap()))?;
                }
            }
            fs::rename(tmp, target)
        }
        sqlx::query("BEGIN IMMEDIATE")
            .execute(&mut self.c)
            .await
            .map_err(|_| "Base ocupada")?;
        let result = copy(&self.dir, &tmp, &target);
        sqlx::query("ROLLBACK")
            .execute(&mut self.c)
            .await
            .map_err(|_| "Error al finalizar copia")?;
        result.map_err(|_| "Error de respaldo. Verifica la carpeta de destino.".into())
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rut_check() {
        assert!(valid_rut("12345678-5"));
        assert!(!valid_rut("12345678-K"));
        assert!(!valid_rut("1234"))
    }
    #[tokio::test]
    async fn permissions_and_restore() {
        let dir = std::env::temp_dir().join(format!("fr-{}", u64::from_le_bytes(random())));
        let pass = "contraseña de prueba";
        let mut a = login(dir.clone(), "admin".into(), pass.into())
            .await
            .unwrap();
        a.store(vec![(
            "users".into(),
            json!({"id":"r","name":"Consulta","login":"lectura","role":"Lectura","password":pass}),
        )])
        .await
        .unwrap();
        assert!(a.view().await.unwrap()["users"][0]["password_hash"].is_null());
        a.store(vec![
            ("patients".into(), json!({"id":"p","rut":"12345678-5"})),
            (
                "files".into(),
                json!({"id":"f","patient_id":"p","content":"test"}),
            ),
            (
                "appointments".into(),
                json!({"id":"a","patient_id":"p","professional_id":"admin"}),
            ),
            (
                "invoices".into(),
                json!({"id":"i","patient_id":"p","folio":"1","amount":"1000"}),
            ),
            (
                "clinical_notes".into(),
                json!({"id":"n","patient_id":"p","soap_s":"demo"}),
            ),
        ])
        .await
        .unwrap();
        assert!(a.view().await.unwrap()["files"][0]["content"].is_null());
        assert_eq!(a.attachment("f".into()).await.unwrap(), "test");
        assert!(a
            .store(vec![(
                "invoices".into(),
                json!({"id":"i2","patient_id":"p","folio":"1"})
            )])
            .await
            .is_err());
        a.store(vec![(
            "users".into(),
            json!({"id":"desk","login":"mesa","role":"Recepción","password":pass}),
        )])
        .await
        .unwrap();
        let mut desk = login(dir.clone(), "mesa".into(), pass.into())
            .await
            .unwrap();
        assert_eq!(desk.view().await.unwrap()["clinical_notes"], json!([]));
        assert!(desk.attachment("f".into()).await.is_err());
        assert!(desk
            .store(vec![(
                "clinical_notes".into(),
                json!({"id":"n2","patient_id":"p"})
            )])
            .await
            .is_err());
        drop(desk);
        a.backup().await.unwrap();
        let path = fs::read_dir(dir.join("respaldos"))
            .unwrap()
            .next()
            .unwrap()
            .unwrap()
            .path();
        let mut r = login(path, "lectura".into(), pass.into()).await.unwrap();
        assert_eq!(
            r.view().await.unwrap()["clinical_notes"][0]["soap_s"],
            "demo"
        );
        assert!(r
            .store(vec![("patients".into(), json!({"id":"x","rut":"demo"}))])
            .await
            .is_err());
        r.active -= std::time::Duration::from_secs(1801);
        assert!(r.check().is_err());
        drop(r);
        drop(a);
        fs::remove_dir_all(dir).unwrap();
    }
}

#[cfg(test)]
mod personal_tests {
    use super::*;
    #[tokio::test]
    async fn trial_reopen_and_expiration() {
        let dir = std::env::temp_dir().join(format!("fr-trial-{}", u64::from_le_bytes(random())));
        let name = "uno.dos".to_string();
        let pass = "contraseña para pruebas".to_string();
        let mut a = access(dir.clone(), name.clone(), pass.clone(), true, String::new())
            .await
            .unwrap();
        let end = a.until;
        assert!(end > chrono::Utc::now().timestamp_millis());
        assert_eq!(a.view().await.unwrap()["users"][0]["login"], name);
        a.until = 1;
        assert!(a
            .store(vec![("services".into(), json!({"id":"test"}))])
            .await
            .is_err());
        drop(a);
        let b = access(dir.clone(), name.clone(), pass.clone(), true, String::new())
            .await
            .unwrap();
        assert_eq!(end, b.until);
        drop(b);
        assert!(access(dir.clone(), name, pass, true, "falso".into())
            .await
            .is_err());
        fs::remove_dir_all(dir).unwrap();
    }
}
