import Database from "better-sqlite3";
import type {
  LibrarySymbol,
  LibrarySymbolPin,
  LibraryFootprint,
  LibraryFootprintPad,
  LibraryDevice,
  DeviceAttributeMap,
} from "./models.js";
import { getComponentsTable, getDevicesTable, getAttributesTable, decodeDataStr } from "./parser.js";

export function parseLibrary(db: Database.Database): {
  symbols: Map<string, LibrarySymbol>;
  footprints: Map<string, LibraryFootprint>;
  devices: Map<string, LibraryDevice>;
  deviceAttrs: DeviceAttributeMap;
} {
  const rows = getComponentsTable(db);
  const symbols = new Map<string, LibrarySymbol>();
  const footprints = new Map<string, LibraryFootprint>();

  for (const row of rows) {
    if (!row.dataStr || row.dataStr.length < 10) continue;
    try {
      const text = decodeDataStr(row.dataStr);
      const lines = text.trim().split("\n");
      const elements: unknown[][] = [];
      for (const line of lines) {
        try {
          elements.push(JSON.parse(line));
        } catch {
          // skip
        }
      }

      if (row.docType === 2) {
        const pins = parseSymbolPins(elements);
        symbols.set(row.uuid, {
          uuid: row.uuid,
          title: row.title,
          displayTitle: row.display_title,
          description: row.description,
          pins,
        });
      } else if (row.docType === 4) {
        const pads = parseFootprintPads(elements);
        footprints.set(row.uuid, {
          uuid: row.uuid,
          title: row.title,
          displayTitle: row.display_title,
          description: row.description,
          pads,
        });
      }
    } catch (e) {
      console.error(`Failed to parse library component ${row.uuid} (docType=${row.docType}):`, e);
    }
  }

  const deviceRows = getDevicesTable(db);
  const attrRows = getAttributesTable(db);
  const deviceAttrs: DeviceAttributeMap = new Map();
  for (const a of attrRows) {
    if (!deviceAttrs.has(a.device_uuid)) {
      deviceAttrs.set(a.device_uuid, new Map());
    }
    deviceAttrs.get(a.device_uuid)!.set(a.key, a.value);
  }

  const devices = new Map<string, LibraryDevice>();
  for (const d of deviceRows) {
    const attrs = deviceAttrs.get(d.uuid);
    devices.set(d.uuid, {
      uuid: d.uuid,
      title: d.title,
      displayTitle: d.display_title,
      description: d.description,
      symbolUuid: attrs?.get("Symbol"),
      footprintUuid: attrs?.get("Footprint"),
      symbolType: d.symbol_type,
      footprintType: d.footprint_type,
    });
  }

  return { symbols, footprints, devices, deviceAttrs };
}

function parseSymbolPins(elements: unknown[][]): LibrarySymbolPin[] {
  const pins: LibrarySymbolPin[] = [];
  const pinAttrs = new Map<string, Map<string, string>>();

  for (const el of elements) {
    const arr = el as any[];
    if (arr[0] === "PIN") {
      const pinId = String(arr[1]);
      if (!pinAttrs.has(pinId)) pinAttrs.set(pinId, new Map());
      pins.push({
        id: pinId,
        x: Number(arr[4]) || 0,
        y: Number(arr[5]) || 0,
        length: Number(arr[6]) || 10,
        angle: Number(arr[7]) || 0,
        name: "",
        number: "",
        pinType: "",
      });
    } else if (arr[0] === "ATTR" && arr[2]) {
      const parentId = String(arr[2]);
      if (!pinAttrs.has(parentId)) pinAttrs.set(parentId, new Map());
      pinAttrs.get(parentId)!.set(String(arr[3]), String(arr[4]));
    }
  }

  for (const pin of pins) {
    const attrs = pinAttrs.get(pin.id);
    if (attrs) {
      pin.name = attrs.get("NAME") ?? "";
      pin.number = attrs.get("NUMBER") ?? "";
      pin.pinType = attrs.get("Pin Type") ?? "";
    }
  }

  return pins;
}

function parseFootprintPads(elements: unknown[][]): LibraryFootprintPad[] {
  const pads: LibraryFootprintPad[] = [];
  for (const el of elements) {
    const arr = el as any[];
    if (arr[0] === "PAD") {
      pads.push({
        id: String(arr[1]),
        number: String(arr[5]),
        x: Number(arr[8]) || 0,
        y: Number(arr[9]) || 0,
        rotation: Number(arr[17]) || 0,
        shape: arr[11] ?? null,
        layer: Number(arr[4]) || 1,
      });
    }
  }
  return pads;
}
