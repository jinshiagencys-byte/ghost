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

export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  processing: "Processing",
  needs_review: "Needs review",
  approved: "Approved",
  paid: "Paid",
  flagged: "Flagged",
  failed: "Failed",
};

export function formatMoney(amount: number, currency = "USD"): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Number.isFinite(amount) ? amount : 0);
  } catch {
    return `${currency || "USD"} ${(Number.isFinite(amount) ? amount : 0).toFixed(2)}`;
  }
}
