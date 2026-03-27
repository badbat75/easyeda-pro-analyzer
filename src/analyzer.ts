import Database from "better-sqlite3";
import { existsSync } from "fs";
import { extname } from "path";
import type {
  SchComponent,
  SchNet,
  LibrarySymbol,
  LibraryDevice,
} from "./models.js";
import { parseLibrary } from "./library.js";
import { parseAllSchematics, type ParsedSchematic } from "./schematic.js";
import { parseAllPcbs, type ParsedPcb } from "./pcb.js";

export interface ProjectInfo {
  name: string;
  uuid: string;
  schematicCount: number;
  pcbCount: number;
  totalComponents: number;
  totalNets: number;
}

export interface SchematicComponentEntry {
  schematic: string;
  designator: string;
  reference: string;
  deviceName: string;
  footprintName: string;
  deviceUuid: string;
  symbolUuid: string;
  x: number;
  y: number;
  rotation: number;
  pinCount: number;
  isPowerSymbol: boolean;
}

export interface PcbComponentEntry {
  pcb: string;
  designator: string;
  channelId: string;
  uniqueId: string;
  x: number;
  y: number;
  rotation: number;
  padCount: number;
  nets: string[];
}

export type ComponentListEntry = SchematicComponentEntry | PcbComponentEntry;

export interface ComponentDetail {
  schematic: string;
  designator: string;
  reference: string;
  deviceName: string;
  footprintName: string;
  deviceTitle?: string;
  deviceDescription?: string;
  symbolTitle?: string;
  symbolPins?: Array<{ name: string; number: string; type: string }>;
  placedPins: Array<{
    name: string;
    number: string;
    type: string;
    absolutePosition: { x: number; y: number };
  }>;
  position: { x: number; y: number; rotation: number };
  isPowerSymbol: boolean;
  powerNetName: string;
  pcbPlacements: Array<{
    pcb: string;
    x: number;
    y: number;
    rotation: number;
    pads: Array<{ padNumber: string; net: string }>;
  }>;
}

export interface NetTrace {
  netName: string;
  schematicConnections: Array<{
    schematic: string;
    pins: Array<{
      designator: string;
      pinName: string;
      pinNumber: string;
      position: { x: number; y: number };
    }>;
    wireCount: number;
    wires: Array<{ segments: [number, number, number, number][] }>;
  }>;
  pcbConnections: Array<{
    pcb: string;
    connections: Array<{
      componentId: string;
      designator: string;
      padNumber: string;
    }>;
    lineCount: number;
  }>;
}

export interface SchematicSummary {
  schematicCount: number;
  totalComponents: number;
  componentTypes: Record<string, number>;
  namedNets: number;
  powerNets: string[];
  schematics: Array<{
    title: string;
    componentCount: number;
    wireCount: number;
    netCount: number;
  }>;
}

export interface BoardBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  widthMil: number;
  heightMil: number;
}

export interface PcbSummaryEntry {
  title: string;
  componentCount: number;
  netCount: number;
  layerCount: number;
  boardOutline: { lines: number; approximateBounds: BoardBounds } | null;
  padCount: number;
  components: Array<{
    designator: string;
    position: { x: number; y: number; rotation: number };
    padCount: number;
  }>;
}

export interface PinConnectionResult {
  designator: string;
  pin: { name: string; number: string; type: string };
  absolutePosition: { x: number; y: number };
  connectedNets: string[];
  connectedTo: Array<{
    designator: string;
    pinName: string;
    pinNumber: string;
    net: string;
  }>;
}

export interface PinConnectionError {
  error: string;
  availablePins?: Array<{ name: string; number: string }>;
}

export type FindConnectionsResult = PinConnectionResult | PinConnectionError;

export interface PowerNetEntry {
  name: string;
  pins: Array<{
    designator: string;
    pinName: string;
    pinNumber: string;
    schematic: string;
  }>;
  pcbPads: Array<{
    designator: string;
    padNumber: string;
    pcb: string;
  }>;
}

export interface Analyzer {
  close(): void;
  getProjectInfo(): ProjectInfo;
  listComponents(scope?: "schematic" | "pcb" | "all", filter?: string): ComponentListEntry[];
  getComponent(designator: string): ComponentDetail | null;
  listNets(scope?: "schematic" | "pcb"): string[];
  traceNet(netName: string): NetTrace;
  getSchematicSummary(): SchematicSummary;
  getPcbSummary(): PcbSummaryEntry[];
  findConnections(designator: string, pinIdentifier: string): FindConnectionsResult;
  getPowerNets(): PowerNetEntry[];
}

export function openProject(path: string): Analyzer {
  if (!existsSync(path)) {
    throw new Error(`File not found: ${path}`);
  }
  if (extname(path).toLowerCase() !== ".eprj") {
    throw new Error(`Expected an .eprj file, got: ${extname(path)}`);
  }
  const db = new Database(path, { readonly: true });

  const { symbols, footprints, devices, deviceAttrs } = parseLibrary(db);
  const schematics = parseAllSchematics(db, symbols);
  const pcbs = parseAllPcbs(db);

  linkSchematicToPcb(schematics, pcbs);

  return {
    close: () => db.close(),

    getProjectInfo(): ProjectInfo {
      const proj = db
        .prepare("SELECT uuid, name FROM projects LIMIT 1")
        .get() as { uuid: string; name: string } | undefined;
      const totalComps = schematics.reduce(
        (sum, s) => sum + s.components.filter((c) => c.designator).length,
        0
      );
      const totalNets = new Set<string>();
      for (const s of schematics) {
        for (const n of s.nets) {
          if (n.name && !n.name.startsWith("__anon_")) totalNets.add(n.name);
        }
      }
      for (const p of pcbs) {
        for (const n of p.nets) {
          if (n.name && !n.name.startsWith("__anon_")) totalNets.add(n.name);
        }
      }

      return {
        name: proj?.name ?? path,
        uuid: proj?.uuid ?? "",
        schematicCount: schematics.length,
        pcbCount: pcbs.length,
        totalComponents: totalComps,
        totalNets: totalNets.size,
      };
    },

    listComponents(
      scope: "schematic" | "pcb" | "all" = "all",
      filter?: string
    ): ComponentListEntry[] {
      const results: ComponentListEntry[] = [];
      const filterLower = filter?.toLowerCase();

      if (scope === "schematic" || scope === "all") {
        for (const sch of schematics) {
          for (const comp of sch.components) {
            if (!comp.designator && !comp.isPowerSymbol) continue;
            if (comp.reference === "" && !comp.isPowerSymbol) continue;
            const entry: SchematicComponentEntry = {
              schematic: sch.title || sch.uuid,
              designator: comp.designator || comp.powerNetName,
              reference: comp.reference,
              deviceName: comp.deviceName,
              footprintName: comp.footprintName,
              deviceUuid: comp.deviceUuid,
              symbolUuid: comp.symbolUuid,
              x: comp.x,
              y: comp.y,
              rotation: comp.rotation,
              pinCount: comp.pins.length,
              isPowerSymbol: comp.isPowerSymbol,
            };
            if (
              filterLower &&
              !entry.designator.toLowerCase().includes(filterLower) &&
              !entry.deviceName.toLowerCase().includes(filterLower) &&
              !entry.footprintName.toLowerCase().includes(filterLower)
            ) {
              continue;
            }
            results.push(entry);
          }
        }
      }

      if (scope === "pcb" || scope === "all") {
        for (const pcb of pcbs) {
          for (const comp of pcb.components) {
            const entry: PcbComponentEntry = {
              pcb: pcb.title || pcb.uuid,
              designator: comp.designator || comp.channelId || comp.id,
              channelId: comp.channelId,
              uniqueId: comp.uniqueId,
              x: comp.x,
              y: comp.y,
              rotation: comp.rotation,
              padCount: comp.pads.length,
              nets: [...new Set(comp.pads.map((p) => p.netName).filter(Boolean))],
            };
            if (
              filterLower &&
              !entry.designator.toLowerCase().includes(filterLower) &&
              !entry.channelId.toLowerCase().includes(filterLower)
            ) {
              continue;
            }
            results.push(entry);
          }
        }
      }

      return results;
    },

    getComponent(designator: string): ComponentDetail | null {
      const desigLower = designator.toLowerCase();

      for (const sch of schematics) {
        for (const comp of sch.components) {
          if (
            comp.designator.toLowerCase() === desigLower ||
            comp.powerNetName.toLowerCase() === desigLower
          ) {
            const device = comp.deviceUuid
              ? devices.get(comp.deviceUuid)
              : undefined;
            const symbol = comp.symbolUuid
              ? symbols.get(comp.symbolUuid)
              : undefined;

            const pcbComps: ComponentDetail["pcbPlacements"] = [];
            for (const pcb of pcbs) {
              for (const pc of pcb.components) {
                if (
                  pc.designator.toLowerCase() === desigLower ||
                  (pc.channelId && pc.channelId.toLowerCase() === desigLower)
                ) {
                  pcbComps.push({
                    pcb: pcb.title,
                    x: pc.x,
                    y: pc.y,
                    rotation: pc.rotation,
                    pads: pc.pads.map((p) => ({
                      padNumber: p.padNumber,
                      net: p.netName,
                    })),
                  });
                }
              }
            }

            return {
              schematic: sch.title,
              designator: comp.designator || comp.powerNetName,
              reference: comp.reference,
              deviceName: comp.deviceName,
              footprintName: comp.footprintName,
              deviceTitle: device?.title,
              deviceDescription: device?.description,
              symbolTitle: symbol?.title,
              symbolPins: symbol?.pins.map((p) => ({
                name: p.name,
                number: p.number,
                type: p.pinType,
              })),
              placedPins: comp.pins.map((p) => ({
                name: p.name,
                number: p.number,
                type: p.pinType,
                absolutePosition: { x: p.absX, y: p.absY },
              })),
              position: { x: comp.x, y: comp.y, rotation: comp.rotation },
              isPowerSymbol: comp.isPowerSymbol,
              powerNetName: comp.powerNetName,
              pcbPlacements: pcbComps,
            };
          }
        }
      }

      return null;
    },

    listNets(scope: "schematic" | "pcb" = "schematic"): string[] {
      const netNames = new Set<string>();

      if (scope === "schematic") {
        for (const sch of schematics) {
          for (const net of sch.nets) {
            if (net.name && !net.name.startsWith("__anon_")) netNames.add(net.name);
          }
        }
      } else {
        for (const pcb of pcbs) {
          for (const net of pcb.nets) {
            if (net.name && !net.name.startsWith("__anon_")) netNames.add(net.name);
          }
        }
      }

      return Array.from(netNames).sort();
    },

    traceNet(netName: string): NetTrace {
      const result: NetTrace = {
        netName,
        schematicConnections: [],
        pcbConnections: [],
      };

      for (const sch of schematics) {
        for (const net of sch.nets) {
          if (net.name !== netName || net.name.startsWith("__anon_")) continue;
          result.schematicConnections.push({
            schematic: sch.title,
            pins: net.pins.map((p) => ({
              designator: p.designator,
              pinName: p.pinName,
              pinNumber: p.pinNumber,
              position: { x: p.x, y: p.y },
            })),
            wireCount: net.wires.reduce(
              (sum, w) => sum + w.segments.length,
              0
            ),
            wires: net.wires.map((w) => ({
              segments: w.segments,
            })),
          });
        }
      }

      for (const pcb of pcbs) {
        const net = pcb.nets.find((n) => n.name === netName);
        if (!net) continue;
        result.pcbConnections.push({
          pcb: pcb.title,
          connections: net.connections.map((c) => ({
            componentId: c.componentId,
            designator: c.designator,
            padNumber: c.padNumber,
          })),
          lineCount: net.lines.length,
        });
      }

      return result;
    },

    getSchematicSummary(): SchematicSummary {
      const allComps: SchComponent[] = [];
      const allNets = new Set<string>();
      const powerNets = new Set<string>();

      for (const sch of schematics) {
        allComps.push(...sch.components);
        for (const net of sch.nets) {
          if (net.name && !net.name.startsWith("__anon_")) allNets.add(net.name);
        }
        for (const comp of sch.components) {
          if (comp.isPowerSymbol) powerNets.add(comp.powerNetName);
        }
      }

      const withDesignator = allComps.filter((c) => c.designator);
      const typeCounts: Record<string, number> = {};
      for (const comp of withDesignator) {
        const prefix = comp.designator.replace(/[0-9]/g, "");
        typeCounts[prefix] = (typeCounts[prefix] ?? 0) + 1;
      }

      return {
        schematicCount: schematics.length,
        totalComponents: withDesignator.length,
        componentTypes: typeCounts,
        namedNets: allNets.size,
        powerNets: Array.from(powerNets),
        schematics: schematics.map((s) => ({
          title: s.title || s.uuid,
          componentCount: s.components.filter((c) => c.designator).length,
          wireCount: s.wires.length,
          netCount: s.nets.filter((n) => n.name && !n.name.startsWith("__anon_")).length,
        })),
      };
    },

    getPcbSummary(): PcbSummaryEntry[] {
      return pcbs.map((pcb) => ({
        title: pcb.title || pcb.uuid,
        componentCount: pcb.components.length,
        netCount: pcb.nets.length,
        layerCount: pcb.layerCount,
        boardOutline: pcb.boardOutline.length > 0
          ? {
              lines: pcb.boardOutline.length,
              approximateBounds: computeBounds(pcb.boardOutline),
            }
          : null,
        padCount: pcb.padNets.length,
        components: pcb.components.map((c) => ({
          designator: c.designator || c.channelId,
          position: { x: c.x, y: c.y, rotation: c.rotation },
          padCount: c.pads.length,
        })),
      }));
    },

    findConnections(designator: string, pinIdentifier: string): FindConnectionsResult {
      const desigLower = designator.toLowerCase();
      const pinLower = pinIdentifier.toLowerCase();

      for (const sch of schematics) {
        for (const comp of sch.components) {
          if (comp.designator.toLowerCase() !== desigLower) continue;

          const pin = comp.pins.find(
            (p) =>
              p.name.toLowerCase() === pinLower ||
              p.number === pinIdentifier
          );
          if (!pin) {
            return {
              error: `Pin "${pinIdentifier}" not found on ${designator}`,
              availablePins: comp.pins.map((p) => ({
                name: p.name,
                number: p.number,
              })),
            };
          }

          const matchedNets: SchNet[] = [];
          for (const net of sch.nets) {
            const found = net.pins.find(
              (np) =>
                np.componentId === comp.id &&
                (np.pinName.toLowerCase() === pinLower ||
                  np.pinNumber === pinIdentifier)
            );
            if (found) matchedNets.push(net);
          }

          const connectedNets = matchedNets.map((n) => n.name);
          const result: PinConnectionResult = {
            designator,
            pin: { name: pin.name, number: pin.number, type: pin.pinType },
            absolutePosition: { x: pin.absX, y: pin.absY },
            connectedNets,
            connectedTo: [],
          };

          for (const net of matchedNets) {
            for (const np of net.pins) {
              if (np.componentId === comp.id) continue;
              result.connectedTo.push({
                designator: np.designator,
                pinName: np.pinName,
                pinNumber: np.pinNumber,
                net: net.name,
              });
            }
          }

          return result;
        }
      }

      return { error: `Component "${designator}" not found in any schematic` };
    },

    getPowerNets(): PowerNetEntry[] {
      const powerNets = new Map<string, PowerNetEntry>();

      for (const sch of schematics) {
        for (const net of sch.nets) {
          const name = net.name;
          if (
            !name ||
            (!name.match(/^(GND|VCC|\+[\d.]+V|VDD|VSS|VEE|3V3|5V)/i) &&
              !net.pins.some(
                (p) =>
                  p.designator === name &&
                  (name === "GND" || name.startsWith("+"))
              ))
          )
            continue;

          if (!powerNets.has(name)) {
            powerNets.set(name, {
              name,
              pins: [],
              pcbPads: [],
            });
          }
          const entry = powerNets.get(name)!;
          for (const p of net.pins) {
            entry.pins.push({
              designator: p.designator,
              pinName: p.pinName,
              pinNumber: p.pinNumber,
              schematic: sch.title,
            });
          }
        }
      }

      for (const pcb of pcbs) {
        for (const net of pcb.nets) {
          if (!powerNets.has(net.name)) continue;
          const entry = powerNets.get(net.name)!;
          for (const c of net.connections) {
            entry.pcbPads.push({
              designator: c.designator,
              padNumber: c.padNumber,
              pcb: pcb.title,
            });
          }
        }
      }

      return Array.from(powerNets.values());
    },
  };
}

function linkSchematicToPcb(
  schematics: ParsedSchematic[],
  pcbs: ParsedPcb[]
): void {
  const schByChannelId = new Map<string, SchComponent>();
  const schByUniqueId = new Map<string, SchComponent>();

  for (const sch of schematics) {
    for (const comp of sch.components) {
      if (comp.channelType) schByChannelId.set(comp.channelType, comp);
      if (comp.uniqueId) schByUniqueId.set(comp.uniqueId, comp);
    }
  }

  for (const pcb of pcbs) {
    for (const comp of pcb.components) {
      let schComp: SchComponent | undefined;
      if (comp.channelId) {
        schComp = schByChannelId.get(comp.channelId);
      }
      if (!schComp && comp.uniqueId) {
        schComp = schByUniqueId.get(comp.uniqueId);
      }
      if (schComp) {
        comp.designator = schComp.designator;
      }
    }
  }
}

function computeBounds(
  outline: Array<{ x1: number; y1: number; x2: number; y2: number }>
): BoardBounds {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const l of outline) {
    minX = Math.min(minX, l.x1, l.x2);
    minY = Math.min(minY, l.y1, l.y2);
    maxX = Math.max(maxX, l.x1, l.x2);
    maxY = Math.max(maxY, l.y1, l.y2);
  }
  return {
    minX: Math.round(minX),
    minY: Math.round(minY),
    maxX: Math.round(maxX),
    maxY: Math.round(maxY),
    widthMil: Math.round(maxX - minX),
    heightMil: Math.round(maxY - minY),
  };
}
