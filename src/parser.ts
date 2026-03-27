import Database from "better-sqlite3";
import { gunzipSync } from "zlib";
import { SchElement } from "./models.js";

export function decodeDataStr(dataStr: string): string {
  if (!dataStr.startsWith("base64")) {
    throw new Error("Invalid dataStr: does not start with 'base64'");
  }
  const b64 = dataStr.slice(6);
  const compressed = Buffer.from(b64, "base64");
  const inflated = gunzipSync(compressed);
  return inflated.toString("utf-8");
}

export function parseDocumentSource(text: string): SchElement[] {
  const lines = text.trim().split("\n");
  const elements: SchElement[] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const arr = JSON.parse(line);
      if (Array.isArray(arr) && arr.length > 0) {
        elements.push({
          type: arr[0] as string,
          id: arr[1] as string,
          raw: arr,
        });
      }
    } catch {
      // skip unparseable lines
    }
  }
  return elements;
}

export function openDatabase(path: string): Database.Database {
  return new Database(path, { readonly: true });
}

export function getDocumentDataStr(
  db: Database.Database,
  docType: number
): string | null {
  const row = db
    .prepare("SELECT dataStr FROM documents WHERE docType = ?")
    .get(docType) as { dataStr: string } | undefined;
  return row?.dataStr ?? null;
}

export function getAllDocuments(
  db: Database.Database
): Array<{
  uuid: string;
  title: string;
  display_title: string;
  docType: number;
  sheet_id: number;
  schematic_uuid: string;
}> {
  return db
    .prepare(
      "SELECT uuid, title, display_title, docType, sheet_id, schematic_uuid FROM documents"
    )
    .all() as Array<{
    uuid: string;
    title: string;
    display_title: string;
    docType: number;
    sheet_id: number;
    schematic_uuid: string;
  }>;
}

export function getDocumentByUuid(
  db: Database.Database,
  uuid: string
): string | null {
  const row = db
    .prepare("SELECT dataStr FROM documents WHERE uuid = ?")
    .get(uuid) as { dataStr: string } | undefined;
  return row?.dataStr ?? null;
}

export function getProjectInfo(db: Database.Database): {
  name: string;
  uuid: string;
} | null {
  const row = db
    .prepare("SELECT uuid, name FROM projects LIMIT 1")
    .get() as { uuid: string; name: string } | undefined;
  return row ?? null;
}

export function getComponentsTable(
  db: Database.Database
): Array<{
  uuid: string;
  title: string;
  display_title: string;
  description: string;
  docType: number;
  dataStr: string;
}> {
  return db
    .prepare(
      "SELECT uuid, title, display_title, description, docType, dataStr FROM components"
    )
    .all() as Array<{
    uuid: string;
    title: string;
    display_title: string;
    description: string;
    docType: number;
    dataStr: string;
  }>;
}

export function getDevicesTable(
  db: Database.Database
): Array<{
  uuid: string;
  title: string;
  display_title: string;
  description: string;
  footprint_type: number;
  symbol_type: number;
}> {
  return db
    .prepare(
      "SELECT uuid, title, display_title, description, footprint_type, symbol_type FROM devices"
    )
    .all() as Array<{
    uuid: string;
    title: string;
    display_title: string;
    description: string;
    footprint_type: number;
    symbol_type: number;
  }>;
}

export function getAttributesTable(
  db: Database.Database
): Array<{ key: string; value: string; device_uuid: string }> {
  return db
    .prepare("SELECT key, value, device_uuid FROM attributes")
    .all() as Array<{ key: string; value: string; device_uuid: string }>;
}

export function parseElements(db: Database.Database, docType: number): SchElement[] {
  const dataStr = getDocumentDataStr(db, docType);
  if (!dataStr) return [];
  const text = decodeDataStr(dataStr);
  return parseDocumentSource(text);
}

export function parseDocumentByUuid(
  db: Database.Database,
  uuid: string
): SchElement[] {
  const dataStr = getDocumentByUuid(db, uuid);
  if (!dataStr) return [];
  const text = decodeDataStr(dataStr);
  return parseDocumentSource(text);
}
