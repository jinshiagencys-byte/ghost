/**
 * PATCH /api/files/:id — update file name or content
 */
import { defineEventHandler, getRouterParam, readBody, setResponseStatus } from "h3";
import { loadDb, saveDb, blobPath } from "../../../../lib/files-db.js";
import fs from "node:fs";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const body = await readBody(event) as { content?: string; name?: string };
  const db = loadDb();
  const record = db.files.find((f) => f.id === id);
  if (!record) { setResponseStatus(event, 404); return { error: "Not found" }; }
  const now = new Date().toISOString();
  if (body.name !== undefined) record.name = body.name;
  if (body.content !== undefined) {
    fs.writeFileSync(blobPath(id), body.content, "utf8");
    record.size = Buffer.byteLength(body.content, "utf8");
  }
  record.updatedAt = now;
  saveDb(db);
  return { file: record };
});
