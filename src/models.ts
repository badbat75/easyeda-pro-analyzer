export interface SchElement {
  type: string;
  id: string;
  raw: unknown[];
}

export interface SchComponentPin {
  id: string;
  name: string;
  number: string;
  pinType: string;
  localX: number;
  localY: number;
  length: number;
  angle: number;
  absX: number;
  absY: number;
}

export interface SchComponent {
  id: string;
  reference: string;
  x: number;
  y: number;
  rotation: number;
  flip: number;
  props: Record<string, string>;
  designator: string;
  symbolUuid: string;
  deviceUuid: string;
  footprintName: string;
  deviceName: string;
  channelType: string;
  uniqueId: string;
  pins: SchComponentPin[];
  isPowerSymbol: boolean;
  powerNetName: string;
}

export interface SchWire {
  id: string;
  segments: [number, number, number, number][];
  netName: string;
}

export interface SchNet {
  name: string;
  pins: Array<{
    componentId: string;
    designator: string;
    pinName: string;
    pinNumber: string;
    x: number;
    y: number;
  }>;
  wires: SchWire[];
}

export interface PcbComponent {
  id: string;
  layer: number;
  x: number;
  y: number;
  rotation: number;
  props: Record<string, string>;
  channelId: string;
  uniqueId: string;
  designator: string;
  pads: PcbPadNet[];
}

export interface PcbPadNet {
  componentId: string;
  padNumber: string;
  netName: string;
}

export interface PcbNet {
  name: string;
  connections: Array<{
    componentId: string;
    designator: string;
    padNumber: string;
  }>;
  lines: Array<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    layer: number;
    netName: string;
  }>;
}

export interface LibrarySymbolPin {
  id: string;
  name: string;
  number: string;
  pinType: string;
  x: number;
  y: number;
  length: number;
  angle: number;
}

export interface LibrarySymbol {
  uuid: string;
  title: string;
  displayTitle: string;
  description: string;
  pins: LibrarySymbolPin[];
}

export interface LibraryFootprintPad {
  id: string;
  number: string;
  x: number;
  y: number;
  rotation: number;
  shape: unknown;
  layer: number;
}

export interface LibraryFootprint {
  uuid: string;
  title: string;
  displayTitle: string;
  description: string;
  pads: LibraryFootprintPad[];
}

export interface LibraryDevice {
  uuid: string;
  title: string;
  displayTitle: string;
  description: string;
  symbolUuid?: string;
  footprintUuid?: string;
  symbolType?: number;
  footprintType?: number;
}

export type DeviceAttributeMap = Map<string, Map<string, string>>;
