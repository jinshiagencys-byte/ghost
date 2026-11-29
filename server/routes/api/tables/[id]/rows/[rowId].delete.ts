/**
 * DELETE /api/tables/:id/rows/:rowId — delete a row
 */
import { defineEventHandler, getRouterParam, setResponseStatus } from "h3";
import { loadTablesDb, saveTablesDb } from "../../../../../lib/tables-db.js";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const rowId = getRouterParam(event, "rowId")!;
  const db = loadTablesDb();
  const table = db.tables.find((t) => t.id === id);
  if (!table) {
    setResponseStatus(event, 404);
    return { error: "Table not found" };
  }
  const idx = table.rows.findIndex((r) => r.id === rowId);
  if (idx === -1) {
    setResponseStatus(event, 404);
    return { error: "Row not found" };
  }

  table.rows.splice(idx, 1);
  table.updatedAt = new Date().toISOString();
  saveTablesDb(db);
  return { ok: true, table };
});
