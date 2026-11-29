/**
 * DELETE /api/knowledge/:id — delete a knowledge base
 */
import { defineEventHandler, getRouterParam, setResponseStatus } from "h3";
import { loadKnowledgeDb, saveKnowledgeDb } from "../../../../lib/knowledge-db.js";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const db = loadKnowledgeDb();
  const idx = db.knowledgeBases.findIndex((k) => k.id === id);
  if (idx === -1) {
    setResponseStatus(event, 404);
    return { error: "Knowledge base not found" };
  }
  db.knowledgeBases.splice(idx, 1);
  saveKnowledgeDb(db);
  return { ok: true };
});
