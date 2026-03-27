import Database from "better-sqlite3";
import type { SchElement, PcbComponent, PcbPadNet, PcbNet } from "./models.js";
import { parseElements, parseDocumentByUuid } from "./parser.js";

export interface ParsedPcb {
  uuid: string;
  title: string;
  elements: SchElement[];
  components: PcbComponent[];
  nets: PcbNet[];
  padNets: PcbPadNet[];
  layerCount: number;
  boardOutline: Array<{ x1: number; y1: number; x2: number; y2: number }>;
}

export function parsePcb(
  db: Database.Database,
  docUuid?: string
): ParsedPcb {
  let elements: SchElement[];
  let title = "";
  let uuid = "";

  if (docUuid) {
    elements = parseDocumentByUuid(db, docUuid);
  } else {
    elements = parseElements(db, 3);
  }

  for (const el of elements) {
    if (el.type === "HEAD") {
      const arr = el.raw;
      if (arr.length > 2 && arr[2]) title = String(arr[2]);
    }
  }

  const padNets: PcbPadNet[] = [];
  for (const el of elements) {
    if (el.type !== "PAD_NET") continue;
    const arr = el.raw as any[];
    padNets.push({
      componentId: String(arr[1]),
      padNumber: String(arr[2]),
      netName: String(arr[3]),
    });
  }

  const components: PcbComponent[] = [];
  const compIds = new Set<string>();
  for (const el of elements) {
    if (el.type !== "COMPONENT") continue;
    const arr = el.raw as any[];
    const compId = String(arr[1]);
    compIds.add(compId);

    const props = typeof arr[7] === "object" && arr[7] !== null ? (arr[7] as Record<string, string>) : {};

    components.push({
      id: compId,
      layer: Number(arr[2]) ?? 0,
      x: Number(arr[4]) ?? 0,
      y: Number(arr[5]) ?? 0,
      rotation: Number(arr[6]) ?? 0,
      props,
      channelId: props["Channel ID"] ?? "",
      uniqueId: props["Unique ID"] ?? "",
      designator: "",
      pads: [],
    });
  }

  for (const comp of components) {
    comp.pads = padNets.filter((pn) => pn.componentId === comp.id);
  }

  const pcbAttrByParent = new Map<string, Map<string, string>>();
  for (const el of elements) {
    if (el.type !== "ATTR") continue;
    const arr = el.raw as any[];
    const parent = String(arr[2]);
    if (!compIds.has(parent)) continue;
    if (!pcbAttrByParent.has(parent)) pcbAttrByParent.set(parent, new Map());
    pcbAttrByParent.get(parent)!.set(String(arr[3]), String(arr[4]));
  }

  const namedNets = new Map<string, PcbNet>();
  for (const el of elements) {
    if (el.type !== "NET") continue;
    const arr = el.raw as any[];
    const name = String(arr[1] ?? "");
    if (name) {
      namedNets.set(name, { name, connections: [], lines: [] });
    }
  }

  const compById = new Map(components.map((c) => [c.id, c]));

  for (const pn of padNets) {
    if (!pn.netName) continue;
    if (!namedNets.has(pn.netName)) {
      namedNets.set(pn.netName, { name: pn.netName, connections: [], lines: [] });
    }
    const net = namedNets.get(pn.netName)!;
    const comp = compById.get(pn.componentId);
    net.connections.push({
      componentId: pn.componentId,
      designator: comp?.designator ?? pn.componentId,
      padNumber: pn.padNumber,
    });
  }

  for (const el of elements) {
    if (el.type !== "LINE") continue;
    const arr = el.raw as any[];
    const netName = String(arr[3] ?? "");
    if (!netName || !namedNets.has(netName)) continue;
    namedNets.get(netName)!.lines.push({
      x1: Number(arr[5]),
      y1: Number(arr[6]),
      x2: Number(arr[7]),
      y2: Number(arr[8]),
      layer: Number(arr[4]),
      netName,
    });
  }

  let layerCount = 2;
  for (const el of elements) {
    if (el.type === "LAYER_PHYS") {
      const arr = el.raw as any[];
      const layerId = Number(arr[1]);
      if (layerId >= 15 && layerId <= 44) layerCount = Math.max(layerCount, layerId - 13);
    }
  }

  const boardOutline: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  for (const el of elements) {
    if (el.type !== "LINE") continue;
    const arr = el.raw as any[];
    if (Number(arr[4]) === 11) {
      boardOutline.push({
        x1: Number(arr[5]),
        y1: Number(arr[6]),
        x2: Number(arr[7]),
        y2: Number(arr[8]),
      });
    }
  }

  return {
    uuid,
    title,
    elements,
    components,
    nets: Array.from(namedNets.values()),
    padNets,
    layerCount,
    boardOutline,
  };
}

export function parseAllPcbs(db: Database.Database): ParsedPcb[] {
  const results: ParsedPcb[] = [];

  const rows = db
    .prepare("SELECT uuid, title, docType FROM documents WHERE docType = 3")
    .all() as Array<{ uuid: string; title: string; docType: number }>;

  for (const row of rows) {
    try {
      const parsed = parsePcb(db, row.uuid);
      parsed.uuid = row.uuid;
      parsed.title = row.title;
      results.push(parsed);
    } catch (e) {
      console.error(`Failed to parse PCB document ${row.uuid}:`, e);
    }
  }

  return results;
}
