/**
 * DELETE /api/invoices/:id — remove invoice and its stored file blob
 */
import fs from "node:fs";
import { defineEventHandler, getRouterParam, setResponseStatus } from "h3";
import {
  invoiceBlobPath,
  loadInvoicesDb,
  saveInvoicesDb,
} from "../../../../lib/invoices-db.js";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const db = loadInvoicesDb();
  const idx = db.invoices.findIndex((inv) => inv.id === id);
  if (idx === -1) {
    setResponseStatus(event, 404);
    return { error: "Invoice not found" };
  }

  db.invoices.splice(idx, 1);
  saveInvoicesDb(db);

  const p = invoiceBlobPath(id);
  if (fs.existsSync(p)) {
    fs.unlinkSync(p);
  }

  return { ok: true };
});
