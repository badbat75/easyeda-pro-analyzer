import { openProject } from "../src/analyzer.js";

const path = "C:\\Users\\emili\\OneDrive\\Documents\\EasyEDA-Pro\\projects\\SR5400_RS232C.eprj";
const analyzer = openProject(path);

const summary = analyzer.getSchematicSummary();
console.log(`Project: ${summary.schematicCount} schematics, ${summary.totalComponents} components`);
console.log();

const components = analyzer.listComponents("schematic");
const nonPower = components.filter(c => "isPowerSymbol" in c && !c.isPowerSymbol && "pinCount" in c && c.pinCount > 0);

let totalPins = 0;
let matchedPins = 0;
let unmatchedDetails: Array<{ sch: string; desig: string; pin: string; absPos: string }> = [];

for (const comp of nonPower) {
  const detail = analyzer.getComponent(comp.designator);
  if (!detail) continue;

  for (const pin of detail.placedPins) {
    totalPins++;
    const conn = analyzer.findConnections(comp.designator, pin.name || pin.number);
    if ("error" in conn) continue;

    if (conn.connectedNets.length > 0 || conn.connectedTo.length > 0) {
      matchedPins++;
    } else {
      unmatchedDetails.push({
        sch: detail.schematic,
        desig: comp.designator,
        pin: `${pin.number}(${pin.name})`,
        absPos: `${pin.absolutePosition.x},${pin.absolutePosition.y}`,
      });
    }
  }
}

console.log(`Pin matching: ${matchedPins}/${totalPins} pins matched to nets`);
console.log(`Match rate: ${(matchedPins / totalPins * 100).toFixed(1)}%`);

if (unmatchedDetails.length > 0) {
  console.log(`\nUnmatched pins (${unmatchedDetails.length}):`);
  for (const d of unmatchedDetails) {
    console.log(`  [${d.sch}] ${d.desig} pin ${d.pin} at (${d.absPos})`);
  }
}

// Test specific connections
console.log("\n=== Specific connection tests ===");
const tests = [
  { desig: "IC92", pin: "USBDP", expectNet: true },
  { desig: "IC92", pin: "USBDM", expectNet: true },
  { desig: "IC92", pin: "TXD", expectNet: true },
  { desig: "IC92", pin: "RXD", expectNet: true },
  { desig: "IC92", pin: "VCC", expectNet: true },
  { desig: "IC92", pin: "GND", expectNet: true },
  { desig: "IC91", pin: "T1IN", expectNet: true },
  { desig: "IC91", pin: "R1OUT", expectNet: true },
  { desig: "IC91", pin: "VCC", expectNet: true },
  { desig: "USB2", pin: "D+", expectNet: true },
  { desig: "USB2", pin: "D-", expectNet: true },
  { desig: "USB2", pin: "VCC", expectNet: true },
  { desig: "D1", pin: "1", expectNet: true },
  { desig: "D1", pin: "3", expectNet: true },
  { desig: "JK91", pin: "1", expectNet: true },
  { desig: "JK91", pin: "3", expectNet: true },
  { desig: "BN40", pin: "1", expectNet: true },
  { desig: "BN40", pin: "2", expectNet: true },
];

for (const t of tests) {
  const conn = analyzer.findConnections(t.desig, t.pin);
  if ("error" in conn) {
    console.log(`  ${t.desig}.${t.pin}: ERROR - ${conn.error}`);
  } else {
    const hasNets = conn.connectedNets.length > 0;
    const hasConn = conn.connectedTo.length > 0;
    const status = (hasNets || hasConn) ? "OK" : "MISSING";
    const nets = conn.connectedNets.join(", ") || "(none)";
    const peers = conn.connectedTo.map(c => `${c.designator}.${c.pinName}`).join(", ") || "(none)";
    console.log(`  ${t.desig}.${t.pin}: [${status}] nets=[${nets}] connectedTo=[${peers}]`);
  }
}

analyzer.close();
