/**
 * POST /api/tables/:id/rows — insert one or multiple rows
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
  type TableRowRecord,
} from "../../../../lib/tables-db.js";
import crypto from "node:crypto";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const body = (await readBody(event)) as {
    rows?: Record<string, unknown>[];
    data?: Record<string, unknown>;
  };
  const db = loadTablesDb();
  const table = db.tables.find((t) => t.id === id);
  if (!table) {
    setResponseStatus(event, 404);
    return { error: "Table not found" };
  }

  const now = new Date().toISOString();
  const incoming = body.rows ?? (body.data ? [body.data] : [{}]);
  const created: TableRowRecord[] = incoming.map((rowData) => ({
    id: `row_${crypto.randomBytes(6).toString("hex")}`,
    data: rowData ?? {},
    createdAt: now,
    updatedAt: now,
  }));

  table.rows.push(...created);
  table.updatedAt = now;
  saveTablesDb(db);
  return { rows: created, table };
});
