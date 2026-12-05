/**
 * GET /api/invoices/:id/file — serve uploaded invoice PDF or image inline for preview
 */
import fs from "node:fs";
import { defineEventHandler, getRouterParam, setResponseHeader, setResponseStatus } from "h3";
import { invoiceBlobPath, loadInvoicesDb } from "../../../../lib/invoices-db.js";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const db = loadInvoicesDb();
  const invoice = db.invoices.find((inv) => inv.id === id);
  if (!invoice) {
    setResponseStatus(event, 404);
    return { error: "Invoice not found" };
  }

  const p = invoiceBlobPath(id);
  if (!fs.existsSync(p)) {
    setResponseStatus(event, 404);
    return { error: "Invoice file missing" };
  }

  setResponseHeader(event, "Content-Type", invoice.mimeType || "application/pdf");
  setResponseHeader(
    event,
    "Content-Disposition",
    `inline; filename="${encodeURIComponent(invoice.fileName)}"`,
  );
  return fs.readFileSync(p);
});
