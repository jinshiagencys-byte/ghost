/**
 * POST /api/knowledge/folders — create a folder for knowledge bases
 */
import { defineEventHandler, readBody } from "h3";
import {
  loadKnowledgeDb,
  saveKnowledgeDb,
  type KnowledgeFolderRecord,
} from "../../../lib/knowledge-db.js";
import crypto from "node:crypto";

export default defineEventHandler(async (event) => {
  const body = (await readBody(event).catch(() => ({}))) as {
    name?: string;
    parentId?: string | null;
  };
  const db = loadKnowledgeDb();
  const id = `kb_fld_${crypto.randomBytes(6).toString("hex")}`;
  const now = new Date().toISOString();
  const folder: KnowledgeFolderRecord = {
    id,
    name: body.name?.trim() || "New folder",
    parentId: body.parentId ?? null,
    createdAt: now,
    updatedAt: now,
  };
  db.folders.push(folder);
  saveKnowledgeDb(db);
  return { folder };
});
