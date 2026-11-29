/**
 * PATCH /api/files/folders/:id — rename or move a folder
 */
import {
  defineEventHandler,
  getRouterParam,
  readBody,
  setResponseStatus,
} from "h3";
import { loadDb, saveDb } from "../../../../lib/files-db.js";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const body = (await readBody(event)) as {
    name?: string;
    parentId?: string | null;
  };
  const db = loadDb();
  const folder = db.folders.find((f) => f.id === id);
  if (!folder) {
    setResponseStatus(event, 404);
    return { error: "Folder not found" };
  }
  if (body.name !== undefined) folder.name = body.name.trim() || folder.name;
  if (body.parentId !== undefined) folder.parentId = body.parentId;
  folder.updatedAt = new Date().toISOString();
  saveDb(db);
  return { folder };
});
