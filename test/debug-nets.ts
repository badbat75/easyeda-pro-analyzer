import Database from "better-sqlite3";
import { decodeDataStr, parseDocumentSource } from "../src/parser.js";
import { parseLibrary } from "../src/library.js";
import { parseAllSchematics, transformPin } from "../src/schematic.js";

const path = "C:\\Users\\emili\\OneDrive\\Documents\\EasyEDA-Pro\\projects\\SR5400_RS232C.eprj";
const db = new Database(path, { readonly: true });

const { symbols } = parseLibrary(db);
const schematics = parseAllSchematics(db, symbols);

for (const sch of schematics) {
  console.log(`\n========== Schematic: ${sch.title} ==========`);
  console.log(`Wires: ${sch.wires.length}, Nets: ${sch.nets.length}`);
  
  // Show each wire's endpoints
  console.log(`\n--- Wire groups (first 15) ---`);
  for (let i = 0; i < Math.min(sch.wires.length, 15); i++) {
    const w = sch.wires[i];
    const endpoints = new Set<string>();
    for (const seg of w.segments) {
      endpoints.add(`${seg[0]},${seg[1]}`);
      endpoints.add(`${seg[2]},${seg[3]}`);
    }
    console.log(`  Wire ${w.id}: ${w.segments.length} segs, net="${w.netName}", endpoints: ${[...endpoints].join(" ")}`);
  }

  // Show each net
  console.log(`\n--- Nets ---`);
  for (const net of sch.nets) {
    const pinList = net.pins.map(p => `${p.designator}.${p.pinName}(${p.pinNumber})@(${p.x},${p.y})`);
    console.log(`  Net "${net.name}": ${net.wires.length} wires, pins: [${pinList.join(", ")}]`);
  }

  // For each component, show pin positions and which net they match
  console.log(`\n--- Component pin positions ---`);
  for (const comp of sch.components) {
    if (!comp.designator || comp.isPowerSymbol) continue;
    const sym = symbols.get(comp.symbolUuid);
    console.log(`\n  ${comp.designator} (${comp.reference}) at (${comp.x},${comp.y}) rot=${comp.rotation} flip=${comp.flip}`);
    for (const pin of comp.pins) {
      // Also check with flip angle fix
      const libPin = sym?.pins.find(p => p.id === pin.id);
      const flipAngle = comp.flip ? (180 - (libPin?.angle ?? 0)) : (libPin?.angle ?? 0);
      
      console.log(`    Pin ${pin.number}(${pin.name}): pos=(${pin.absX},${pin.absY}) libPos=(${pin.localX},${pin.localY}) libAngle=${libPin?.angle}° libLen=${libPin?.length}`);
    }
  }
}

db.close();
