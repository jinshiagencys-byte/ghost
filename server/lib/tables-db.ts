/**
 * Shared flat-JSON storage for Tables with Folder hierarchy support.
 * Data directory: .ghost-data/ at project root.
 */
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = path.resolve(process.cwd(), ".ghost-data");
const DB_PATH = path.join(DATA_DIR, "tables-db.json");

export type TableColumnType = "string" | "number" | "boolean" | "date" | "json";

export interface TableFolderRecord {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TableColumnDef {
  id: string;
  name: string;
  type: TableColumnType;
  required?: boolean;
  unique?: boolean;
}

export interface TableRowRecord {
  id: string;
  data: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceTable {
  id: string;
  name: string;
  description: string;
  folderId?: string | null;
  columns: TableColumnDef[];
  rows: TableRowRecord[];
  security?: {
    readOnly?: boolean;
    requireConfirmDelete?: boolean;
  };
  createdAt: string;
  updatedAt: string;
}

export interface TablesDb {
  folders: TableFolderRecord[];
  tables: WorkspaceTable[];
}

export function ensureTablesDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

export function loadTablesDb(): TablesDb {
  ensureTablesDir();
  if (!fs.existsSync(DB_PATH)) return { folders: [], tables: [] };
  try {
    const data = JSON.parse(fs.readFileSync(DB_PATH, "utf8")) as Partial<TablesDb>;
    return {
      folders: data.folders ?? [],
      tables: data.tables ?? [],
    };
  } catch {
    return { folders: [], tables: [] };
  }
}

export function saveTablesDb(db: TablesDb) {
  ensureTablesDir();
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}
