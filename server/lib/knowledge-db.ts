/**
 * Shared flat-JSON storage for Knowledge Bases with Folder hierarchy support.
 * Data directory: .ghost-data/ at project root.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const DATA_DIR = path.resolve(process.cwd(), ".ghost-data");
const DB_PATH = path.join(DATA_DIR, "knowledge-db.json");

export interface KnowledgeFolderRecord {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeChunk {
  id: string;
  documentId: string;
  content: string;
  tokenCount: number;
  chunkIndex: number;
  enabled: boolean;
}

export interface KnowledgeDocument {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  tokenCount: number;
  chunkCount: number;
  enabled: boolean;
  createdAt: string;
}

export interface KnowledgeConnector {
  id: string;
  type: "github" | "notion" | "google_drive" | "web";
  label: string;
  status: "connected" | "syncing" | "paused";
  lastSyncedAt: string;
}

export interface KnowledgeBase {
  id: string;
  name: string;
  description: string;
  folderId?: string | null;
  chunkSize: number;
  chunkOverlap: number;
  documents: KnowledgeDocument[];
  chunks: KnowledgeChunk[];
  connectors: KnowledgeConnector[];
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeDb {
  folders: KnowledgeFolderRecord[];
  knowledgeBases: KnowledgeBase[];
}

export function ensureKnowledgeDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

export function loadKnowledgeDb(): KnowledgeDb {
  ensureKnowledgeDir();
  if (!fs.existsSync(DB_PATH)) return { folders: [], knowledgeBases: [] };
  try {
    const data = JSON.parse(fs.readFileSync(DB_PATH, "utf8")) as Partial<KnowledgeDb>;
    return {
      folders: data.folders ?? [],
      knowledgeBases: data.knowledgeBases ?? [],
    };
  } catch {
    return { folders: [], knowledgeBases: [] };
  }
}

export function saveKnowledgeDb(db: KnowledgeDb) {
  ensureKnowledgeDir();
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

export function chunkText(
  text: string,
  documentId: string,
  chunkSize = 1024,
  chunkOverlap = 200,
): KnowledgeChunk[] {
  const clean = text.replace(/\r\n/g, "\n").trim();
  if (!clean) return [];
  const safeSize = Math.max(128, chunkSize);
  const safeOverlap = Math.min(Math.max(0, chunkOverlap), safeSize - 32);

  const chunks: KnowledgeChunk[] = [];
  let start = 0;
  let idx = 0;

  while (start < clean.length) {
    const end = Math.min(clean.length, start + safeSize);
    const slice = clean.slice(start, end).trim();
    if (slice.length > 0) {
      chunks.push({
        id: `chk_${crypto.randomBytes(5).toString("hex")}`,
        documentId,
        content: slice,
        tokenCount: estimateTokens(slice),
        chunkIndex: idx++,
        enabled: true,
      });
    }
    if (end >= clean.length) break;
    start = end - safeOverlap;
  }

  return chunks;
}
