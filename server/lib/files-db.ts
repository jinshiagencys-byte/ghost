/**
 * Shared flat-JSON storage for Files with Folder hierarchy support.
 * Data directory: .ghost-data/ at project root.
 */
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = path.resolve(process.cwd(), ".ghost-data");
const DB_PATH = path.join(DATA_DIR, "files-db.json");
export const BLOB_DIR = path.join(DATA_DIR, "file-blobs");

export interface FolderRecord {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FileRecord {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  folderId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FilesDb {
  folders: FolderRecord[];
  files: FileRecord[];
}

export function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(BLOB_DIR)) fs.mkdirSync(BLOB_DIR, { recursive: true });
}

export function loadDb(): FilesDb {
  ensureDirs();
  if (!fs.existsSync(DB_PATH)) return { folders: [], files: [] };
  try {
    const data = JSON.parse(fs.readFileSync(DB_PATH, "utf8")) as Partial<FilesDb>;
    return {
      folders: data.folders ?? [],
      files: data.files ?? [],
    };
  } catch {
    return { folders: [], files: [] };
  }
}

export function saveDb(db: FilesDb) {
  ensureDirs();
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

export function blobPath(id: string) {
  return path.join(BLOB_DIR, `${id}.blob`);
}
