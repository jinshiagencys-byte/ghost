/**
 * POST /api/tables — create a new table
 */
import { defineEventHandler, readBody } from "h3";
import {
  loadTablesDb,
  saveTablesDb,
  type TableColumnDef,
  type WorkspaceTable,
} from "../../../lib/tables-db.js";
import crypto from "node:crypto";

const ADJECTIVES = [
  "volatile",
  "stellar",
  "quantum",
  "aurora",
  "cyber",
  "crimson",
  "silent",
  "swift",
  "lunar",
  "ember",
];
const NOUNS = [
  "perseus",
  "atlas",
  "orion",
  "phoenix",
  "nexus",
  "pulse",
  "beacon",
  "vortex",
  "falcon",
  "cascade",
];

function randomTableName(): string {
  const adj = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const noun = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  return `${adj}_${noun}`;
}

export default defineEventHandler(async (event) => {
  const body = (await readBody(event).catch(() => ({}))) as {
    name?: string;
    description?: string;
    folderId?: string | null;
    columns?: TableColumnDef[];
  };
  const db = loadTablesDb();
  const id = `tbl_${crypto.randomBytes(6).toString("hex")}`;
  const now = new Date().toISOString();

  const columns: TableColumnDef[] =
    body.columns && body.columns.length > 0
      ? body.columns
      : [
          {
            id: `col_${crypto.randomBytes(4).toString("hex")}`,
            name: "name",
            type: "string",
          },
          {
            id: `col_${crypto.randomBytes(4).toString("hex")}`,
            name: "value",
            type: "string",
          },
        ];

  const table: WorkspaceTable = {
    id,
    name: body.name?.trim() || randomTableName(),
    description: body.description?.trim() ?? "",
    folderId: body.folderId ?? null,
    columns,
    rows: [],
    security: { readOnly: false, requireConfirmDelete: true },
    createdAt: now,
    updatedAt: now,
  };

  db.tables.push(table);
  saveTablesDb(db);
  return { table };
});
