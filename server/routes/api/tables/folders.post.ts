/**
 * POST /api/tables/folders — create a folder for tables
 */
import { defineEventHandler, readBody } from "h3";
import { loadTablesDb, saveTablesDb, type TableFolderRecord } from "../../../lib/tables-db.js";
import crypto from "node:crypto";

export default defineEventHandler(async (event) => {
  const body = (await readBody(event).catch(() => ({}))) as {
    name?: string;
    parentId?: string | null;
  };
  const db = loadTablesDb();
  const id = `tbl_fld_${crypto.randomBytes(6).toString("hex")}`;
  const now = new Date().toISOString();
  const folder: TableFolderRecord = {
    id,
    name: body.name?.trim() || "New folder",
    parentId: body.parentId ?? null,
    createdAt: now,
    updatedAt: now,
  };
  db.folders.push(folder);
  saveTablesDb(db);
  return { folder };
});
