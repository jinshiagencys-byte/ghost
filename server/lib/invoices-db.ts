/**
 * Shared flat-JSON storage for Invoices and uploaded invoice source blobs.
 * Data directory: .ghost-data/ at project root.
 */
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = path.resolve(process.cwd(), ".ghost-data");
const DB_PATH = path.join(DATA_DIR, "invoices-db.json");
export const INVOICE_BLOB_DIR = path.join(DATA_DIR, "invoice-blobs");

export type InvoiceStatus =
  | "processing"
  | "needs_review"
  | "approved"
  | "paid"
  | "flagged"
  | "failed";

export interface InvoiceLineItem {
  id: string;
  orderNo?: string | undefined;
  verified?: boolean | undefined;
  description: string;
  sku?: string | undefined;
  glAccount?: string | undefined;
  costCenter?: string | undefined;
  quantity: number;
  unit?: string | undefined;
  unitPrice: number;
  netAmount?: number | undefined;
  taxCode?: string | undefined;
  grossAmount?: number | undefined;
  total: number;
}

export interface InvoiceConfidence {
  meanScore: number | null;
  meanGrade: string | null;
  lowScore: number | null;
  lowGrade: string | null;
  parseScore: number | null;
  layoutScore: number | null;
  tableScore: number | null;
  ocrScore: number | null;
}

export interface InvoiceRecord {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  status: InvoiceStatus;
  company?: string | undefined;
  invoiceType?: string | undefined;
  invoiceNumber: string;
  supplierName: string;
  supplierEmail: string;
  supplierAddress: string;
  vendorBankAccount?: string | undefined;
  poNumber: string;
  issueDate: string;
  dueDate: string;
  paymentTerms?: string | undefined;
  cashbackPercent?: number | undefined;
  cashbackDueDate?: string | undefined;
  cashbackAmount?: number | undefined;
  currency: string;
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  lineItems: InvoiceLineItem[];
  notes: string;
  doclingTaskId?: string | null;
  processingTimeMs?: number | null;
  confidence?: InvoiceConfidence | null;
  extractedMarkdown?: string;
  extractedJson?: unknown;
  extractionError?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InvoicesDb {
  invoices: InvoiceRecord[];
}

export function ensureInvoiceDirs(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(INVOICE_BLOB_DIR)) {
    fs.mkdirSync(INVOICE_BLOB_DIR, { recursive: true });
  }
}

export function loadInvoicesDb(): InvoicesDb {
  ensureInvoiceDirs();
  if (!fs.existsSync(DB_PATH)) return { invoices: [] };
  try {
    const raw = JSON.parse(fs.readFileSync(DB_PATH, "utf8")) as Partial<InvoicesDb>;
    return {
      invoices: Array.isArray(raw.invoices) ? raw.invoices : [],
    };
  } catch {
    return { invoices: [] };
  }
}

export function saveInvoicesDb(db: InvoicesDb): void {
  ensureInvoiceDirs();
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

export function invoiceBlobPath(id: string): string {
  return path.join(INVOICE_BLOB_DIR, `${id}.blob`);
}
