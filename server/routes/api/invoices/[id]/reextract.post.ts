/**
 * POST /api/invoices/:id/reextract — re-run IBM Docling extraction on stored invoice blob
 */
import fs from "node:fs";
import { defineEventHandler, getRouterParam, setResponseStatus } from "h3";
import { runInvoiceExtraction } from "../../../../lib/docling-client.js";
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

  const p = invoiceBlobPath(id);
  if (!fs.existsSync(p)) {
    setResponseStatus(event, 404);
    return { error: "Invoice file missing" };
  }

  const current = db.invoices[idx];
  if (!current) {
    setResponseStatus(event, 404);
    return { error: "Invoice not found" };
  }

  const buffer = fs.readFileSync(p);
  const updated = await runInvoiceExtraction(current, buffer);
  db.invoices[idx] = updated;
  saveInvoicesDb(db);

  return { invoice: updated };
});
