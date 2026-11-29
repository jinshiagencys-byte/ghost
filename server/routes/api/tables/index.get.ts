/**
 * GET /api/tables — list all tables & folders
 */
import { defineEventHandler } from "h3";
import { loadTablesDb } from "../../../lib/tables-db.js";

export default defineEventHandler(async () => {
  const db = loadTablesDb();
  return { folders: db.folders, tables: db.tables };
});
