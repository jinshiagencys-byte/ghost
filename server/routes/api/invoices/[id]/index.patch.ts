/**
 * PATCH /api/invoices/:id — update extracted invoice fields, status, or line items
 */
import { defineEventHandler, getRouterParam, readBody, setResponseStatus } from "h3";
import {
  type InvoiceLineItem,
  type InvoiceStatus,
  loadInvoicesDb,
  saveInvoicesDb,
} from "../../../../lib/invoices-db.js";

interface PatchInvoiceBody {
  status?: InvoiceStatus;
  company?: string;
  invoiceType?: string;
  invoiceNumber?: string;
  supplierName?: string;
  supplierEmail?: string;
  supplierAddress?: string;
  vendorBankAccount?: string;
  poNumber?: string;
  issueDate?: string;
  dueDate?: string;
  paymentTerms?: string;
  cashbackPercent?: number;
  cashbackDueDate?: string;
  cashbackAmount?: number;
  currency?: string;
  subtotal?: number;
  taxAmount?: number;
  totalAmount?: number;
  lineItems?: InvoiceLineItem[];
  notes?: string;
}

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const body = (await readBody<PatchInvoiceBody>(event)) ?? {};
  const db = loadInvoicesDb();
  const idx = db.invoices.findIndex((inv) => inv.id === id);
  if (idx === -1) {
    setResponseStatus(event, 404);
    return { error: "Invoice not found" };
  }

  const current = db.invoices[idx];
  if (!current) {
    setResponseStatus(event, 404);
    return { error: "Invoice not found" };
  }
  const updated: typeof current = {
    ...current,
    ...(body.status !== undefined ? { status: body.status } : {}),
    ...(body.company !== undefined ? { company: body.company } : {}),
    ...(body.invoiceType !== undefined ? { invoiceType: body.invoiceType } : {}),
    ...(body.invoiceNumber !== undefined ? { invoiceNumber: body.invoiceNumber } : {}),
    ...(body.supplierName !== undefined ? { supplierName: body.supplierName } : {}),
    ...(body.supplierEmail !== undefined ? { supplierEmail: body.supplierEmail } : {}),
    ...(body.supplierAddress !== undefined
      ? { supplierAddress: body.supplierAddress }
      : {}),
    ...(body.vendorBankAccount !== undefined
      ? { vendorBankAccount: body.vendorBankAccount }
      : {}),
    ...(body.poNumber !== undefined ? { poNumber: body.poNumber } : {}),
    ...(body.issueDate !== undefined ? { issueDate: body.issueDate } : {}),
    ...(body.dueDate !== undefined ? { dueDate: body.dueDate } : {}),
    ...(body.paymentTerms !== undefined ? { paymentTerms: body.paymentTerms } : {}),
    ...(body.cashbackPercent !== undefined
      ? { cashbackPercent: Number(body.cashbackPercent) || 0 }
      : {}),
    ...(body.cashbackDueDate !== undefined
      ? { cashbackDueDate: body.cashbackDueDate }
      : {}),
    ...(body.cashbackAmount !== undefined
      ? { cashbackAmount: Number(body.cashbackAmount) || 0 }
      : {}),
    ...(body.currency !== undefined ? { currency: body.currency } : {}),
    ...(body.subtotal !== undefined ? { subtotal: Number(body.subtotal) || 0 } : {}),
    ...(body.taxAmount !== undefined ? { taxAmount: Number(body.taxAmount) || 0 } : {}),
    ...(body.totalAmount !== undefined
      ? { totalAmount: Number(body.totalAmount) || 0 }
      : {}),
    ...(Array.isArray(body.lineItems) ? { lineItems: body.lineItems } : {}),
    ...(body.notes !== undefined ? { notes: body.notes } : {}),
    updatedAt: new Date().toISOString(),
  };

  db.invoices[idx] = updated;
  saveInvoicesDb(db);
  return { invoice: updated };
});
