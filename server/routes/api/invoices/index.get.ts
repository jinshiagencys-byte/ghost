/**
 * GET /api/invoices — list all uploaded/extracted invoices newest-first
 */
import { defineEventHandler } from "h3";
import { loadInvoicesDb } from "../../../lib/invoices-db.js";

export default defineEventHandler(async () => {
  const db = loadInvoicesDb();
  const invoices = [...db.invoices].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
  return { invoices };
});
