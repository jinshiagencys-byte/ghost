/**
 * POST /api/knowledge — create a new knowledge base
 */
import { defineEventHandler, readBody } from "h3";
import {
  loadKnowledgeDb,
  saveKnowledgeDb,
  type KnowledgeBase,
} from "../../../lib/knowledge-db.js";
import crypto from "node:crypto";

export default defineEventHandler(async (event) => {
  const body = (await readBody(event).catch(() => ({}))) as {
    name?: string;
    description?: string;
    folderId?: string | null;
    chunkSize?: number;
    chunkOverlap?: number;
  };
  const db = loadKnowledgeDb();
  const now = new Date().toISOString();
  const kb: KnowledgeBase = {
    id: `kb_${crypto.randomBytes(6).toString("hex")}`,
    name: body.name?.trim() || "Untitled Knowledge Base",
    description: body.description?.trim() ?? "",
    folderId: body.folderId ?? null,
    chunkSize: body.chunkSize ?? 1024,
    chunkOverlap: body.chunkOverlap ?? 200,
    documents: [],
    chunks: [],
    connectors: [],
    createdAt: now,
    updatedAt: now,
  };
  db.knowledgeBases.push(kb);
  saveKnowledgeDb(db);
  return { knowledgeBase: kb };
});
