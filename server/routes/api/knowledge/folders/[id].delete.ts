/**
 * DELETE /api/knowledge/folders/:id — delete a knowledge folder
 */
import { defineEventHandler, getRouterParam, setResponseStatus } from "h3";
import { loadKnowledgeDb, saveKnowledgeDb } from "../../../../lib/knowledge-db.js";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const db = loadKnowledgeDb();
  const idx = db.folders.findIndex((f) => f.id === id);
  if (idx === -1) {
    setResponseStatus(event, 404);
    return { error: "Folder not found" };
  }
  db.folders.splice(idx, 1);
  for (const k of db.knowledgeBases) {
    if (k.folderId === id) k.folderId = null;
  }
  saveKnowledgeDb(db);
  return { ok: true };
});
