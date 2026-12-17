// Run on the source host with writes paused. Never place this directory in Git.
import { DatabaseSync, backup } from "node:sqlite";
import { mkdirSync, realpathSync, readFileSync, writeFileSync } from "node:fs";
import { createPublicKey, createHash } from "node:crypto";
import { basename, dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
process.umask(0o077);
const [source, destination] = process.argv.slice(2);
if (!source || !destination)
  throw Error(
    "Indica la carpeta privada de origen y un destino nuevo fuera del proyecto.",
  );
const root = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const target = join(
  realpathSync(dirname(resolve(destination))),
  basename(resolve(destination)),
);
assert(
  !target.startsWith(root + sep),
  "Elige una ubicación privada fuera del proyecto.",
);
const pem = readFileSync(join(source, "license.pem"));
assert(
  createPublicKey(pem)
    .export({ type: "spki", format: "der" })
    .subarray(-32)
    .equals(readFileSync(join(root, "src-tauri/src/license.pub"))),
  "Clave incompatible",
);
const db = new DatabaseSync(join(source, "data", "web.db"), { readOnly: true });
function counts(db) {
  assert.equal(
    db.prepare("PRAGMA integrity_check").get().integrity_check,
    "ok",
  );
  assert.equal(db.prepare("PRAGMA foreign_key_check").all().length, 0);
  assert(
    db.prepare("SELECT 1 FROM accounts WHERE unlimited=1").get(),
    "Falta la cuenta titular",
  );
  return ["accounts", "events", "receipts"].map(
    (t) => db.prepare("SELECT count(*) AS n FROM " + t).get().n,
  );
}
const original = counts(db);
mkdirSync(target);
for (const dir of ["data", "backups"]) mkdirSync(join(target, dir));
const path = join(target, "data/web.db");
await backup(db, path);
const copy = new DatabaseSync(path, { readOnly: true });
assert.deepEqual(counts(copy), original);
assert.deepEqual(counts(db), original);
copy.close();
db.close();
writeFileSync(join(target, "license.pem"), pem, { flag: "wx" });
writeFileSync(
  join(target, "SHA256SUMS"),
  ["data/web.db", "license.pem"]
    .map(
      (f) =>
        createHash("sha256")
          .update(readFileSync(join(target, f)))
          .digest("hex") +
        "  " +
        f +
        "\n",
    )
    .join(""),
  { flag: "wx" },
);
console.log(
  "Copia privada verificada. Conserva el original hasta validar el destino.",
);
