/**
 * PATCH /api/tables/:id/rows/:rowId — update a row's data
 */
import {
  defineEventHandler,
  getRouterParam,
  readBody,
  setResponseStatus,
} from "h3";
import { loadTablesDb, saveTablesDb } from "../../../../../lib/tables-db.js";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const rowId = getRouterParam(event, "rowId")!;
  const body = (await readBody(event)) as { data: Record<string, unknown> };
  const db = loadTablesDb();
  const table = db.tables.find((t) => t.id === id);
  if (!table) {
    setResponseStatus(event, 404);
    return { error: "Table not found" };
  }
  const row = table.rows.find((r) => r.id === rowId);
  if (!row) {
    setResponseStatus(event, 404);
    return { error: "Row not found" };
  }

  const now = new Date().toISOString();
  row.data = { ...row.data, ...(body.data ?? {}) };
  row.updatedAt = now;
  table.updatedAt = now;
  saveTablesDb(db);
  return { row, table };
});
