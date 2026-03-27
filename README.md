# easyeda-pro-analyzer

An MCP server for inspecting EasyEDA Pro `.eprj` project files. List components, trace nets, analyze connections, and generate BOM data — all through natural language queries from any MCP-compatible AI assistant.

## What It Does

Opens an EasyEDA Pro project file (`.eprj`) and exposes analysis tools via the Model Context Protocol. Your AI assistant can then answer questions like:

- "List all components in this project"
- "Trace the GND net — what's connected to it?"
- "What pins does IC91 have and what are they connected to?"
- "Show me all power nets"
- "Find everything connected to pin 3 of U1"

## How It Works

EasyEDA Pro `.eprj` files are SQLite databases containing base64+gzip compressed JSON-line documents for schematics and PCBs. This tool:

1. Opens the SQLite database (read-only)
2. Decodes and parses all schematic and PCB documents
3. Resolves component pin positions via coordinate transforms (rotation/flip of the pin's electrical connection point)
4. Traces nets by matching wire endpoints to pin positions (by object reference, correctly isolating unnamed nets)
5. Maps schematic components to PCB placements via Channel ID / Unique ID

## Installation

```bash
git clone <repo-url> easyeda-pro-analyzer
cd easyeda-pro-analyzer
npm install
npm run build
```

Requires Node.js >= 18.

## Usage

### As an MCP Server

Start the server:

```bash
node dist/index.js
```

The server communicates over stdio using the MCP protocol.

### Configure with opencode

Add to your project's `opencode.json`:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "easyeda-pro-analyzer": {
      "type": "local",
      "command": ["node", "/absolute/path/to/easyeda-pro-analyzer/dist/index.js"],
      "enabled": true
    }
  }
}
```

### Configure with Claude Desktop

Add to your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "easyeda-pro-analyzer": {
      "command": "node",
      "args": ["/absolute/path/to/easyeda-pro-analyzer/dist/index.js"]
    }
  }
}
```

### Configure with Cursor

Add to your `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "easyeda-pro-analyzer": {
      "command": "node",
      "args": ["/absolute/path/to/easyeda-pro-analyzer/dist/index.js"]
    }
  }
}
```

## Available Tools

### `open_project`

Load an `.eprj` file for analysis. Must be called first.

```
Arguments: { path: string }  // Absolute path to .eprj file
Returns: Project name, schematic/PCB count, component count, net count
```

### `list_components`

List all components across schematics and/or PCBs.

```
Arguments: {
  scope?: "schematic" | "pcb" | "all",  // default: "all"
  filter?: string                        // filter by designator/device/footprint
}
Returns: BOM entries with designator, device name, footprint, position
```

### `get_component`

Get detailed info about a specific component: all pins with absolute positions, linked symbol/footprint.

```
Arguments: { designator: string }  // e.g. "IC91", "C901", "BN40"
Returns: Full component detail including pins, PCB placements, symbol/footprint info
```

### `list_nets`

List all named nets from schematic or PCB.

```
Arguments: { scope?: "schematic" | "pcb" }  // default: "schematic"
Returns: Sorted array of net names
```

### `trace_net`

Trace a specific net: all connected component pins, wire paths, PCB pad locations.

```
Arguments: { netName: string }  // e.g. "GND", "+5V", "USB_DM"
Returns: Schematic connections (pins + wires) and PCB connections (pads + traces)
```

### `find_connections`

Find everything connected to a specific component pin.

```
Arguments: {
  designator: string,  // e.g. "IC91"
  pin: string          // pin name or number, e.g. "VCC", "1", "TXD"
}
Returns: Net name, connected pins on other components, PCB pad assignments
```

### `get_schematic_summary`

Get an overview of all schematics: component count by type, net count, power nets.

```
Arguments: none
Returns: Summary with per-schematic breakdowns
```

### `get_pcb_summary`

Get an overview of all PCBs: layer stack, board dimensions, component placements.

```
Arguments: none
Returns: Per-PCB summary with bounds, component positions, net counts
```

### `get_power_nets`

List all power nets (GND, VCC, +5V, +3V3, etc.) with their connections.

```
Arguments: none
Returns: Power net names with connected schematic pins and PCB pads
```

## Example Queries

Once the MCP server is running and a project is loaded:

```
User: "Open my SR5400 project at C:/projects/SR5400_RS232C.eprj"
Tool: open_project → Loaded "SR5400_RS232C" — 2 schematics, 2 PCBs, 20 components, 17 nets

User: "What components are on this board?"
Tool: list_components → IC91 (ST202EBDR), C901-C905 (capacitors), BN40 (connector), JK91 (DB9)...

User: "Trace the GND net"
Tool: trace_net → GND connects to: IC91 pins 7,8,15, C903 pin 2, C905 pin 1, BN40 pin 3, + PCB pads on components e0, e1, e5, e6, e7

User: "What's connected to pin TXD of IC91?"
Tool: find_connections → Pin TXD (pin 1) is on net $1N1079, connected to BN40 pin 2

User: "Show me all power nets"
Tool: get_power_nets → GND (8 schematic pins, 12 PCB pads), +5V (3 schematic pins, 5 PCB pads)
```

## Development

```bash
npm run build    # Compile TypeScript to dist/
npm run start    # Build and run the server
npm run dev      # Watch mode (tsc --watch)
```

## Technical Details

- **File format**: `.eprj` files are SQLite databases with base64+gzip JSON-line documents
- **Schematic units**: 0.01 inch (coordinate space)
- **PCB units**: mil (0.001 inch)
- **Net tracing**: Pin electrical connection point (dot) coordinates matched to wire segment endpoints; power symbols matched by position
- **Schematic↔PCB mapping**: Channel ID and Unique ID cross-referencing
- **Read-only**: The tool never modifies project files

## License

MIT
