CREATE TABLE IF NOT EXISTS audit_log(id INTEGER PRIMARY KEY, note_id TEXT REFERENCES clinical_notes(id), created_by TEXT, action TEXT, table_name TEXT DEFAULT 'clinical_notes', record_id TEXT, ip TEXT DEFAULT 'local', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TRIGGER IF NOT EXISTS note_insert AFTER INSERT ON clinical_notes BEGIN
INSERT INTO audit_log(note_id,created_by,action,record_id) VALUES(NEW.id,NEW.created_by,CASE WHEN NEW.previous_version_id IS NULL THEN 'Creación' ELSE 'Nueva versión' END,NEW.id);
END;
CREATE TRIGGER IF NOT EXISTS note_update BEFORE UPDATE ON clinical_notes BEGIN SELECT RAISE(ABORT,'Nota inmutable'); END;
CREATE TRIGGER IF NOT EXISTS note_delete BEFORE DELETE ON clinical_notes BEGIN SELECT RAISE(ABORT,'Nota inmutable'); END;
CREATE TRIGGER IF NOT EXISTS audit_update BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT,'Auditoría inmutable'); END;
CREATE TRIGGER IF NOT EXISTS audit_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT,'Auditoría inmutable'); END;
