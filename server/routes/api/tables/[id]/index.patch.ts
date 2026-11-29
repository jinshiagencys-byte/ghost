/**
 * PATCH /api/tables/:id — update table metadata, columns, or security
 */
import {
  defineEventHandler,
  getRouterParam,
  readBody,
  setResponseStatus,
} from "h3";
import {
  loadTablesDb,
  saveTablesDb,
  type TableColumnDef,
} from "../../../../lib/tables-db.js";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const body = (await readBody(event)) as {
    name?: string;
    description?: string;
    columns?: TableColumnDef[];
    security?: { readOnly?: boolean; requireConfirmDelete?: boolean };
  };
  const db = loadTablesDb();
  const table = db.tables.find((t) => t.id === id);
  if (!table) {
    setResponseStatus(event, 404);
    return { error: "Table not found" };
  }

  if (body.name !== undefined) table.name = body.name.trim() || table.name;
  if (body.description !== undefined) table.description = body.description;
  if (body.columns !== undefined) table.columns = body.columns;
  if (body.security !== undefined) {
    table.security = { ...table.security, ...body.security };
  }
  table.updatedAt = new Date().toISOString();
  saveTablesDb(db);
  return { table };
});
