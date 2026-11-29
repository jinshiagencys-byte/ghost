/**
 * DELETE /api/files/:id
 */
import { defineEventHandler, getRouterParam, setResponseStatus } from "h3";
import { loadDb, saveDb, blobPath } from "../../../../lib/files-db.js";
import fs from "node:fs";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const db = loadDb();
  const idx = db.files.findIndex((f) => f.id === id);
  if (idx === -1) { setResponseStatus(event, 404); return { error: "Not found" }; }
  db.files.splice(idx, 1);
  const p = blobPath(id);
  if (fs.existsSync(p)) fs.unlinkSync(p);
  saveDb(db);
  return { ok: true };
});
