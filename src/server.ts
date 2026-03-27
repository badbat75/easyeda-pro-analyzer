import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { openProject, type Analyzer } from "./analyzer.js";

let currentAnalyzer: Analyzer | null = null;

const server = new McpServer({
  name: "easyeda-pro-analyzer",
  version: "1.0.0",
});

function requireProject(): Analyzer {
  if (!currentAnalyzer) {
    throw new Error(
      "No project loaded. Use the open_project tool first to load an .eprj file."
    );
  }
  return currentAnalyzer;
}

type ToolResult = {
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
};

function ok(data: unknown): ToolResult {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  };
}

function handleError(e: unknown): ToolResult {
  const message = e instanceof Error ? e.message : String(e);
  console.error("Tool error:", message);
  return {
    content: [{ type: "text" as const, text: `Error: ${message}` }],
    isError: true,
  };
}

function withProject<T extends Record<string, unknown>>(
  fn: (params: T) => ToolResult
) {
  return (params: T): ToolResult => {
    try {
      requireProject();
      return fn(params);
    } catch (e: unknown) {
      return handleError(e);
    }
  };
}

server.tool(
  "open_project",
  "Open an EasyEDA Pro .eprj project file and load it for analysis. Returns a project summary.",
  { path: z.string().describe("Absolute path to the .eprj file") },
  async ({ path }) => {
    try {
      if (currentAnalyzer) {
        currentAnalyzer.close();
        currentAnalyzer = null;
      }
      currentAnalyzer = openProject(path);
      const info = currentAnalyzer.getProjectInfo();
      return ok({
        status: "ok",
        project: info,
        message: `Loaded "${info.name}" — ${info.schematicCount} schematic(s), ${info.pcbCount} PCB(s), ${info.totalComponents} components, ${info.totalNets} nets`,
      });
    } catch (e: unknown) {
      return handleError(e);
    }
  }
);

server.tool(
  "list_components",
  "List all components across schematics and PCBs. Returns BOM-like data: designator, device name, footprint, position.",
  {
    scope: z
      .enum(["schematic", "pcb", "all"])
      .optional()
      .default("all")
      .describe("Filter by scope"),
    filter: z
      .string()
      .optional()
      .describe("Filter by designator, device name, or footprint name"),
  },
  withProject(({ scope, filter }) => {
    const components = currentAnalyzer!.listComponents(
      (scope as "schematic" | "pcb" | "all") ?? "all",
      filter
    );
    return ok({ count: components.length, components });
  })
);

server.tool(
  "get_component",
  "Get detailed information about a specific component: all pins with absolute positions, attributes, linked symbol/footprint.",
  {
    designator: z
      .string()
      .describe("Component designator (e.g. 'IC91', 'C901', 'BN40')"),
  },
  withProject(({ designator }) => {
    const comp = currentAnalyzer!.getComponent(designator);
    if (!comp) {
      return {
        content: [
          { type: "text" as const, text: `Component "${designator}" not found.` },
        ],
      };
    }
    return ok(comp);
  })
);

server.tool(
  "list_nets",
  "List all named nets in the project, from both schematic and PCB.",
  {
    scope: z
      .enum(["schematic", "pcb"])
      .optional()
      .default("schematic")
      .describe("Which scope to list nets from"),
  },
  withProject(({ scope }) => {
    const nets = currentAnalyzer!.listNets(
      (scope as "schematic" | "pcb") ?? "schematic"
    );
    return ok({ count: nets.length, nets });
  })
);

server.tool(
  "trace_net",
  "Trace a specific net: show all component pins connected to it, with wire paths in schematic and pad locations in PCB.",
  { netName: z.string().describe("Name of the net to trace (e.g. 'GND', '+5V', 'USB_DM')") },
  withProject(({ netName }) => {
    return ok(currentAnalyzer!.traceNet(netName));
  })
);

server.tool(
  "get_schematic_summary",
  "Get a summary of all schematics in the project: component count, net count, power symbols, stats by component type.",
  {},
  withProject(() => {
    return ok(currentAnalyzer!.getSchematicSummary());
  })
);

server.tool(
  "get_pcb_summary",
  "Get a summary of all PCBs: layer stack, board dimensions, component count, net stats.",
  {},
  withProject(() => {
    return ok(currentAnalyzer!.getPcbSummary());
  })
);

server.tool(
  "find_connections",
  "Find everything connected to a specific pin of a component. Shows the net name, other pins on the same net, and wire/trace paths.",
  {
    designator: z
      .string()
      .describe("Component designator (e.g. 'IC91')"),
    pin: z
      .string()
      .describe("Pin name or number (e.g. 'VCC', '1', 'TXD')"),
  },
  withProject(({ designator, pin }) => {
    return ok(currentAnalyzer!.findConnections(designator, pin));
  })
);

server.tool(
  "get_power_nets",
  "List all power nets (GND, VCC, +5V, etc.) with their connected component pins across both schematic and PCB.",
  {},
  withProject(() => {
    const powerNets = currentAnalyzer!.getPowerNets();
    return ok({ count: powerNets.length, powerNets });
  })
);

export { server };
