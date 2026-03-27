import Database from "better-sqlite3";
import { gunzipSync } from "zlib";
import { parseDocumentSource, decodeDataStr } from "../src/parser.js";
import { transformPin } from "../src/schematic.js";

const path = "C:\\Users\\emili\\OneDrive\\Documents\\EasyEDA-Pro\\projects\\SR5400_RS232C.eprj";
const db = new Database(path, { readonly: true });

// Step 1: Find IC92's symbol UUID from the usbc schematic
const usbcRow = db.prepare("SELECT uuid, title FROM documents WHERE docType = 1 AND title LIKE '%usb%'").get() as { uuid: string; title: string } | undefined;
if (!usbcRow) { console.log("USB schematic not found"); process.exit(1); }
console.log(`USB schematic: ${usbcRow.title} uuid=${usbcRow.uuid}`);

const dsRow = db.prepare("SELECT dataStr FROM documents WHERE uuid = ?").get(usbcRow.uuid) as { dataStr: string } | undefined;
if (!dsRow?.dataStr) { console.log("No dataStr"); process.exit(1); }
const text = decodeDataStr(dsRow.dataStr);
const elements = parseDocumentSource(text);

// Find IC92 component
const attrsByParent = new Map<string, Map<string, string>>();
for (const el of elements) {
  if (el.type === "ATTR") {
    const arr = el.raw;
    const parentId = String(arr[2]);
    if (!attrsByParent.has(parentId)) attrsByParent.set(parentId, new Map());
    attrsByParent.get(parentId)!.set(String(arr[3]), String(arr[4]));
  }
}

let ic92Id = "";
let ic92SymbolUuid = "";
let ic92X = 0, ic92Y = 0, ic92Rot = 0, ic92Flip = 0;
for (const el of elements) {
  if (el.type === "COMPONENT") {
    const arr = el.raw;
    const id = String(arr[1]);
    const attrs = attrsByParent.get(id);
    if (attrs?.get("Designator") === "IC92") {
      ic92Id = id;
      ic92SymbolUuid = attrs.get("Symbol") ?? "";
      ic92X = Number(arr[3]);
      ic92Y = Number(arr[4]);
      ic92Rot = Number(arr[5]);
      ic92Flip = Number(arr[6]);
      console.log(`IC92: id=${id} x=${ic92X} y=${ic92Y} rot=${ic92Rot} flip=${ic92Flip} symbol=${ic92SymbolUuid}`);
    }
  }
}

// Step 2: Load library symbol pins
const compRow = db.prepare("SELECT dataStr FROM components WHERE uuid = ?").get(ic92SymbolUuid) as { dataStr: string } | undefined;
if (!compRow?.dataStr) { console.log("Symbol not found in components table"); process.exit(1); }
const libText = decodeDataStr(compRow.dataStr);
const libElements = libText.trim().split("\n");
const libAttrs = new Map<string, Map<string, string>>();
const libPins: Array<{ id: string; x: number; y: number; length: number; angle: number; name: string; number: string }> = [];

for (const line of libElements) {
  try {
    const arr = JSON.parse(line);
    if (arr[0] === "PIN") {
      const pinId = String(arr[1]);
      libPins.push({ id: pinId, x: Number(arr[4]), y: Number(arr[5]), length: Number(arr[6]), angle: Number(arr[7]), name: "", number: "" });
    } else if (arr[0] === "ATTR" && arr[2]) {
      const parentId = String(arr[2]);
      if (!libAttrs.has(parentId)) libAttrs.set(parentId, new Map());
      libAttrs.get(parentId)!.set(String(arr[3]), String(arr[4]));
    }
  } catch { }
}
for (const pin of libPins) {
  const attrs = libAttrs.get(pin.id);
  if (attrs) { pin.name = attrs.get("NAME") ?? ""; pin.number = attrs.get("NUMBER") ?? ""; }
}

console.log(`\n=== IC92 Library Symbol Pins (raw) ===`);
for (const pin of libPins) {
  const abs = transformPin(pin.x, pin.y, pin.length, pin.angle, ic92X, ic92Y, ic92Rot, ic92Flip);
  const bodyAbs = { x: ic92X + pin.x, y: ic92Y + pin.y };
  console.log(`  Pin ${pin.number} (${pin.name}): libPos=(${pin.x},${pin.y}) len=${pin.length} angle=${pin.angle}°`);
  console.log(`    bodyAbs=(${bodyAbs.x},${bodyAbs.y}) computedTip=(${abs.x},${abs.y})`);
}

// Step 3: Collect all wire endpoints
const wireEndpoints = new Set<string>();
const wires = elements.filter(e => e.type === "WIRE");
for (const w of wires) {
  const arr = w.raw;
  const segs = arr[2] as number[][];
  for (const seg of segs) {
    wireEndpoints.add(`${seg[0]},${seg[1]}`);
    wireEndpoints.add(`${seg[2]},${seg[3]}`);
  }
}
console.log(`\nWire endpoints count: ${wireEndpoints.size}`);

// Step 4: For each pin, check if body or tip matches a wire endpoint
console.log(`\n=== Pin vs Wire Matching ===`);
for (const pin of libPins) {
  const abs = transformPin(pin.x, pin.y, pin.length, pin.angle, ic92X, ic92Y, ic92Rot, ic92Flip);
  const bodyAbs = { x: ic92X + pin.x, y: ic92Y + pin.y };
  const tipKey = `${abs.x},${abs.y}`;
  const bodyKey = `${bodyAbs.x},${bodyAbs.y}`;
  const tipMatch = wireEndpoints.has(tipKey);
  const bodyMatch = wireEndpoints.has(bodyKey);
  console.log(`  Pin ${pin.number} (${pin.name}): body(${bodyAbs.x},${bodyAbs.y})${bodyMatch ? " ✓WIRE" : ""} tip(${abs.x},${abs.y})${tipMatch ? " ✓WIRE" : ""}`);
}

// Step 5: Also check for JK91 (flipped component) from rs232c schematic
console.log(`\n=== Checking JK91 (flipped) from rs232c schematic ===`);
const rs232Row = db.prepare("SELECT uuid, title FROM documents WHERE docType = 1 AND title LIKE '%rs232%'").get() as { uuid: string; title: string } | undefined;
if (rs232Row) {
  const dsRow2 = db.prepare("SELECT dataStr FROM documents WHERE uuid = ?").get(rs232Row.uuid) as { dataStr: string } | undefined;
  if (dsRow2?.dataStr) {
    const text2 = decodeDataStr(dsRow2.dataStr);
    const elements2 = parseDocumentSource(text2);
    const attrs2 = new Map<string, Map<string, string>>();
    for (const el of elements2) {
      if (el.type === "ATTR") {
        const arr = el.raw;
        const parentId = String(arr[2]);
        if (!attrs2.has(parentId)) attrs2.set(parentId, new Map());
        attrs2.get(parentId)!.set(String(arr[3]), String(arr[4]));
      }
    }

    let jk91Id = "", jk91Sym = "";
    let jk91X = 0, jk91Y = 0, jk91Rot = 0, jk91Flip = 0;
    for (const el of elements2) {
      if (el.type === "COMPONENT") {
        const arr = el.raw;
        const id = String(arr[1]);
        const a = attrs2.get(id);
        if (a?.get("Designator") === "JK91") {
          jk91Id = id;
          jk91Sym = a.get("Symbol") ?? "";
          jk91X = Number(arr[3]);
          jk91Y = Number(arr[4]);
          jk91Rot = Number(arr[5]);
          jk91Flip = Number(arr[6]);
          console.log(`JK91: id=${id} x=${jk91X} y=${jk91Y} rot=${jk91Rot} flip=${jk91Flip} symbol=${jk91Sym}`);
        }
      }
    }

    if (jk91Sym) {
      const jkCompRow = db.prepare("SELECT dataStr FROM components WHERE uuid = ?").get(jk91Sym) as { dataStr: string } | undefined;
      if (jkCompRow?.dataStr) {
        const jkLibText = decodeDataStr(jkCompRow.dataStr);
        const jkLibEls = jkLibText.trim().split("\n");
        const jkAttrs = new Map<string, Map<string, string>>();
        const jkPins: Array<{ id: string; x: number; y: number; length: number; angle: number; name: string; number: string }> = [];
        for (const line of jkLibEls) {
          try {
            const arr = JSON.parse(line);
            if (arr[0] === "PIN") {
              const pinId = String(arr[1]);
              jkPins.push({ id: pinId, x: Number(arr[4]), y: Number(arr[5]), length: Number(arr[6]), angle: Number(arr[7]), name: "", number: "" });
            } else if (arr[0] === "ATTR" && arr[2]) {
              const parentId = String(arr[2]);
              if (!jkAttrs.has(parentId)) jkAttrs.set(parentId, new Map());
              jkAttrs.get(parentId)!.set(String(arr[3]), String(arr[4]));
            }
          } catch { }
        }
        for (const pin of jkPins) {
          const a = jkAttrs.get(pin.id);
          if (a) { pin.name = a.get("NAME") ?? ""; pin.number = a.get("NUMBER") ?? ""; }
        }

        const wireEndpoints2 = new Set<string>();
        for (const w of elements2.filter(e => e.type === "WIRE")) {
          const arr = w.raw;
          const segs = arr[2] as number[][];
          for (const seg of segs) {
            wireEndpoints2.add(`${seg[0]},${seg[1]}`);
            wireEndpoints2.add(`${seg[2]},${seg[3]}`);
          }
        }

        console.log(`JK91 pins: ${jkPins.length}, wire endpoints: ${wireEndpoints2.size}`);
        for (const pin of jkPins) {
          const abs = transformPin(pin.x, pin.y, pin.length, pin.angle, jk91X, jk91Y, jk91Rot, jk91Flip);
          const bodyAbs = { x: jk91X + pin.x, y: jk91Y + pin.y };
          const tipMatch = wireEndpoints2.has(`${abs.x},${abs.y}`);
          const bodyMatch = wireEndpoints2.has(`${bodyAbs.x},${bodyAbs.y}`);
          console.log(`  Pin ${pin.number} (${pin.name}): libPos=(${pin.x},${pin.y}) len=${pin.length} angle=${pin.angle}° flip=${jk91Flip}`);
          console.log(`    bodyAbs=(${bodyAbs.x},${bodyAbs.y})${bodyMatch ? " ✓WIRE" : ""} computedTip=(${abs.x},${abs.y})${tipMatch ? " ✓WIRE" : ""}`);
        }
      }
    }
  }
}

// Step 6: Check USB2 (flip=1, no rotation)
console.log(`\n=== Checking USB2 (flip=1) from usbc schematic ===`);
let usb2X = 0, usb2Y = 0, usb2Rot = 0, usb2Flip = 0, usb2Sym = "";
for (const el of elements) {
  if (el.type === "COMPONENT") {
    const arr = el.raw;
    const id = String(arr[1]);
    const a = attrsByParent.get(id);
    if (a?.get("Designator") === "USB2") {
      usb2X = Number(arr[3]);
      usb2Y = Number(arr[4]);
      usb2Rot = Number(arr[5]);
      usb2Flip = Number(arr[6]);
      usb2Sym = a.get("Symbol") ?? "";
      console.log(`USB2: x=${usb2X} y=${usb2Y} rot=${usb2Rot} flip=${usb2Flip} symbol=${usb2Sym}`);
    }
  }
}

if (usb2Sym) {
  const usb2CompRow = db.prepare("SELECT dataStr FROM components WHERE uuid = ?").get(usb2Sym) as { dataStr: string } | undefined;
  if (usb2CompRow?.dataStr) {
    const usb2LibText = decodeDataStr(usb2CompRow.dataStr);
    const usb2LibEls = usb2LibText.trim().split("\n");
    const usb2Attrs = new Map<string, Map<string, string>>();
    const usb2Pins: Array<{ id: string; x: number; y: number; length: number; angle: number; name: string; number: string }> = [];
    for (const line of usb2LibEls) {
      try {
        const arr = JSON.parse(line);
        if (arr[0] === "PIN") {
          const pinId = String(arr[1]);
          usb2Pins.push({ id: pinId, x: Number(arr[4]), y: Number(arr[5]), length: Number(arr[6]), angle: Number(arr[7]), name: "", number: "" });
        } else if (arr[0] === "ATTR" && arr[2]) {
          const parentId = String(arr[2]);
          if (!usb2Attrs.has(parentId)) usb2Attrs.set(parentId, new Map());
          usb2Attrs.get(parentId)!.set(String(arr[3]), String(arr[4]));
        }
      } catch { }
    }
    for (const pin of usb2Pins) {
      const a = usb2Attrs.get(pin.id);
      if (a) { pin.name = a.get("NAME") ?? ""; pin.number = a.get("NUMBER") ?? ""; }
    }

    for (const pin of usb2Pins) {
      const abs = transformPin(pin.x, pin.y, pin.length, pin.angle, usb2X, usb2Y, usb2Rot, usb2Flip);
      const bodyAbs = { x: usb2X + pin.x, y: usb2Y + pin.y };
      const tipMatch = wireEndpoints.has(`${abs.x},${abs.y}`);
      const bodyMatch = wireEndpoints.has(`${bodyAbs.x},${bodyAbs.y}`);
      console.log(`  Pin ${pin.number} (${pin.name}): libPos=(${pin.x},${pin.y}) len=${pin.length} angle=${pin.angle}° flip=${usb2Flip}`);
      console.log(`    bodyAbs=(${bodyAbs.x},${bodyAbs.y})${bodyMatch ? " ✓WIRE" : ""} computedTip=(${abs.x},${abs.y})${tipMatch ? " ✓WIRE" : ""}`);
    }
  }
}

db.close();
