# EasyEDA Pro Analyzer - Agent Instructions

## Build & Lint

```bash
npm run build          # Compile TypeScript (tsc)
```

There is no linter configured. Run `npm run build` after every change to verify correctness.

## Project Overview

An MCP (Model Context Protocol) server that reads EasyEDA Pro `.eprj` project files and exposes tools for analyzing schematics, PCBs, components, and net connections. Written in TypeScript, uses stdio transport.

## Architecture

```
src/
  index.ts        # Entry point - starts MCP server via StdioServerTransport
  server.ts       # MCP tool definitions (9 tools) using @modelcontextprotocol/sdk
  analyzer.ts     # High-level query API (Analyzer interface + openProject factory)
  schematic.ts    # Schematic parsing: components, wires, pin coordinate transforms, net building
  pcb.ts          # PCB parsing: PAD_NET assignments, LINE traces, component placement
  library.ts      # Library parsing: symbol pins, footprint pads, device-to-symbol/footprint mapping
  parser.ts       # Low-level: SQLite open, base64+gzip decode, JSON-line document parsing
  models.ts       # All TypeScript interfaces (SchComponent, PcbNet, LibrarySymbol, etc.)
```

### Data Flow

1. `openProject(path)` opens the SQLite `.eprj` file (readonly)
2. `parseLibrary()` reads `components`, `devices`, `attributes` tables
3. `parseAllSchematics()` decodes all `documents` with `docType=1`, resolves components + pins + nets
4. `parseAllPcbs()` decodes all `documents` with `docType=3`, maps PAD_NET + LINE elements
5. `linkSchematicToPcb()` cross-references via Channel ID / Unique ID
6. The MCP `server.ts` wraps the Analyzer methods as tools

### .eprj File Format

- SQLite database with base64+gzip compressed JSON-line documents
- Key tables: `documents` (schematics/PCBs), `components` (symbols/footprints), `devices`, `attributes`
- Document source format: newline-delimited JSON arrays like `["COMPONENT", "e221", "IC91.1", x, y, rot, flip, {}, 0]`
- Data string encoding: `"base64"` prefix + base64(gzip(utf8-json-lines))

### Schematic Net Tracing

Schematic nets are built by:
1. Collecting all WIRE segments (each has an optional NET ATTR)
2. Collecting power symbol placements (GND, +5V, etc.)
3. Transforming symbol pin positions to absolute coordinates using component rotation/flip
4. Matching pin electrical connection point (dot) coordinates to wire segment endpoints
5. Power symbols contribute their net name at their placement position

**Key detail**: Library pin `(x, y)` coordinates are the **electrical connection point (dot)**, not the pin body. Wires connect at this point. The `transformPin()` function applies rotation and flip transforms but does NOT extend by pin length.

### Schematic ↔ PCB Mapping

Schematic components have `Channel ID` and `Unique ID` ATTRs. PCB components have the same in their props dict. Matching on Channel ID (primary) or Unique ID (fallback) links them, allowing cross-referencing designators.

## MCP Tools

All tools are defined in `server.ts`. They all accept JSON params and return JSON results.

| Tool | Params | Returns |
|------|--------|---------|
| `open_project` | `{ path: string }` | Project summary |
| `list_components` | `{ scope?: "schematic"\|"pcb"\|"all", filter?: string }` | BOM entries |
| `get_component` | `{ designator: string }` | Full component detail with pins |
| `list_nets` | `{ scope?: "schematic"\|"pcb" }` | Net name list |
| `trace_net` | `{ netName: string }` | Full net trace (schematic pins + PCB pads) |
| `get_schematic_summary` | none | Stats by component type, power nets |
| `get_pcb_summary` | none | Layer stack, dimensions, placements |
| `find_connections` | `{ designator: string, pin: string }` | Everything on same net as that pin |
| `get_power_nets` | none | GND/VCC/+5V nets with connections |

## Key Dependencies

- `@modelcontextprotocol/sdk` - MCP server SDK (McpServer + StdioServerTransport)
- `better-sqlite3` - Synchronous SQLite driver
- `zod` - Schema validation for MCP tool params

## Running

```bash
node dist/index.js    # Starts MCP server on stdio
```

Configure in an MCP client (opencode, Claude Desktop, Cursor):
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

For opencode specifically (`opencode.json`):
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

## Important Notes

- The tool is **read-only** — it never modifies `.eprj` files
- Coordinate units: schematic uses 0.01 inch, PCB uses mil (0.001 inch)
- Pin connection point positions are computed by rotating the pin's local `(x, y)` coordinates with component rotation/flip. Library pin `(x, y)` is the **dot** (electrical connection point), NOT the pin body — wires connect at the dot, not at the body.
- `findConnections` tracks nets by object reference, not by name — this correctly isolates anonymous (unnamed) nets from each other
- Power symbols in schematics are identified by their "Name" ATTR matching a power net regex, with the net name coming from the "Name" ATTR
