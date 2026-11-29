/**
 * DELETE /api/knowledge/:id/documents/:docId — remove document and its chunks
 */
import { defineEventHandler, getRouterParam, setResponseStatus } from "h3";
import { loadKnowledgeDb, saveKnowledgeDb } from "../../../../../lib/knowledge-db.js";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const docId = getRouterParam(event, "docId")!;
  const db = loadKnowledgeDb();
  const kb = db.knowledgeBases.find((k) => k.id === id);
  if (!kb) {
    setResponseStatus(event, 404);
    return { error: "Knowledge base not found" };
  }

  kb.documents = kb.documents.filter((d) => d.id !== docId);
  kb.chunks = kb.chunks.filter((c) => c.documentId !== docId);
  kb.updatedAt = new Date().toISOString();
  saveKnowledgeDb(db);

  return { ok: true, knowledgeBase: kb };
});
