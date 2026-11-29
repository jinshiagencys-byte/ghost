/**
 * POST /api/files/folders — create a folder
 */
import { defineEventHandler, readBody } from "h3";
import { loadDb, saveDb, type FolderRecord } from "../../../lib/files-db.js";
import crypto from "node:crypto";

export default defineEventHandler(async (event) => {
  const body = (await readBody(event).catch(() => ({}))) as {
    name?: string;
    parentId?: string | null;
  };
  const db = loadDb();
  const id = `fld_${crypto.randomBytes(6).toString("hex")}`;
  const now = new Date().toISOString();
  const folder: FolderRecord = {
    id,
    name: body.name?.trim() || "New folder",
    parentId: body.parentId ?? null,
    createdAt: now,
    updatedAt: now,
  };
  db.folders.push(folder);
  saveDb(db);
  return { folder };
});
