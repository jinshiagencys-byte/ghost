/**
 * PATCH /api/knowledge/:id — update knowledge base metadata, chunking, or connectors
 */
import {
  defineEventHandler,
  getRouterParam,
  readBody,
  setResponseStatus,
} from "h3";
import {
  loadKnowledgeDb,
  saveKnowledgeDb,
  type KnowledgeConnector,
} from "../../../../lib/knowledge-db.js";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const body = (await readBody(event)) as {
    name?: string;
    description?: string;
    chunkSize?: number;
    chunkOverlap?: number;
    connectors?: KnowledgeConnector[];
  };
  const db = loadKnowledgeDb();
  const kb = db.knowledgeBases.find((k) => k.id === id);
  if (!kb) {
    setResponseStatus(event, 404);
    return { error: "Knowledge base not found" };
  }

  if (body.name !== undefined) kb.name = body.name.trim() || kb.name;
  if (body.description !== undefined) kb.description = body.description;
  if (body.chunkSize !== undefined) kb.chunkSize = body.chunkSize;
  if (body.chunkOverlap !== undefined) kb.chunkOverlap = body.chunkOverlap;
  if (body.connectors !== undefined) kb.connectors = body.connectors;
  kb.updatedAt = new Date().toISOString();

  saveKnowledgeDb(db);
  return { knowledgeBase: kb };
});
