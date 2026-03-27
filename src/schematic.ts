import Database from "better-sqlite3";
import type {
  SchElement,
  SchComponent,
  SchComponentPin,
  SchWire,
  SchNet,
  LibrarySymbol,
} from "./models.js";
import { parseElements, parseDocumentByUuid } from "./parser.js";

export interface ParsedSchematic {
  uuid: string;
  title: string;
  elements: SchElement[];
  components: SchComponent[];
  wires: SchWire[];
  nets: SchNet[];
}

export function parseSchematic(
  db: Database.Database,
  symbols: Map<string, LibrarySymbol>,
  docUuid?: string
): ParsedSchematic {
  let elements: SchElement[];
  let docTitle = "";
  let schematicUuid = "";

  if (docUuid) {
    elements = parseDocumentByUuid(db, docUuid);
  } else {
    elements = parseElements(db, 1);
  }

  for (const el of elements) {
    if (el.type === "HEAD") {
      const arr = el.raw;
      if (arr.length > 2 && arr[2]) docTitle = String(arr[2]);
    }
  }

  const attrsByParent = new Map<string, Map<string, any>>();
  for (const el of elements) {
    if (el.type === "ATTR") {
      const arr = el.raw as any[];
      const parentId = String(arr[2]);
      if (!attrsByParent.has(parentId)) attrsByParent.set(parentId, new Map());
      const map = attrsByParent.get(parentId)!;
      map.set(String(arr[3]), {
        value: arr[4],
        x: arr[6] ?? null,
        y: arr[7] ?? null,
        visible: arr[5] ?? null,
      });
    }
  }

  const components: SchComponent[] = [];
  for (const el of elements) {
    if (el.type !== "COMPONENT") continue;
    const arr = el.raw as any[];
    const compId = String(arr[1]);
    const attrs = attrsByParent.get(compId) ?? new Map();

    const symUuid = attrs.get("Symbol")?.value ?? "";
    const libSymbol = symUuid ? symbols.get(symUuid) : undefined;

    const comp: SchComponent = {
      id: compId,
      reference: String(arr[2] ?? ""),
      x: Number(arr[3]) ?? 0,
      y: Number(arr[4]) ?? 0,
      rotation: Number(arr[5]) ?? 0,
      flip: Number(arr[6]) ?? 0,
      props: typeof arr[7] === "object" && arr[7] !== null ? arr[7] as Record<string, string> : {},
      designator: String(attrs.get("Designator")?.value ?? ""),
      symbolUuid: symUuid,
      deviceUuid: String(attrs.get("Device")?.value ?? ""),
      footprintName: String(attrs.get("FootprintName")?.value ?? ""),
      deviceName: String(attrs.get("DeviceName")?.value ?? ""),
      channelType: String(attrs.get("Channel ID")?.value ?? ""),
      uniqueId: String(attrs.get("Unique ID")?.value ?? ""),
      pins: [],
      isPowerSymbol: false,
      powerNetName: "",
    };

    const nameAttr = attrs.get("Name");
    if (nameAttr && isPowerNetName(String(nameAttr.value))) {
      comp.isPowerSymbol = true;
      comp.powerNetName = String(nameAttr.value);
    }

    if (libSymbol) {
      comp.pins = resolveComponentPins(comp, libSymbol);
    }

    components.push(comp);
  }

  const wires: SchWire[] = [];
  for (const el of elements) {
    if (el.type !== "WIRE") continue;
    const arr = el.raw as any[];
    const wireId = String(arr[1]);
    const segs = arr[2] as Array<number[] | number>;
    const segments: [number, number, number, number][] = [];

    if (Array.isArray(segs)) {
      for (const seg of segs) {
        if (Array.isArray(seg) && seg.length >= 4) {
          segments.push([Number(seg[0]), Number(seg[1]), Number(seg[2]), Number(seg[3])]);
        }
      }
    }

    const wireAttrs = attrsByParent.get(wireId);
    const netAttr = wireAttrs?.get("NET");

    wires.push({
      id: wireId,
      segments,
      netName: netAttr ? String(netAttr.value ?? "") : "",
    });
  }

  const nets = buildSchematicNets(components, wires);

  return {
    uuid: schematicUuid,
    title: docTitle,
    elements,
    components,
    wires,
    nets,
  };
}

function resolveComponentPins(
  comp: SchComponent,
  libSymbol: LibrarySymbol
): SchComponentPin[] {
  const result: SchComponentPin[] = [];
  for (const libPin of libSymbol.pins) {
    const abs = transformPin(libPin.x, libPin.y, libPin.length, libPin.angle, comp.x, comp.y, comp.rotation, comp.flip);
    result.push({
      id: libPin.id,
      name: libPin.name,
      number: libPin.number,
      pinType: libPin.pinType,
      localX: libPin.x,
      localY: libPin.y,
      length: libPin.length,
      angle: libPin.angle,
      absX: abs.x,
      absY: abs.y,
    });
  }
  return result;
}

export function transformPin(
  pinX: number,
  pinY: number,
  _pinLen: number,
  _pinAngle: number,
  compX: number,
  compY: number,
  compRot: number,
  compFlip: number
): { x: number; y: number } {
  let sx = pinX;
  const sy = pinY;

  if (compFlip) sx = -sx;

  const rad = (compRot * Math.PI) / 180;
  const cosR = Math.cos(rad);
  const sinR = Math.sin(rad);

  const absX = compX + sx * cosR - sy * sinR;
  const absY = compY + sx * sinR + sy * cosR;

  return { x: Math.round(absX), y: Math.round(absY) };
}

const POWER_NET_RE = /^(GND|AGND|DGND|PGND|SGND|VCC|VDD|VSS|VEE|[+-]?[\d.]+V)/i;

export function isPowerNetName(name: string): boolean {
  return POWER_NET_RE.test(name);
}

class UnionFind {
  private parent = new Map<string, string>();

  find(x: string): string {
    if (!this.parent.has(x)) this.parent.set(x, x);
    let root = x;
    while (this.parent.get(root)! !== root) root = this.parent.get(root)!;
    let cur = x;
    while (cur !== root) {
      const next = this.parent.get(cur)!;
      this.parent.set(cur, root);
      cur = next;
    }
    return root;
  }

  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

export function buildSchematicNets(
  components: SchComponent[],
  wires: SchWire[]
): SchNet[] {
  const uf = new UnionFind();
  const endpointToWireIds = new Map<string, string[]>();

  for (const wire of wires) {
    for (const seg of wire.segments) {
      const p1 = `${seg[0]},${seg[1]}`;
      const p2 = `${seg[2]},${seg[3]}`;
      for (const pt of [p1, p2]) {
        const existing = endpointToWireIds.get(pt);
        if (existing) {
          uf.union(wire.id, existing[0]);
          existing.push(wire.id);
        } else {
          endpointToWireIds.set(pt, [wire.id]);
        }
      }
    }
  }

  const rootToWires = new Map<string, SchWire[]>();
  for (const wire of wires) {
    const root = uf.find(wire.id);
    if (!rootToWires.has(root)) rootToWires.set(root, []);
    rootToWires.get(root)!.push(wire);
  }

  const netMap = new Map<string, SchNet>();
  const rootToNetKey = new Map<string, string>();

  for (const [root, groupWires] of rootToWires) {
    const namedWire = groupWires.find((w) => w.netName);
    const netName = namedWire?.netName ?? "";
    const key = netName || `__anon_${root}`;
    netMap.set(key, { name: netName, pins: [], wires: groupWires });
    rootToNetKey.set(root, key);
  }

  const endpointToNetKey = new Map<string, string>();
  for (const wire of wires) {
    const root = uf.find(wire.id);
    const key = rootToNetKey.get(root)!;
    for (const seg of wire.segments) {
      endpointToNetKey.set(`${seg[0]},${seg[1]}`, key);
      endpointToNetKey.set(`${seg[2]},${seg[3]}`, key);
    }
  }

  for (const comp of components) {
    if (comp.isPowerSymbol) {
      const netName = comp.powerNetName;
      if (!netMap.has(netName)) {
        netMap.set(netName, { name: netName, pins: [], wires: [] });
      }
      netMap.get(netName)!.pins.push({
        componentId: comp.id,
        designator: comp.powerNetName,
        pinName: comp.powerNetName,
        pinNumber: "",
        x: comp.x,
        y: comp.y,
      });
      continue;
    }

    for (const pin of comp.pins) {
      const pinKey = `${pin.absX},${pin.absY}`;
      const netKey = endpointToNetKey.get(pinKey);
      if (netKey && netMap.has(netKey)) {
        netMap.get(netKey)!.pins.push({
          componentId: comp.id,
          designator: comp.designator,
          pinName: pin.name,
          pinNumber: pin.number,
          x: pin.absX,
          y: pin.absY,
        });
      }
    }
  }

  const result: SchNet[] = [];
  for (const [, net] of netMap) {
    if (net.name || net.pins.length > 0) {
      result.push(net);
    }
  }
  return result;
}

export function parseAllSchematics(
  db: Database.Database,
  symbols: Map<string, LibrarySymbol>
): ParsedSchematic[] {
  const results: ParsedSchematic[] = [];

  const rows = db
    .prepare("SELECT uuid, title, docType FROM documents WHERE docType = 1")
    .all() as Array<{ uuid: string; title: string; docType: number }>;

  for (const row of rows) {
    try {
      const parsed = parseSchematic(db, symbols, row.uuid);
      parsed.uuid = row.uuid;
      parsed.title = row.title;
      results.push(parsed);
    } catch (e) {
      console.error(`Failed to parse schematic document ${row.uuid}:`, e);
    }
  }

  return results;
}
