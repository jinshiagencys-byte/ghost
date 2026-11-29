/**
 * POST /api/files — create a markdown file
 */
import { defineEventHandler, readBody } from "h3";
import { loadDb, saveDb, blobPath } from "../../../lib/files-db.js";
import fs from "node:fs";
import crypto from "node:crypto";

export default defineEventHandler(async (event) => {
  const body = (await readBody(event)) as {
    name?: string;
    content?: string;
    folderId?: string | null;
  };
  const db = loadDb();
  const id = `fil_${crypto.randomBytes(6).toString("hex")}`;
  const now = new Date().toISOString();
  const name = (body.name ?? "untitled.md").trim() || "untitled.md";
  const content = body.content ?? "";
  const record = {
    id,
    name,
    folderId: body.folderId ?? null,
    mimeType: name.endsWith(".md") ? "text/markdown" : "text/plain",
    size: Buffer.byteLength(content, "utf8"),
    createdAt: now,
    updatedAt: now,
  };
  db.files.push(record);
  fs.writeFileSync(blobPath(id), content, "utf8");
  saveDb(db);
  return { file: record };
});
