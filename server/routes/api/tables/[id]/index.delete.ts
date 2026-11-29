/**
 * DELETE /api/tables/:id — delete a table
 */
import { defineEventHandler, getRouterParam, setResponseStatus } from "h3";
import { loadTablesDb, saveTablesDb } from "../../../../lib/tables-db.js";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const db = loadTablesDb();
  const idx = db.tables.findIndex((t) => t.id === id);
  if (idx === -1) {
    setResponseStatus(event, 404);
    return { error: "Table not found" };
  }
  db.tables.splice(idx, 1);
  saveTablesDb(db);
  return { ok: true };
});
