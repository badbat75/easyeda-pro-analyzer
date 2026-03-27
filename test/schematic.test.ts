import { describe, it, expect } from "vitest";
import { transformPin, isPowerNetName, buildSchematicNets } from "../src/schematic.js";
import type { SchComponent, SchWire } from "../src/models.js";

function makeComp(overrides: Partial<SchComponent> & { id: string }): SchComponent {
  return {
    reference: "",
    x: 0,
    y: 0,
    rotation: 0,
    flip: 0,
    props: {},
    designator: "U1",
    symbolUuid: "",
    deviceUuid: "",
    footprintName: "",
    deviceName: "",
    channelType: "",
    uniqueId: "",
    pins: [],
    isPowerSymbol: false,
    powerNetName: "",
    ...overrides,
  };
}

describe("transformPin", () => {
  it("no rotation, no flip", () => {
    const result = transformPin(10, 20, 5, 0, 100, 200, 0, 0);
    expect(result).toEqual({ x: 110, y: 220 });
  });

  it("90 degree rotation", () => {
    const result = transformPin(10, 0, 5, 0, 100, 200, 90, 0);
    expect(result).toEqual({ x: 100, y: 210 });
  });

  it("flipped horizontally", () => {
    const result = transformPin(10, 20, 5, 0, 100, 200, 0, 1);
    expect(result).toEqual({ x: 90, y: 220 });
  });

  it("180 degree rotation", () => {
    const result = transformPin(10, 0, 5, 0, 100, 200, 180, 0);
    expect(result).toEqual({ x: 90, y: 200 });
  });

  it("pin with non-zero angle", () => {
    const result = transformPin(0, 0, 10, 90, 100, 200, 0, 0);
    expect(result).toEqual({ x: 100, y: 200 });
  });

  it("270 degree rotation with flip", () => {
    const result = transformPin(10, 0, 5, 0, 0, 0, 270, 1);
    expect(result).toEqual({ x: 0, y: 10 });
  });
});

describe("isPowerNetName", () => {
  it("detects common power names", () => {
    expect(isPowerNetName("GND")).toBe(true);
    expect(isPowerNetName("VCC")).toBe(true);
    expect(isPowerNetName("VDD")).toBe(true);
    expect(isPowerNetName("VSS")).toBe(true);
    expect(isPowerNetName("VEE")).toBe(true);
  });

  it("detects voltage rails", () => {
    expect(isPowerNetName("+5V")).toBe(true);
    expect(isPowerNetName("+3V3")).toBe(true);
    expect(isPowerNetName("+12V")).toBe(true);
    expect(isPowerNetName("-5V")).toBe(true);
    expect(isPowerNetName("3V3")).toBe(true);
    expect(isPowerNetName("5V")).toBe(true);
    expect(isPowerNetName("1V8")).toBe(true);
  });

  it("detects prefixed GND variants", () => {
    expect(isPowerNetName("AGND")).toBe(true);
    expect(isPowerNetName("DGND")).toBe(true);
    expect(isPowerNetName("PGND")).toBe(true);
    expect(isPowerNetName("SGND")).toBe(true);
  });

  it("is case-insensitive", () => {
    expect(isPowerNetName("gnd")).toBe(true);
    expect(isPowerNetName("Vcc")).toBe(true);
    expect(isPowerNetName("+5v")).toBe(true);
  });

  it("rejects signal nets", () => {
    expect(isPowerNetName("SDA")).toBe(false);
    expect(isPowerNetName("CLK")).toBe(false);
    expect(isPowerNetName("USB_DM")).toBe(false);
    expect(isPowerNetName("RX")).toBe(false);
    expect(isPowerNetName("TX")).toBe(false);
    expect(isPowerNetName("LED1")).toBe(false);
    expect(isPowerNetName("RESET")).toBe(false);
  });
});

describe("buildSchematicNets", () => {
  it("merges wires sharing an endpoint into one net", () => {
    const wires: SchWire[] = [
      { id: "w1", segments: [[0, 0, 100, 100]], netName: "GND" },
      { id: "w2", segments: [[100, 100, 200, 200]], netName: "" },
    ];
    const comp = makeComp({
      id: "c1",
      designator: "R1",
      pins: [
        {
          id: "p1",
          name: "1",
          number: "1",
          pinType: "",
          localX: 0,
          localY: 0,
          length: 0,
          angle: 0,
          absX: 200,
          absY: 200,
        },
      ],
    });
    const nets = buildSchematicNets([comp], wires);

    const gndNet = nets.find((n) => n.name === "GND");
    expect(gndNet).toBeDefined();
    expect(gndNet!.wires).toHaveLength(2);
    expect(gndNet!.pins).toHaveLength(1);
    expect(gndNet!.pins[0].designator).toBe("R1");
  });

  it("creates net from power symbol", () => {
    const comp = makeComp({
      id: "ps1",
      designator: "",
      isPowerSymbol: true,
      powerNetName: "VCC",
      x: 100,
      y: 100,
    });
    const nets = buildSchematicNets([comp], []);

    const vccNet = nets.find((n) => n.name === "VCC");
    expect(vccNet).toBeDefined();
    expect(vccNet!.pins).toHaveLength(1);
    expect(vccNet!.pins[0].pinName).toBe("VCC");
  });

  it("keeps disconnected wires as separate nets", () => {
    const wires: SchWire[] = [
      { id: "w1", segments: [[0, 0, 100, 100]], netName: "NET_A" },
      { id: "w2", segments: [[200, 200, 300, 300]], netName: "NET_B" },
    ];
    const nets = buildSchematicNets([], wires);
    expect(nets).toHaveLength(2);
    expect(nets.map((n) => n.name).sort()).toEqual(["NET_A", "NET_B"]);
  });

  it("does not assign unconnected pins to any net", () => {
    const wires: SchWire[] = [
      { id: "w1", segments: [[0, 0, 100, 100]], netName: "GND" },
    ];
    const comp = makeComp({
      id: "c1",
      designator: "U1",
      pins: [
        {
          id: "p1",
          name: "1",
          number: "1",
          pinType: "",
          localX: 0,
          localY: 0,
          length: 0,
          angle: 0,
          absX: 999,
          absY: 999,
        },
      ],
    });
    const nets = buildSchematicNets([comp], wires);

    const gndNet = nets.find((n) => n.name === "GND");
    expect(gndNet).toBeDefined();
    expect(gndNet!.pins).toHaveLength(0);
  });

  it("merges three wires connected in a chain", () => {
    const wires: SchWire[] = [
      { id: "w1", segments: [[0, 0, 100, 0]], netName: "" },
      { id: "w2", segments: [[100, 0, 200, 0]], netName: "" },
      { id: "w3", segments: [[200, 0, 300, 0]], netName: "DATA" },
    ];
    const nets = buildSchematicNets([], wires);

    const dataNet = nets.find((n) => n.name === "DATA");
    expect(dataNet).toBeDefined();
    expect(dataNet!.wires).toHaveLength(3);
  });

  it("unnamed wires without connected pins are excluded from results", () => {
    const wires: SchWire[] = [
      { id: "w1", segments: [[0, 0, 100, 100]], netName: "" },
    ];
    const nets = buildSchematicNets([], wires);
    expect(nets).toHaveLength(0);
  });

  it("unnamed wires with connected pins are included with empty name", () => {
    const wires: SchWire[] = [
      { id: "w1", segments: [[100, 100, 200, 200]], netName: "" },
    ];
    const comp = makeComp({
      id: "c1",
      designator: "R1",
      pins: [
        {
          id: "p1",
          name: "1",
          number: "1",
          pinType: "",
          localX: 0,
          localY: 0,
          length: 0,
          angle: 0,
          absX: 100,
          absY: 100,
        },
      ],
    });
    const nets = buildSchematicNets([comp], wires);
    expect(nets).toHaveLength(1);
    expect(nets[0].name).toBe("");
    expect(nets[0].pins).toHaveLength(1);
  });
});
