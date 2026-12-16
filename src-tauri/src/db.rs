use serde_json::{json, Value};
use sqlx::{sqlite::SqliteConnectOptions, Connection, Row, SqliteConnection};
use std::path::Path;
pub type Result<T> = std::result::Result<T, String>;
const TABLES: &[(&str, &str)] = &[
    ("users", "name role password_hash"),
    (
        "patients",
        "rut names surnames birthdate phone email prevision allergies blood_type",
    ),
    (
        "appointments",
        "patient_id professional_id date duration type status",
    ),
    (
        "clinical_notes",
        "patient_id version soap_s soap_o soap_a soap_p previous_version_id created_by",
    ),
    ("prenatal_controls", "patient_id fur next_date"),
    ("gyne_controls", "patient_id next_date"),
    ("exam_states", "patient_id"),
    ("exams", "patient_id"),
    ("prescriptions", "patient_id"),
    ("scales_results", "patient_id score date professional_id"),
    ("invoices", "patient_id folio amount payment service"),
    ("templates", "name"),
    ("files", "patient_id"),
    ("clinic", "name certificate"),
    ("services", "name price"),
];
fn error(e: sqlx::Error) -> String {
    if e.as_database_error()
        .is_some_and(|d| d.is_unique_violation())
    {
        "RUT, folio o versión ya registrada.".into()
    } else {
        "No se pudo procesar la base local. Verifica la clave y los datos.".into()
    }
}
pub async fn open(path: &Path, password: &str) -> Result<SqliteConnection> {
    if password.chars().count() < 12 || password.contains('\0') {
        return Err("Usa al menos 12 caracteres.".into());
    }
    let options = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true)
        .pragma("key", format!("'{}'", password.replace("'", "''")))
        .pragma("temp_store", "MEMORY")
        .pragma("recursive_triggers", "ON");
    let mut c = SqliteConnection::connect_with(&options)
        .await
        .map_err(error)?;
    sqlx::query_scalar::<_, String>("PRAGMA cipher_version")
        .fetch_one(&mut c)
        .await
        .map_err(error)?;
    let mut tx = c.begin().await.map_err(error)?;
    for &(table, fields) in TABLES {
        let mut sql=format!("CREATE TABLE IF NOT EXISTS {table}(id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)),created_at TEXT DEFAULT CURRENT_TIMESTAMP");
        for key in fields.split_whitespace() {
            let constraint = match key {
                "rut" | "folio" => " NOT NULL UNIQUE",
                "patient_id" => " NOT NULL REFERENCES patients(id)",
                "professional_id" | "created_by" => " NOT NULL REFERENCES users(id)",
                "previous_version_id" => " UNIQUE REFERENCES clinical_notes(id)",
                _ => "",
            };
            sql.push_str(&format!(
                ",{key} GENERATED ALWAYS AS (json_extract(data,'$.{key}')) STORED{constraint}"
            ));
        }
        sqlx::query(&(sql + ")"))
            .execute(&mut *tx)
            .await
            .map_err(error)?;
    }
    sqlx::query(include_str!("audit.sql"))
        .execute(&mut *tx)
        .await
        .map_err(error)?;
    tx.commit().await.map_err(error)?;
    Ok(c)
}
pub async fn snapshot(c: &mut SqliteConnection) -> Result<Value> {
    let mut out = json!({});
    for &(t, _) in TABLES {
        let projection = if t == "files" {
            "json_remove(data,'$.content') AS data"
        } else {
            "data"
        };
        let rows = sqlx::query(&format!(
            "SELECT id,created_at,{projection} FROM {t} ORDER BY rowid"
        ))
        .fetch_all(&mut *c)
        .await
        .map_err(error)?;
        let mut list = vec![];
        for row in rows {
            let mut v: Value =
                serde_json::from_str(row.get("data")).map_err(|_| "Registro inválido")?;
            v["id"] = json!(row.get::<String, _>("id"));
            v["created_at"] = json!(row.get::<String, _>("created_at"));
            list.push(v);
        }
        out[t] = json!(list);
    }
    Ok(out)
}
pub async fn save(c: &mut SqliteConnection, batch: Vec<(String, Value)>) -> Result<()> {
    let mut tx = c.begin().await.map_err(error)?;
    for (t, mut v) in batch {
        if !TABLES.iter().any(|&(name, _)| name == t) {
            return Err("Tabla inválida".into());
        }
        let id = v["id"]
            .as_str()
            .filter(|s| !s.is_empty())
            .ok_or("Falta identificador")?
            .to_owned();
        if t == "clinical_notes" {
            let mut version = 1;
            if let Some(prev) = v["previous_version_id"].as_str() {
                version += sqlx::query_scalar::<_, i64>(
                    "SELECT version FROM clinical_notes WHERE id=? AND patient_id=?",
                )
                .bind(prev)
                .bind(v["patient_id"].as_str())
                .fetch_one(&mut *tx)
                .await
                .map_err(error)?;
            }
            v["version"] = json!(version);
        }
        let update = match t.as_str() {
            "patients" | "appointments" | "templates" | "users" | "clinic" | "services" => {
                " ON CONFLICT(id) DO UPDATE SET data=excluded.data"
            }
            _ => "",
        };
        sqlx::query(&format!("INSERT INTO {t}(id,data) VALUES (?,?){update}"))
            .bind(&id)
            .bind(v.to_string())
            .execute(&mut *tx)
            .await
            .map_err(error)?;
        if t != "clinical_notes" {
            sqlx::query("INSERT INTO audit_log(created_by,action,table_name,record_id) VALUES (?,'Guardado',?,?)").bind(v["actor"].as_str()).bind(&t).bind(&id).execute(&mut *tx).await.map_err(error)?;
        }
    }
    tx.commit().await.map_err(error)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn encrypted_history() {
        let path = std::env::temp_dir().join(format!("fr-test-{}.db", std::process::id()));
        let pass = "clave de prueba 'ñ";
        let mut c = open(&path, pass).await.unwrap();
        let note = json!({"id":"n","patient_id":"p","created_by":"u","soap_s":"síntoma ficticio"});
        save(
            &mut c,
            vec![
                ("users".into(), json!({"id":"u"})),
                ("patients".into(), json!({"id":"p","rut":"demo"})),
                ("clinical_notes".into(), note.clone()),
            ],
        )
        .await
        .unwrap();
        assert!(save(&mut c, vec![("clinical_notes".into(), note.clone())])
            .await
            .is_err());
        for sql in [
            "UPDATE clinical_notes SET data='{}'",
            "DELETE FROM clinical_notes",
            "DELETE FROM audit_log",
        ] {
            assert!(sqlx::query(sql).execute(&mut c).await.is_err())
        }
        let mut v = note;
        v["id"] = json!("n2");
        v["previous_version_id"] = json!("n");
        save(&mut c, vec![("clinical_notes".into(), v)])
            .await
            .unwrap();
        c.close().await.unwrap();
        assert!(!std::fs::read(&path).unwrap().starts_with(b"SQLite format"));
        assert!(open(&path, "clave equivocada").await.is_err());
        let mut c = open(&path, pass).await.unwrap();
        assert_eq!(
            snapshot(&mut c).await.unwrap()["clinical_notes"][1]["version"],
            2
        );
        assert_eq!(
            sqlx::query_scalar::<_, i64>(
                "SELECT count(*) FROM audit_log WHERE note_id IS NOT NULL"
            )
            .fetch_one(&mut c)
            .await
            .unwrap(),
            2
        );
        c.close().await.unwrap();
        std::fs::remove_file(path).unwrap();
    }
}
