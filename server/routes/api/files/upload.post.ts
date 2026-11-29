/**
 * POST /api/files/upload — upload a file via multipart/form-data with optional folderId
 */
import { defineEventHandler, getQuery, readMultipartFormData, setResponseStatus } from "h3";
import { loadDb, saveDb, blobPath } from "../../../lib/files-db.js";
import fs from "node:fs";
import crypto from "node:crypto";

export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const folderId = (query.folderId as string) || null;
  const parts = await readMultipartFormData(event);
  if (!parts || parts.length === 0) {
    setResponseStatus(event, 400);
    return { error: "No file uploaded" };
  }

  const filePart = parts.find((p) => p.filename) ?? parts[0];
  if (!filePart || !filePart.data) {
    setResponseStatus(event, 400);
    return { error: "Missing file data" };
  }

  const db = loadDb();
  const id = `fil_${crypto.randomBytes(6).toString("hex")}`;
  const now = new Date().toISOString();
  const name = (filePart.filename ?? "uploaded-file").trim() || "uploaded-file";
  const mimeType =
    filePart.type ||
    (name.endsWith(".md")
      ? "text/markdown"
      : name.endsWith(".json")
        ? "application/json"
        : name.endsWith(".csv")
          ? "text/csv"
          : "text/plain");

  const record = {
    id,
    name,
    mimeType,
    folderId,
    size: filePart.data.byteLength,
    createdAt: now,
    updatedAt: now,
  };

  db.files.push(record);
  fs.writeFileSync(blobPath(id), filePart.data);
  saveDb(db);

  return { file: record };
});
