import { describe, it, expect } from "vitest";
import { parseDocumentSource } from "../src/parser.js";

describe("parseDocumentSource", () => {
  it("parses JSON lines into elements", () => {
    const text =
      JSON.stringify(["COMPONENT", "e221", "IC91.1", 100, 200, 0, 0, {}]) +
      "\n" +
      JSON.stringify(["WIRE", "w1", [[0, 0, 100, 100]]]);
    const elements = parseDocumentSource(text);
    expect(elements).toHaveLength(2);
    expect(elements[0].type).toBe("COMPONENT");
    expect(elements[0].id).toBe("e221");
    expect(elements[0].raw).toHaveLength(8);
    expect(elements[1].type).toBe("WIRE");
    expect(elements[1].id).toBe("w1");
  });

  it("skips empty lines", () => {
    const text =
      "\n\n" + JSON.stringify(["HEAD", "h1"]) + "\n\n";
    const elements = parseDocumentSource(text);
    expect(elements).toHaveLength(1);
  });

  it("skips invalid JSON lines", () => {
    const text = "not json\n" + JSON.stringify(["COMPONENT", "c1"]);
    const elements = parseDocumentSource(text);
    expect(elements).toHaveLength(1);
    expect(elements[0].type).toBe("COMPONENT");
  });

  it("returns empty array for whitespace-only input", () => {
    expect(parseDocumentSource("")).toHaveLength(0);
    expect(parseDocumentSource("   ")).toHaveLength(0);
    expect(parseDocumentSource("\n\n")).toHaveLength(0);
  });

  it("skips lines that parse to non-array values", () => {
    const text =
      JSON.stringify({ key: "value" }) +
      "\n" +
      JSON.stringify(42) +
      "\n" +
      JSON.stringify(["VALID", "v1"]);
    const elements = parseDocumentSource(text);
    expect(elements).toHaveLength(1);
    expect(elements[0].type).toBe("VALID");
  });

  it("handles single-element arrays", () => {
    const text = JSON.stringify(["HEAD"]);
    const elements = parseDocumentSource(text);
    expect(elements).toHaveLength(1);
    expect(elements[0].type).toBe("HEAD");
    expect(elements[0].id).toBeUndefined();
  });
});
