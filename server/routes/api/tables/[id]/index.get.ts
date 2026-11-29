/**
 * GET /api/tables/:id — get a single table
 */
import { defineEventHandler, getRouterParam, setResponseStatus } from "h3";
import { loadTablesDb } from "../../../../lib/tables-db.js";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const db = loadTablesDb();
  const table = db.tables.find((t) => t.id === id);
  if (!table) {
    setResponseStatus(event, 404);
    return { error: "Table not found" };
  }
  return { table };
});
