import Database from "better-sqlite3";
import { gunzipSync } from "zlib";
import { parseDocumentSource } from "../src/parser.js";

const path = "C:\\Users\\emili\\OneDrive\\Documents\\EasyEDA-Pro\\projects\\SR5400_RS232C.eprj";
const db = new Database(path, { readonly: true });

const rows = db.prepare("SELECT uuid, title, docType FROM documents WHERE docType = 1").all() as Array<{ uuid: string; title: string; docType: number }>;

for (const row of rows) {
  console.log(`\n========== Schematic: ${row.title} (uuid=${row.uuid}) ==========`);
  const dsRow = db.prepare("SELECT dataStr FROM documents WHERE uuid = ?").get(row.uuid) as { dataStr: string } | undefined;
  if (!dsRow?.dataStr) { console.log("No dataStr"); continue; }

  const ds = dsRow.dataStr;
  const b64 = ds.slice(6);
  const text = gunzipSync(Buffer.from(b64, "base64")).toString("utf-8");
  const elements = parseDocumentSource(text);

  console.log(`Total elements: ${elements.length}`);
  const types = new Map<string, number>();
  for (const el of elements) {
    types.set(el.type, (types.get(el.type) ?? 0) + 1);
  }
  console.log("Element types:", Object.fromEntries(types));

  console.log("\n--- WIRE elements ---");
  const wires = elements.filter(e => e.type === "WIRE");
  for (const w of wires) {
    const arr = w.raw;
    console.log(`  WIRE id=${arr[1]} segments=${JSON.stringify(arr[2])}`);
  }

  console.log("\n--- NET ATTR elements ---");
  const attrs = elements.filter(e => e.type === "ATTR");
  for (const a of attrs) {
    const arr = a.raw;
    const key = String(arr[3]);
    if (key === "NET" || key === "Name" || key === "Designator") {
      console.log(`  ATTR parent=${arr[2]} key=${key} value=${arr[4]}`);
    }
  }

  console.log("\n--- COMPONENT elements (first 10) ---");
  const comps = elements.filter(e => e.type === "COMPONENT");
  for (const c of comps.slice(0, 10)) {
    const arr = c.raw;
    console.log(`  COMPONENT id=${arr[1]} ref=${arr[2]} x=${arr[3]} y=${arr[4]} rot=${arr[5]} flip=${arr[6]}`);
    console.log(`    props=${JSON.stringify(arr[7])}`);
  }

  console.log("\n--- PIN elements (first 20) ---");
  const pins = elements.filter(e => e.type === "PIN");
  for (const p of pins.slice(0, 20)) {
    const arr = p.raw;
    console.log(`  PIN id=${arr[1]} x=${arr[4]} y=${arr[5]} len=${arr[6]} angle=${arr[7]}`);
  }

  console.log("\n--- LIBRARY elements ---");
  const libs = elements.filter(e => e.type === "LIBRARY");
  for (const l of libs.slice(0, 5)) {
    const arr = l.raw;
    console.log(`  LIBRARY id=${arr[1]} data=${JSON.stringify(arr[2] ?? arr.slice(0,5))}`);
  }

  console.log("\n--- RECT / CIRCLE / TEXT elements (first 5 each) ---");
  for (const t of ["RECT", "CIRCLE", "TEXT", "LABEL", "NET_LABEL", "NETFLAG", "NET_PIN", "JUNCTION"]) {
    const els = elements.filter(e => e.type === t);
    if (els.length > 0) {
      console.log(`  ${t} count=${els.length}`);
      for (const e of els.slice(0, 3)) {
        console.log(`    raw=${JSON.stringify(e.raw.slice(0, 10))}`);
      }
    }
  }
}

db.close();
