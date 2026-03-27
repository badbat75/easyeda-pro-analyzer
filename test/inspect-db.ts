import Database from "better-sqlite3";

const path = "C:\\Users\\emili\\OneDrive\\Documents\\EasyEDA-Pro\\projects\\SR5400_RS232C.eprj";
const db = new Database(path, { readonly: true });

const rows = db.prepare(
  "SELECT uuid, title, docType, length(dataStr) as len, substr(dataStr, 1, 30) as prefix FROM documents"
).all() as Array<{ uuid: string; title: string; docType: number; len: number; prefix: string }>;

console.log("=== Documents ===");
for (const r of rows) {
  console.log(`  docType=${r.docType}  title=${r.title}  len=${r.len}  prefix=${JSON.stringify(r.prefix)}`);
}

const compRows = db.prepare(
  "SELECT uuid, title, docType, length(dataStr) as len, substr(dataStr, 1, 30) as prefix FROM components LIMIT 20"
).all() as Array<{ uuid: string; title: string; docType: number; len: number; prefix: string }>;

console.log("\n=== Components (first 20) ===");
for (const r of compRows) {
  console.log(`  docType=${r.docType}  title=${r.title}  len=${r.len}  prefix=${JSON.stringify(r.prefix)}`);
}

const tables = db.prepare(
  "SELECT name FROM sqlite_master WHERE type='table'"
).all() as Array<{ name: string }>;
console.log("\n=== Tables ===");
console.log(tables.map(t => t.name).join(", "));

db.close();
