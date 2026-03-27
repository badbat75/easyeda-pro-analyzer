import { openProject, type SchematicComponentEntry } from "../src/analyzer.js";

const path = "C:\\Users\\emili\\OneDrive\\Documents\\EasyEDA-Pro\\projects\\SR5400_RS232C.eprj";
const analyzer = openProject(path);

function isSchComp(c: unknown): c is SchematicComponentEntry {
  return typeof c === "object" && c !== null && "schematic" in c && "isPowerSymbol" in c;
}

console.log("=== ALL schematic components ===");
const comps = analyzer.listComponents("schematic").filter(isSchComp);
for (const c of comps) {
  console.log(`  ${c.designator}  ref=${c.reference}  device=${c.deviceName}  footprint=${c.footprintName}  sch=${c.schematic}  pins=${c.pinCount}  power=${c.isPowerSymbol}`);
}

console.log("\n=== All nets ===");
const nets = analyzer.listNets("schematic");
for (const n of nets) {
  console.log(`  ${n}`);
  const trace = analyzer.traceNet(n);
  console.log(`    sch connections: ${trace.schematicConnections.length}`);
  for (const sc of trace.schematicConnections) {
    console.log(`      schematic: ${sc.schematic}, pins: ${sc.pins.length}, wires: ${sc.wireCount}`);
    for (const p of sc.pins) {
      console.log(`        ${p.designator}.${p.pinName}(${p.pinNumber}) @ (${p.position.x},${p.position.y})`);
    }
  }
}

console.log("\n=== IC91 detail ===");
const ic91 = analyzer.getComponent("IC91");
if (ic91) {
  console.log(`designator: ${ic91.designator}`);
  console.log(`device: ${ic91.deviceName}`);
  console.log(`footprint: ${ic91.footprintName}`);
  console.log(`pins:`);
  for (const p of ic91.placedPins) {
    console.log(`  ${p.name} (#${p.number}) type=${p.type} @ (${p.absolutePosition.x},${p.absolutePosition.y})`);
  }
  console.log(`pcbPlacements: ${JSON.stringify(ic91.pcbPlacements, null, 2)}`);
}

console.log("\n=== IC92 detail ===");
const ic92 = analyzer.getComponent("IC92");
if (ic92) {
  console.log(`designator: ${ic92.designator}`);
  console.log(`device: ${ic92.deviceName}`);
  console.log(`footprint: ${ic92.footprintName}`);
  console.log(`pins:`);
  for (const p of ic92.placedPins) {
    console.log(`  ${p.name} (#${p.number}) type=${p.type} @ (${p.absolutePosition.x},${p.absolutePosition.y})`);
  }
  console.log(`pcbPlacements: ${JSON.stringify(ic92.pcbPlacements, null, 2)}`);
}

console.log("\n=== findConnections IC92.TXD ===");
console.log(JSON.stringify(analyzer.findConnections("IC92", "TXD"), null, 2));

console.log("\n=== findConnections IC91.TXD ===");
console.log(JSON.stringify(analyzer.findConnections("IC91", "TXD"), null, 2));

analyzer.close();
