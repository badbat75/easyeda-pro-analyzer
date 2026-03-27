import Database from "better-sqlite3";
import { inflateSync } from "zlib";

const path = "C:\\Users\\emili\\OneDrive\\Documents\\EasyEDA-Pro\\projects\\SR5400_RS232C.eprj";
const db = new Database(path, { readonly: true });

const allDocs = db.prepare(
  "SELECT uuid, title, docType, dataStr FROM documents"
).all() as Array<{ uuid: string; title: string; docType: number; dataStr: string | Buffer | null }>;

console.log(`Total documents: ${allDocs.length}`);
for (const doc of allDocs) {
  const ds = doc.dataStr;
  const type = typeof ds;
  const isBuffer = Buffer.isBuffer(ds);
  const len = ds ? ds.length : 0;
  const prefix = ds ? (isBuffer ? ds.toString("utf8", 0, Math.min(30, ds.length)) : String(ds).substring(0, 30)) : "NULL";
  console.log(`  uuid=${doc.uuid.substring(0, 8)}... docType=${doc.docType} title=${doc.title} type=${type} isBuffer=${isBuffer} len=${len} prefix=${JSON.stringify(prefix)}`);
}

for (const doc of allDocs) {
  const ds = doc.dataStr;
  if (!ds) continue;
  const str = typeof ds === "string" ? ds : ds.toString("utf8");
  if (!str.startsWith("base64")) continue;
  const b64 = str.slice(6);
  const compressed = Buffer.from(b64, "base64");
  console.log(`\n--- docType=${doc.docType} title=${doc.title} ---`);
  console.log(`b64 len=${b64.length}, decoded bytes=${compressed.length}, first 4 hex=${compressed.toString("hex", 0, 4)}`);
  try {
    const inflated = inflateSync(compressed);
    console.log(`Inflate OK, length=${inflated.length}`);
    console.log(`First 200 chars: ${inflated.toString("utf8", 0, 200)}`);
  } catch (e: any) {
    console.log(`Inflate FAILED: ${e.message}`);
    console.log(`First 20 hex: ${compressed.toString("hex", 0, 20)}`);
  }
}

db.close();
