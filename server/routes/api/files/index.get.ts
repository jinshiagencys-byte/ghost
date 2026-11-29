/**
 * GET /api/files — list all files & folders
 */
import { defineEventHandler } from "h3";
import { loadDb } from "../../../lib/files-db.js";

export default defineEventHandler(async () => {
  const db = loadDb();
  return { folders: db.folders, files: db.files };
});
