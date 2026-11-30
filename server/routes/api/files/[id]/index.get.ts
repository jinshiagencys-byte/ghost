/**
 * GET /api/files/:id — get file record + content
 */
import { defineEventHandler, getRouterParam, setResponseStatus } from "h3";
import { loadDb, blobPath } from "../../../../lib/files-db.js";
import fs from "node:fs";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const db = loadDb();
  const record = db.files.find((f) => f.id === id);
  if (!record) { setResponseStatus(event, 404); return { error: "Not found" }; }
  const p = blobPath(id);
  const isPdf =
    record.mimeType === "application/pdf" || record.name.toLowerCase().endsWith(".pdf");
  const content = !isPdf && fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
  return { file: record, content };
});
