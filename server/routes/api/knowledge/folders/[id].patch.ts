/**
 * PATCH /api/knowledge/folders/:id — rename or move a knowledge folder
 */
import {
  defineEventHandler,
  getRouterParam,
  readBody,
  setResponseStatus,
} from "h3";
import { loadKnowledgeDb, saveKnowledgeDb } from "../../../../lib/knowledge-db.js";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const body = (await readBody(event)) as {
    name?: string;
    parentId?: string | null;
  };
  const db = loadKnowledgeDb();
  const folder = db.folders.find((f) => f.id === id);
  if (!folder) {
    setResponseStatus(event, 404);
    return { error: "Folder not found" };
  }
  if (body.name !== undefined) folder.name = body.name.trim() || folder.name;
  if (body.parentId !== undefined) folder.parentId = body.parentId;
  folder.updatedAt = new Date().toISOString();
  saveKnowledgeDb(db);
  return { folder };
});
