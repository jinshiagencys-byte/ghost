/**
 * POST /api/invoices/upload — upload invoice PDF/image, store blob, and run Docling extraction
 */
import crypto from "node:crypto";
import fs from "node:fs";
import { defineEventHandler, readMultipartFormData, setResponseStatus } from "h3";
import { runInvoiceExtraction } from "../../../lib/docling-client.js";
import {
  type InvoiceRecord,
  invoiceBlobPath,
  loadInvoicesDb,
  saveInvoicesDb,
} from "../../../lib/invoices-db.js";

function inferMimeType(name: string, provided?: string): string {
  if (provided && provided !== "application/octet-stream") return provided;
  const lower = name.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  return "application/pdf";
}

export default defineEventHandler(async (event) => {
  const parts = await readMultipartFormData(event);
  if (!parts || parts.length === 0) {
    setResponseStatus(event, 400);
    return { error: "No invoice file uploaded" };
  }

  const filePart = parts.find((p) => p.filename) ?? parts[0];
  if (!filePart || !filePart.data) {
    setResponseStatus(event, 400);
    return { error: "Missing file data" };
  }

  const id = `inv_${crypto.randomBytes(6).toString("hex")}`;
  const now = new Date().toISOString();
  const fileName = (filePart.filename ?? "invoice.pdf").trim() || "invoice.pdf";
  const mimeType = inferMimeType(fileName, filePart.type);
  const buffer = Buffer.from(filePart.data);

  const initialRecord: InvoiceRecord = {
    id,
    fileName,
    mimeType,
    fileSize: buffer.byteLength,
    status: "processing",
    invoiceNumber: fileName.replace(/\.[^.]+$/, ""),
    supplierName: "",
    supplierEmail: "",
    supplierAddress: "",
    poNumber: "",
    issueDate: now.slice(0, 10),
    dueDate: "",
    currency: "USD",
    subtotal: 0,
    taxAmount: 0,
    totalAmount: 0,
    lineItems: [],
    notes: "",
    createdAt: now,
    updatedAt: now,
  };

  const db = loadInvoicesDb();
  fs.writeFileSync(invoiceBlobPath(id), buffer);

  const extractedRecord = await runInvoiceExtraction(initialRecord, buffer);
  db.invoices.unshift(extractedRecord);
  saveInvoicesDb(db);

  return { invoice: extractedRecord };
});
