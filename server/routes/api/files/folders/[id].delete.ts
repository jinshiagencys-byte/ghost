/**
 * DELETE /api/files/folders/:id — delete a folder
 */
import { defineEventHandler, getRouterParam, setResponseStatus } from "h3";
import { loadDb, saveDb } from "../../../../lib/files-db.js";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const db = loadDb();
  const idx = db.folders.findIndex((f) => f.id === id);
  if (idx === -1) {
    setResponseStatus(event, 404);
    return { error: "Folder not found" };
  }
  db.folders.splice(idx, 1);
  // Re-parent or unparent files inside
  for (const f of db.files) {
    if (f.folderId === id) f.folderId = null;
  }
  saveDb(db);
  return { ok: true };
});
