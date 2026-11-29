/**
 * GET /api/knowledge — list all knowledge bases & folders
 */
import { defineEventHandler } from "h3";
import { loadKnowledgeDb } from "../../../lib/knowledge-db.js";

export default defineEventHandler(async () => {
  const db = loadKnowledgeDb();
  return { folders: db.folders, knowledgeBases: db.knowledgeBases };
});
