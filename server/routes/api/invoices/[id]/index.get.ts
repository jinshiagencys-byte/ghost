/**
 * GET /api/invoices/:id — fetch single invoice details
 */
import { defineEventHandler, getRouterParam, setResponseStatus } from "h3";
import { loadInvoicesDb } from "../../../../lib/invoices-db.js";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const db = loadInvoicesDb();
  const invoice = db.invoices.find((inv) => inv.id === id);
  if (!invoice) {
    setResponseStatus(event, 404);
    return { error: "Invoice not found" };
  }
  return { invoice };
});
