/**
 * GET /api/knowledge/:id — get a single knowledge base
 */
import { defineEventHandler, getRouterParam, setResponseStatus } from "h3";
import { loadKnowledgeDb } from "../../../../lib/knowledge-db.js";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const db = loadKnowledgeDb();
  const kb = db.knowledgeBases.find((k) => k.id === id);
  if (!kb) {
    setResponseStatus(event, 404);
    return { error: "Knowledge base not found" };
  }
  return { knowledgeBase: kb };
});
