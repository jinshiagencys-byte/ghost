/**
 * DELETE /api/tables/folders/:id — delete a tables folder
 */
import { defineEventHandler, getRouterParam, setResponseStatus } from "h3";
import { loadTablesDb, saveTablesDb } from "../../../../lib/tables-db.js";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const db = loadTablesDb();
  const idx = db.folders.findIndex((f) => f.id === id);
  if (idx === -1) {
    setResponseStatus(event, 404);
    return { error: "Folder not found" };
  }
  db.folders.splice(idx, 1);
  for (const t of db.tables) {
    if (t.folderId === id) t.folderId = null;
  }
  saveTablesDb(db);
  return { ok: true };
});
