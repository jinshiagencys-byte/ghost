/**
 * GET /api/files/:id/download — download raw file bytes
 */
import { defineEventHandler, getRouterParam, setResponseHeader, setResponseStatus } from "h3";
import { loadDb, blobPath } from "../../../../lib/files-db.js";
import fs from "node:fs";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const db = loadDb();
  const record = db.files.find((f) => f.id === id);
  if (!record) {
    setResponseStatus(event, 404);
    return { error: "Not found" };
  }

  const p = blobPath(id);
  const data = fs.existsSync(p) ? fs.readFileSync(p) : Buffer.alloc(0);
  setResponseHeader(event, "Content-Type", record.mimeType || "application/octet-stream");
  setResponseHeader(
    event,
    "Content-Disposition",
    `attachment; filename="${encodeURIComponent(record.name)}"`,
  );
  return data;
});
