/**
 * IBM Docling SaaS client + structured invoice extraction helpers.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type {
  InvoiceConfidence,
  InvoiceLineItem,
  InvoiceRecord,
} from "./invoices-db.js";

export interface DoclingExtractionResult {
  taskId: string;
  processingTimeMs: number | null;
  confidence: InvoiceConfidence | null;
  markdown: string;
  doclingJson: unknown;
}

export interface ParsedInvoiceFields {
  company: string;
  invoiceType: string;
  invoiceNumber: string;
  supplierName: string;
  supplierEmail: string;
  supplierAddress: string;
  vendorBankAccount: string;
  poNumber: string;
  issueDate: string;
  dueDate: string;
  paymentTerms: string;
  cashbackPercent: number;
  cashbackDueDate: string;
  cashbackAmount: number;
  currency: string;
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  lineItems: InvoiceLineItem[];
  notes: string;
}

interface EnvConfig {
  doclingApiKey?: string | undefined;
  doclingApiUrl?: string | undefined;
  openAiApiKey?: string | undefined;
  openAiBaseUrl?: string | undefined;
  agentModel?: string | undefined;
}

function readEnvConfig(): EnvConfig {
  const fileEnv: Record<string, string> = {};
  const envPath = path.resolve(process.cwd(), ".env");
  if (fs.existsSync(envPath)) {
    try {
      const lines = fs.readFileSync(envPath, "utf8").split("\n");
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const eq = trimmed.indexOf("=");
        if (eq === -1) continue;
        const key = trimmed.slice(0, eq).trim();
        const val = trimmed.slice(eq + 1).trim();
        if (key) fileEnv[key] = val;
      }
    } catch {
      // Ignore .env read errors; process.env still applies.
    }
  }

  return {
    doclingApiKey: process.env.DOCLING_API_KEY || fileEnv.DOCLING_API_KEY,
    doclingApiUrl: process.env.DOCLING_API_URL || fileEnv.DOCLING_API_URL,
    openAiApiKey: process.env.OPENAI_API_KEY || fileEnv.OPENAI_API_KEY,
    openAiBaseUrl: process.env.OPENAI_BASE_URL || fileEnv.OPENAI_BASE_URL,
    agentModel: process.env.AGENT_MODEL || fileEnv.AGENT_MODEL,
  };
}

interface DoclingArtifact {
  artifact_type?: string;
  mime_type?: string;
  uri?: string;
}

interface DoclingResultPayload {
  processing_time?: number;
  documents?: Array<{
    status?: string;
    errors?: Array<{ error_message?: string } | string>;
    artifacts?: DoclingArtifact[];
    confidence?: {
      mean_score?: number | null;
      mean_grade?: string | null;
      low_score?: number | null;
      low_grade?: string | null;
      parse_score?: number | null;
      layout_score?: number | null;
      table_score?: number | null;
      ocr_score?: number | null;
    };
  }>;
  error_message?: string | null;
}

const POLL_INTERVAL_MS = 1000;
const MAX_POLL_ATTEMPTS = 90;

export async function extractDocumentWithDocling(
  buffer: Buffer,
  fileName: string,
  mimeType: string,
): Promise<DoclingExtractionResult> {
  const { doclingApiKey, doclingApiUrl } = readEnvConfig();
  if (!doclingApiKey || !doclingApiUrl) {
    throw new Error(
      "DOCLING_API_KEY or DOCLING_API_URL is not configured in .env",
    );
  }

  const baseUrl = doclingApiUrl.replace(/\/+$/, "");
  const headers = { "X-Api-Key": doclingApiKey };

  const form = new FormData();
  const bytes = new Uint8Array(buffer);
  form.append(
    "files",
    new Blob([bytes], { type: mimeType || "application/pdf" }),
    fileName,
  );
  form.append("to_formats", "md");
  form.append("to_formats", "json");

  const submitRes = await fetch(`${baseUrl}/v1/convert/file/async`, {
    method: "POST",
    headers,
    body: form,
  });
  if (!submitRes.ok) {
    const errText = await submitRes.text().catch(() => "");
    throw new Error(
      `Docling submit failed (${submitRes.status}): ${errText || submitRes.statusText}`,
    );
  }

  const submitData = (await submitRes.json()) as { task_id?: string };
  const taskId = submitData.task_id;
  if (!taskId) {
    throw new Error("Docling did not return a task_id");
  }

  let status = "pending";
  for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt += 1) {
    const pollRes = await fetch(`${baseUrl}/v1/status/poll/${taskId}`, {
      headers,
    });
    if (!pollRes.ok) {
      throw new Error(`Docling poll failed (${pollRes.status})`);
    }
    const pollData = (await pollRes.json()) as {
      task_status?: string;
      error_message?: string | null;
    };
    status = pollData.task_status || "pending";
    if (status === "success") break;
    if (status === "failure") {
      throw new Error(pollData.error_message || "Docling conversion failed");
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }

  if (status !== "success") {
    throw new Error("Docling conversion timed out");
  }

  const resultRes = await fetch(`${baseUrl}/v1/result/${taskId}`, { headers });
  if (!resultRes.ok) {
    throw new Error(`Docling result fetch failed (${resultRes.status})`);
  }

  const result = (await resultRes.json()) as DoclingResultPayload;
  const doc = result.documents?.[0];
  if (!doc || doc.status === "failure") {
    const firstErr = doc?.errors?.[0];
    const msg =
      typeof firstErr === "string"
        ? firstErr
        : firstErr?.error_message || result.error_message || "Docling extraction failed";
    throw new Error(msg);
  }

  const artifacts = doc.artifacts ?? [];
  const mdArtifact = artifacts.find(
    (a) => a.artifact_type === "markdown" || a.artifact_type === "md",
  );
  const jsonArtifact = artifacts.find((a) => a.artifact_type === "json");

  let markdown = "";
  if (mdArtifact?.uri) {
    const mdRes = await fetch(mdArtifact.uri);
    if (mdRes.ok) markdown = await mdRes.text();
  }

  let doclingJson: unknown = null;
  if (jsonArtifact?.uri) {
    const jsonRes = await fetch(jsonArtifact.uri);
    if (jsonRes.ok) {
      doclingJson = await jsonRes.json().catch(() => null);
    }
  }

  const conf = doc.confidence;
  const confidence: InvoiceConfidence | null = conf
    ? {
        meanScore: conf.mean_score ?? null,
        meanGrade: conf.mean_grade ?? null,
        lowScore: conf.low_score ?? null,
        lowGrade: conf.low_grade ?? null,
        parseScore: conf.parse_score ?? null,
        layoutScore: conf.layout_score ?? null,
        tableScore: conf.table_score ?? null,
        ocrScore: conf.ocr_score ?? null,
      }
    : null;

  return {
    taskId,
    processingTimeMs:
      typeof result.processing_time === "number"
        ? Math.round(result.processing_time * 1000)
        : null,
    confidence,
    markdown,
    doclingJson,
  };
}

function toNumber(val: unknown): number {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string") {
    const cleaned = val.replace(/[^0-9.,-]/g, "").replace(/,(?=\d{2}$)/, ".").replace(/,/g, "");
    const n = Number.parseFloat(cleaned);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function normalizeLineItems(
  raw: unknown,
  defaultPoNumber = "",
  defaultTaxRate = 0,
): InvoiceLineItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => {
      const quantity = toNumber(item.quantity) || 1;
      const unitPrice = toNumber(item.unitPrice ?? item.unit_price ?? item.price);
      const netAmount =
        toNumber(item.netAmount ?? item.net_amount ?? item.total ?? item.amount) ||
        Number((quantity * unitPrice).toFixed(2));
      const taxRate = toNumber(item.taxRate ?? item.tax_rate) || defaultTaxRate;
      const taxCode = item.taxCode
        ? String(item.taxCode).trim()
        : taxRate > 0
          ? `${taxRate}%`
          : undefined;
      const grossAmount =
        toNumber(item.grossAmount ?? item.gross_amount) ||
        Number((netAmount * (1 + taxRate / 100)).toFixed(2));
      const sku = item.sku ? String(item.sku).trim() : undefined;
      const unit = item.unit ? String(item.unit).trim() : undefined;
      const orderNo = item.orderNo
        ? String(item.orderNo).trim()
        : defaultPoNumber || undefined;
      const glAccount = item.glAccount ? String(item.glAccount).trim() : undefined;
      const costCenter = item.costCenter ? String(item.costCenter).trim() : undefined;

      return {
        id: `li_${crypto.randomBytes(4).toString("hex")}`,
        ...(orderNo ? { orderNo } : {}),
        verified: item.verified === true,
        description: String(item.description ?? item.name ?? "Line item").trim(),
        ...(sku ? { sku } : {}),
        ...(glAccount ? { glAccount } : {}),
        ...(costCenter ? { costCenter } : {}),
        quantity,
        ...(unit ? { unit } : {}),
        unitPrice,
        netAmount,
        ...(taxCode ? { taxCode } : {}),
        grossAmount,
        total: netAmount,
      };
    });
}

function parseHeuristicInvoice(
  markdown: string,
  fileName: string,
): ParsedInvoiceFields {
  const baseName = fileName.replace(/\.[^.]+$/, "");
  const invoiceNumMatch = markdown.match(
    /(?:invoice|facture|inv)\s*(?:#|n[°o]?|number)?\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-\/]{2,})/i,
  );
  const poMatch = markdown.match(
    /(?:p\.?o\.?|purchase\s*order|commande)\s*(?:#|n[°o]?|number)?\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-\/]{2,})/i,
  );
  const vendorMatch = markdown.match(
    /(?:vendor|supplier|fournisseur|from|bill\s*from)\s*[:\-]?\s*([^\n|]+)/i,
  );
  const emailMatch = markdown.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const issueDateMatch = markdown.match(
    /(?:invoice\s*date|date\s*d['’]émission|date)\s*[:\-]?\s*(\d{4}[-/]\d{2}[-/]\d{2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})/i,
  );
  const dueDateMatch = markdown.match(
    /(?:due\s*date|échéance)\s*[:\-]?\s*(\d{4}[-/]\d{2}[-/]\d{2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})/i,
  );
  const subtotalMatch = markdown.match(/(?:sub[\s-]*total|sous[\s-]*total|ht)\s*[:\-]?\s*([$€£]?\s*[0-9.,]+)/i);
  const taxMatch = markdown.match(/(?:tax|vat|tva)\s*(?:\([^)]*\))?\s*[:\-]?\s*([$€£]?\s*[0-9.,]+)/i);
  const totalMatch = markdown.match(/(?:grand\s*total|total\s*due|amount\s*due|total\s*ttc|total)\s*[:\-]?\s*([$€£]?\s*[0-9.,]+)/i);
  const ibanMatch = markdown.match(/\b([A-Z]{2}\d{2}[A-Z0-9\s]{10,30})\b/);
  const termsMatch = markdown.match(
    /(?:within\s+(\d+)\s+days\s+with\s+([0-9.,]+)%\s*discount|(\d+)\s*days?\s*net)/i,
  );
  const taxRateMatch = markdown.match(/(?:vat|tva|tax)\s*\(?\s*([0-9.,]+)\s*%/i);
  const inferredTaxRate = taxRateMatch ? toNumber(taxRateMatch[1]) : 0;
  const poNumber = poMatch?.[1]?.trim() || "";

  const currency = markdown.includes("€") || /\bEUR\b/i.test(markdown)
    ? "EUR"
    : markdown.includes("£") || /\bGBP\b/i.test(markdown)
      ? "GBP"
      : "USD";

  // Extract markdown table rows if present
  const lineItems: InvoiceLineItem[] = [];
  const tableLines = markdown.split("\n").filter((l) => l.trim().startsWith("|"));
  for (const row of tableLines) {
    const cells = row
      .split("|")
      .map((c) => c.trim())
      .filter(Boolean);
    if (cells.length < 2) continue;
    if (cells.every((c) => /^[-:]+$/.test(c))) continue;
    const firstCell = cells[0];
    if (!firstCell) continue;
    if (/^(description|item|produit|article|qty|quantity)/i.test(firstCell)) continue;

    const numericCells = cells
      .map((c) => ({ raw: c, val: toNumber(c) }))
      .filter((c) => /[0-9]/.test(c.raw) && c.val > 0);
    if (numericCells.length === 0) continue;

    const lastCell = numericCells[numericCells.length - 1];
    if (!lastCell) continue;
    const total = lastCell.val;
    const quantity = numericCells.length >= 2 ? (numericCells[0]?.val ?? 1) : 1;
    const prevCell = numericCells[numericCells.length - 2];
    const unitPrice =
      numericCells.length >= 3 && prevCell
        ? prevCell.val
        : Number((total / (quantity || 1)).toFixed(2));

    const grossAmount = Number(
      (total * (1 + inferredTaxRate / 100)).toFixed(2),
    );
    lineItems.push({
      id: `li_${crypto.randomBytes(4).toString("hex")}`,
      ...(poNumber ? { orderNo: poNumber } : {}),
      verified: false,
      description: firstCell,
      quantity,
      unitPrice,
      netAmount: total,
      ...(inferredTaxRate > 0 ? { taxCode: `${inferredTaxRate}%` } : {}),
      grossAmount,
      total,
    });
  }

  const totalAmount = totalMatch ? toNumber(totalMatch[1]) : lineItems.reduce((s, li) => s + li.total, 0);
  const taxAmount = taxMatch ? toNumber(taxMatch[1]) : 0;
  const subtotal = subtotalMatch
    ? toNumber(subtotalMatch[1])
    : Number(Math.max(0, totalAmount - taxAmount).toFixed(2));

  const cashbackPercent = termsMatch?.[2] ? toNumber(termsMatch[2]) : 0;
  const cashbackAmount =
    cashbackPercent > 0
      ? Number(((totalAmount * cashbackPercent) / 100).toFixed(2))
      : 0;

  return {
    company: "",
    invoiceType: "Invoice",
    invoiceNumber: invoiceNumMatch?.[1]?.trim() || baseName,
    supplierName: vendorMatch?.[1]?.trim() || "",
    supplierEmail: emailMatch?.[0]?.trim() || "",
    supplierAddress: "",
    vendorBankAccount: ibanMatch?.[1]?.replace(/\s+/g, " ").trim() || "",
    poNumber,
    issueDate: issueDateMatch?.[1]?.trim() || new Date().toISOString().slice(0, 10),
    dueDate: dueDateMatch?.[1]?.trim() || "",
    paymentTerms: termsMatch?.[0]?.trim() || "",
    cashbackPercent,
    cashbackDueDate: "",
    cashbackAmount,
    currency,
    subtotal,
    taxAmount,
    totalAmount,
    lineItems,
    notes: "",
  };
}

export async function parseInvoiceFromDocling(params: {
  fileName: string;
  markdown: string;
  doclingJson?: unknown;
}): Promise<ParsedInvoiceFields> {
  const fallback = parseHeuristicInvoice(params.markdown, params.fileName);
  const { openAiApiKey, openAiBaseUrl, agentModel } = readEnvConfig();
  if (!openAiApiKey || !openAiBaseUrl || !params.markdown.trim()) {
    return fallback;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    const baseUrl = openAiBaseUrl.replace(/\/+$/, "");

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${openAiApiKey}`,
      },
      body: JSON.stringify({
        model: agentModel || "deepseek-v4.1-flash:free",
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "Extract structured invoice data from the provided Docling OCR markdown. Return valid JSON ONLY with keys: company (buyer company name, string), invoiceType ('Invoice' or 'Credit Note'), invoiceNumber (string), supplierName (string), supplierEmail (string), supplierAddress (string), vendorBankAccount (IBAN/bank string), poNumber (string), issueDate (YYYY-MM-DD or string), dueDate (YYYY-MM-DD or string), paymentTerms (string, e.g. '7 days 2.5% discount, 30 days net'), cashbackPercent (number), cashbackDueDate (YYYY-MM-DD or string), cashbackAmount (number), currency (3-letter ISO like USD/EUR), subtotal (net amount number), taxAmount (VAT number), totalAmount (gross amount number), notes (string), lineItems (array of { orderNo, description, sku, glAccount, costCenter, quantity, unit, unitPrice, netAmount, taxCode, grossAmount, total }).",
          },
          {
            role: "user",
            content: `Filename: ${params.fileName}\n\n${params.markdown.slice(0, 16000)}`,
          },
        ],
      }),
    });
    clearTimeout(timer);

    if (!res.ok) return fallback;
    const payload = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) return fallback;

    const jsonText = content.replace(/^```json\s*/i, "").replace(/```$/, "").trim();
    const parsed = JSON.parse(jsonText) as Record<string, unknown>;
    const poNumber = String(parsed.poNumber || fallback.poNumber).trim();
    const subtotal = parsed.subtotal !== undefined ? toNumber(parsed.subtotal) : fallback.subtotal;
    const taxAmount = parsed.taxAmount !== undefined ? toNumber(parsed.taxAmount) : fallback.taxAmount;
    const totalAmount =
      parsed.totalAmount !== undefined ? toNumber(parsed.totalAmount) : fallback.totalAmount;
    const defaultTaxRate =
      subtotal > 0 && taxAmount > 0 ? Math.round((taxAmount / subtotal) * 100) : 0;
    const lineItems = normalizeLineItems(parsed.lineItems, poNumber, defaultTaxRate);

    return {
      company: String(parsed.company || fallback.company).trim(),
      invoiceType: String(parsed.invoiceType || fallback.invoiceType).trim() || "Invoice",
      invoiceNumber: String(parsed.invoiceNumber || fallback.invoiceNumber).trim(),
      supplierName: String(parsed.supplierName || fallback.supplierName).trim(),
      supplierEmail: String(parsed.supplierEmail || fallback.supplierEmail).trim(),
      supplierAddress: String(parsed.supplierAddress || fallback.supplierAddress).trim(),
      vendorBankAccount: String(parsed.vendorBankAccount || fallback.vendorBankAccount).trim(),
      poNumber,
      issueDate: String(parsed.issueDate || fallback.issueDate).trim(),
      dueDate: String(parsed.dueDate || fallback.dueDate).trim(),
      paymentTerms: String(parsed.paymentTerms || fallback.paymentTerms).trim(),
      cashbackPercent:
        parsed.cashbackPercent !== undefined
          ? toNumber(parsed.cashbackPercent)
          : fallback.cashbackPercent,
      cashbackDueDate: String(parsed.cashbackDueDate || fallback.cashbackDueDate).trim(),
      cashbackAmount:
        parsed.cashbackAmount !== undefined
          ? toNumber(parsed.cashbackAmount)
          : fallback.cashbackAmount,
      currency: String(parsed.currency || fallback.currency).trim().toUpperCase() || "USD",
      subtotal,
      taxAmount,
      totalAmount,
      lineItems: lineItems.length > 0 ? lineItems : fallback.lineItems,
      notes: String(parsed.notes || "").trim(),
    };
  } catch {
    return fallback;
  }
}

export async function runInvoiceExtraction(
  record: InvoiceRecord,
  buffer: Buffer,
): Promise<InvoiceRecord> {
  const now = new Date().toISOString();
  try {
    const extraction = await extractDocumentWithDocling(
      buffer,
      record.fileName,
      record.mimeType,
    );
    const parsed = await parseInvoiceFromDocling({
      fileName: record.fileName,
      markdown: extraction.markdown,
      doclingJson: extraction.doclingJson,
    });

    return {
      ...record,
      ...parsed,
      status: "needs_review",
      doclingTaskId: extraction.taskId,
      processingTimeMs: extraction.processingTimeMs,
      confidence: extraction.confidence,
      extractedMarkdown: extraction.markdown,
      extractedJson: extraction.doclingJson,
      extractionError: null,
      updatedAt: now,
    };
  } catch (err) {
    return {
      ...record,
      status: "failed",
      extractionError:
        err instanceof Error ? err.message : "Docling extraction failed",
      updatedAt: now,
    };
  }
}
