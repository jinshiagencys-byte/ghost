import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { appPath } from "@agent-native/core/client/api-path";
import {
  AlertTriangle,
  Check,
  CheckCheck,
  CheckCircle2,
  Download,
  FileCode,
  FileText,
  Flag,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  formatMoney,
  INVOICE_STATUS_LABELS,
  type InvoiceLineItem,
  type InvoiceRecord,
  type InvoiceStatus,
} from "./types";

const PdfPreview = lazy(() =>
  import("@/components/files/PdfPreview").then((module) => ({
    default: module.PdfPreview,
  })),
);

interface InvoicePreviewWorkspaceProps {
  invoice: InvoiceRecord;
  onUpdated: (invoice: InvoiceRecord) => void;
  onDeleted: (id: string) => void;
}

function parseTaxPercent(taxCode?: string): number {
  if (!taxCode) return 0;
  const m = taxCode.match(/([0-9]+(?:[.,][0-9]+)?)/);
  if (!m?.[1]) return 0;
  const n = Number.parseFloat(m[1].replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

function daysBetween(fromIso?: string, toIso?: string): number | null {
  if (!toIso) return null;
  const start = fromIso ? new Date(fromIso) : new Date();
  const end = new Date(toIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  return Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
}

export function InvoicePreviewWorkspace({
  invoice,
  onUpdated,
  onDeleted,
}: InvoicePreviewWorkspaceProps) {
  const [draft, setDraft] = useState<InvoiceRecord>(invoice);
  const [viewerTab, setViewerTab] = useState<"document" | "ocr">("document");
  const [imageZoom, setImageZoom] = useState(100);
  const [saving, setSaving] = useState(false);
  const [reextracting, setReextracting] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setDraft(invoice);
    setImageZoom(100);
  }, [invoice]);

  const dirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(invoice),
    [draft, invoice],
  );

  const lineNetSum = useMemo(
    () =>
      Number(
        draft.lineItems
          .reduce(
            (sum, item) => sum + (Number(item.netAmount ?? item.total) || 0),
            0,
          )
          .toFixed(2),
      ),
    [draft.lineItems],
  );

  const lineGrossSum = useMemo(
    () =>
      Number(
        draft.lineItems
          .reduce(
            (sum, item) =>
              sum +
              (Number(item.grossAmount ?? item.netAmount ?? item.total) || 0),
            0,
          )
          .toFixed(2),
      ),
    [draft.lineItems],
  );

  const verifiedCount = useMemo(
    () => draft.lineItems.filter((item) => item.verified).length,
    [draft.lineItems],
  );

  const expectedTotal = Number(
    (
      (draft.lineItems.length > 0 ? lineNetSum : draft.subtotal) +
      (Number(draft.taxAmount) || 0)
    ).toFixed(2),
  );
  const totalDelta = Number(
    ((Number(draft.totalAmount) || 0) - expectedTotal).toFixed(2),
  );
  const totalsBalanced = Math.abs(totalDelta) <= 0.05;

  const cashbackPct = Number(draft.cashbackPercent) || 0;
  const computedCashbackAmt =
    Number(draft.cashbackAmount) ||
    (cashbackPct > 0
      ? Number(
          (((Number(draft.totalAmount) || 0) * cashbackPct) / 100).toFixed(2),
        )
      : 0);
  const cashbackNetPayment = Number(
    Math.max(0, (Number(draft.totalAmount) || 0) - computedCashbackAmt).toFixed(
      2,
    ),
  );
  const cashbackDays = daysBetween(draft.issueDate, draft.cashbackDueDate);
  const netDueDays = daysBetween(draft.issueDate, draft.dueDate);

  const isPdf =
    invoice.mimeType.includes("pdf") ||
    invoice.fileName.toLowerCase().endsWith(".pdf");
  const fileUrl = appPath(`/api/invoices/${invoice.id}/file`);
  const statusLabel = INVOICE_STATUS_LABELS[draft.status] ?? "Needs review";

  async function savePatch(patch: Partial<InvoiceRecord>, successMsg?: string) {
    setSaving(true);
    try {
      const res = await fetch(appPath(`/api/invoices/${invoice.id}`), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error("Failed to save invoice changes");
      const data = (await res.json()) as { invoice: InvoiceRecord };
      onUpdated(data.invoice);
      setDraft(data.invoice);
      if (successMsg) toast.success(successMsg);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save invoice");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveAll() {
    await savePatch(
      {
        status: draft.status,
        company: draft.company ?? "",
        invoiceType: draft.invoiceType ?? "Invoice",
        invoiceNumber: draft.invoiceNumber,
        supplierName: draft.supplierName,
        supplierEmail: draft.supplierEmail,
        supplierAddress: draft.supplierAddress,
        vendorBankAccount: draft.vendorBankAccount ?? "",
        poNumber: draft.poNumber,
        issueDate: draft.issueDate,
        dueDate: draft.dueDate,
        paymentTerms: draft.paymentTerms ?? "",
        cashbackPercent: draft.cashbackPercent ?? 0,
        cashbackDueDate: draft.cashbackDueDate ?? "",
        cashbackAmount: draft.cashbackAmount ?? 0,
        currency: draft.currency,
        subtotal: draft.subtotal,
        taxAmount: draft.taxAmount,
        totalAmount: draft.totalAmount,
        lineItems: draft.lineItems,
        notes: draft.notes,
      },
      "Invoice saved",
    );
  }

  async function handleStatusAction(status: InvoiceStatus) {
    setDraft((prev) => ({ ...prev, status }));
    await savePatch(
      { status, lineItems: draft.lineItems },
      `Status set to ${INVOICE_STATUS_LABELS[status]}`,
    );
  }

  async function handleReextract() {
    setReextracting(true);
    try {
      const res = await fetch(appPath(`/api/invoices/${invoice.id}/reextract`), {
        method: "POST",
      });
      if (!res.ok) throw new Error("Re-extraction failed");
      const data = (await res.json()) as { invoice: InvoiceRecord };
      onUpdated(data.invoice);
      setDraft(data.invoice);
      if (data.invoice.status === "failed") {
        toast.error(data.invoice.extractionError || "Docling extraction failed");
      } else {
        toast.success("Docling extraction refreshed");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Re-extraction failed");
    } finally {
      setReextracting(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      const res = await fetch(appPath(`/api/invoices/${invoice.id}`), {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Could not delete invoice");
      toast.success("Invoice deleted");
      onDeleted(invoice.id);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not delete invoice",
      );
    } finally {
      setDeleting(false);
    }
  }

  function updateLineItem(id: string, patch: Partial<InvoiceLineItem>) {
    setDraft((prev) => ({
      ...prev,
      lineItems: prev.lineItems.map((item) => {
        if (item.id !== id) return item;
        const next: InvoiceLineItem = { ...item, ...patch };
        if (patch.quantity !== undefined || patch.unitPrice !== undefined) {
          const net = Number(
            ((Number(next.quantity) || 0) * (Number(next.unitPrice) || 0)).toFixed(
              2,
            ),
          );
          next.netAmount = net;
          next.total = net;
          const pct = parseTaxPercent(next.taxCode);
          next.grossAmount = Number((net * (1 + pct / 100)).toFixed(2));
        } else if (patch.netAmount !== undefined || patch.taxCode !== undefined) {
          const net = Number(next.netAmount ?? next.total) || 0;
          next.total = net;
          const pct = parseTaxPercent(next.taxCode);
          next.grossAmount = Number((net * (1 + pct / 100)).toFixed(2));
        }
        return next;
      }),
    }));
  }

  function verifyAllLines() {
    const allVerified =
      draft.lineItems.length > 0 && draft.lineItems.every((l) => l.verified);
    setDraft((prev) => ({
      ...prev,
      lineItems: prev.lineItems.map((l) => ({ ...l, verified: !allVerified })),
    }));
  }

  function addLineItem() {
    const newItem: InvoiceLineItem = {
      id: `li_${Math.random().toString(36).slice(2, 10)}`,
      orderNo: draft.poNumber || "",
      verified: false,
      description: "",
      glAccount: "",
      costCenter: "",
      quantity: 1,
      unit: "ea",
      unitPrice: 0,
      netAmount: 0,
      taxCode: "0%",
      grossAmount: 0,
      total: 0,
    };
    setDraft((prev) => ({
      ...prev,
      lineItems: [...prev.lineItems, newItem],
    }));
  }

  function removeLineItem(id: string) {
    setDraft((prev) => ({
      ...prev,
      lineItems: prev.lineItems.filter((item) => item.id !== id),
    }));
  }

  function recalculateFromLines() {
    const subtotal = lineNetSum;
    const taxAmount = Number(Math.max(0, lineGrossSum - lineNetSum).toFixed(2));
    const totalAmount = Number(
      (subtotal + (taxAmount || Number(draft.taxAmount) || 0)).toFixed(2),
    );
    setDraft((prev) => ({
      ...prev,
      subtotal,
      ...(taxAmount > 0 ? { taxAmount } : {}),
      totalAmount,
    }));
  }

  function exportCsv() {
    const rows = [
      [
        "Line #",
        "Order No.",
        "Verified",
        "Description",
        "G/L Account",
        "Cost Center",
        "Qty",
        "Unit Price",
        "Net Amount",
        "Tax Code",
        "Gross Amount",
        "Currency",
      ],
      ...draft.lineItems.map((item, idx) => [
        String(idx + 1),
        item.orderNo || draft.poNumber || "",
        item.verified ? "Yes" : "No",
        item.description,
        item.glAccount || "",
        item.costCenter || "",
        String(item.quantity),
        String(item.unitPrice),
        String(item.netAmount ?? item.total),
        item.taxCode || "",
        String(item.grossAmount ?? item.netAmount ?? item.total),
        draft.currency,
      ]),
    ];
    const csv = rows
      .map((r) =>
        r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","),
      )
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${draft.invoiceNumber || "invoice"}-coding.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
      {/* ================================================================
          LEFT PANE (58%): STRUCTURED INVOICE CODING & VERIFICATION
         ================================================================ */}
      <section className="flex min-h-0 flex-1 flex-col overflow-hidden border-b border-[var(--sim-border)] bg-[var(--sim-bg)] lg:w-[58%] lg:flex-none lg:border-b-0 lg:border-r">
        {/* Top Action Bar */}
        <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-[var(--sim-border)] bg-[var(--sim-surface-1)] px-4">
          <div className="flex min-w-0 items-center gap-3 text-xs text-[var(--sim-text-secondary)]">
            <span className="font-medium text-[var(--sim-text-primary)]">
              {statusLabel}
            </span>
            <span className="text-[var(--sim-text-muted)]">·</span>
            <span className="text-[var(--sim-text-muted)]">
              {verifiedCount}/{draft.lineItems.length} lines verified
            </span>
            {invoice.confidence?.meanScore != null && (
              <>
                <span className="hidden text-[var(--sim-text-muted)] sm:inline">
                  ·
                </span>
                <span className="hidden text-[var(--sim-text-muted)] sm:inline">
                  OCR {Math.round(invoice.confidence.meanScore * 100)}%
                </span>
              </>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleStatusAction("flagged")}
              className="inline-flex h-7 items-center gap-1.5 rounded-[7px] border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-2.5 text-[12px] font-medium text-[var(--sim-text-secondary)] transition-colors hover:bg-[var(--sim-surface-hover)] hover:text-[var(--sim-text-error)] disabled:opacity-50"
            >
              <Flag className="size-3.5" />
              <span>Flag</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleStatusAction("approved")}
              className="inline-flex h-7 items-center gap-1.5 rounded-[7px] border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-2.5 text-[12px] font-medium text-[var(--sim-text-primary)] transition-colors hover:bg-[var(--sim-surface-hover)] disabled:opacity-50"
            >
              <Check className="size-3.5" />
              <span>Approve</span>
            </button>
            <button
              type="button"
              disabled={saving || !dirty}
              onClick={() => void handleSaveAll()}
              className="inline-flex h-7 items-center gap-1.5 rounded-[7px] bg-[var(--sim-surface-inverted)] px-2.5 text-[12px] font-medium text-[var(--sim-text-inverse)] transition-colors hover:bg-[var(--sim-surface-inverted-hover)] disabled:opacity-40 dark:bg-[#ececec] dark:text-[#141414] dark:hover:bg-white"
            >
              {saving ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Check className="size-3.5" />
              )}
              <span>{saving ? "Saving…" : dirty ? "Save" : "Saved"}</span>
            </button>
          </div>
        </div>

        {/* Scrollable ERP Coding Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          {/* 2-Column Compact ERP Header Grid */}
          <div className="grid grid-cols-1 gap-x-6 gap-y-2 rounded-lg border border-[var(--sim-border)] bg-[var(--sim-surface-1)] p-3.5 xl:grid-cols-2">
            {/* Left Column */}
            <div className="space-y-1.5">
              <InlineField
                label="Company"
                value={draft.company ?? ""}
                placeholder="Buyer / Legal entity"
                onChange={(v) => setDraft((p) => ({ ...p, company: v }))}
              />
              <InlineField
                label="Vendor"
                value={draft.supplierName}
                placeholder="Supplier name"
                onChange={(v) => setDraft((p) => ({ ...p, supplierName: v }))}
              />
              <InlineField
                label="Net amount"
                type="number"
                prefix={draft.currency}
                value={String(draft.subtotal)}
                onChange={(v) =>
                  setDraft((p) => ({ ...p, subtotal: Number(v) || 0 }))
                }
              />
              <InlineField
                label="VAT / Tax"
                type="number"
                prefix={draft.currency}
                value={String(draft.taxAmount)}
                onChange={(v) =>
                  setDraft((p) => ({ ...p, taxAmount: Number(v) || 0 }))
                }
              />
              <InlineField
                label="Gross amount"
                type="number"
                prefix={draft.currency}
                bold
                value={String(draft.totalAmount)}
                onChange={(v) =>
                  setDraft((p) => ({ ...p, totalAmount: Number(v) || 0 }))
                }
              />
              <InlineField
                label="Payment terms"
                value={draft.paymentTerms ?? ""}
                placeholder="e.g. 7 days 2.5% discount, 30 days net"
                onChange={(v) => setDraft((p) => ({ ...p, paymentTerms: v }))}
              />
              <InlineField
                label="Text / Notes"
                value={draft.notes}
                placeholder="Posting text or memo"
                onChange={(v) => setDraft((p) => ({ ...p, notes: v }))}
              />
            </div>

            {/* Right Column */}
            <div className="space-y-1.5">
              <InlineSelect
                label="Invoice type"
                value={draft.invoiceType ?? "Invoice"}
                options={[
                  { value: "Invoice", label: "Invoice" },
                  { value: "Credit Note", label: "Credit Note" },
                  { value: "Proforma", label: "Proforma" },
                ]}
                onChange={(v) => setDraft((p) => ({ ...p, invoiceType: v }))}
              />
              <InlineField
                label="Purchase Orders"
                value={draft.poNumber}
                placeholder="PO-2026-001"
                onChange={(v) => setDraft((p) => ({ ...p, poNumber: v }))}
              />
              <InlineSelect
                label="Currency"
                value={draft.currency}
                options={[
                  { value: "EUR", label: "EUR | Euro" },
                  { value: "USD", label: "USD | US Dollar" },
                  { value: "GBP", label: "GBP | British Pound" },
                  { value: "CAD", label: "CAD | Canadian Dollar" },
                ]}
                onChange={(v) => setDraft((p) => ({ ...p, currency: v }))}
              />
              <InlineField
                label="Invoice date"
                type="date"
                value={draft.issueDate}
                onChange={(v) => setDraft((p) => ({ ...p, issueDate: v }))}
              />
              <InlineField
                label="External inv. no."
                value={draft.invoiceNumber}
                placeholder="INV-0001"
                onChange={(v) => setDraft((p) => ({ ...p, invoiceNumber: v }))}
              />
              <InlineField
                label="Vendor bank"
                value={draft.vendorBankAccount ?? ""}
                placeholder="IBAN / Account"
                onChange={(v) =>
                  setDraft((p) => ({ ...p, vendorBankAccount: v }))
                }
              />
              <InlineField
                label="Due date"
                type="date"
                value={draft.dueDate}
                onChange={(v) => setDraft((p) => ({ ...p, dueDate: v }))}
              />
            </div>
          </div>

          {/* Payment Schedule & Reconciliation Card */}
          <div className="overflow-hidden rounded-lg border border-[var(--sim-border)] bg-[var(--sim-surface-1)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sim-border)] px-3 py-2 text-xs">
              {cashbackPct > 0 || computedCashbackAmt > 0 ? (
                <>
                  <span className="font-medium text-[var(--sim-text-primary)]">
                    Cashback due
                    {cashbackDays != null ? ` in ${cashbackDays} days` : ""} (
                    {formatMoney(computedCashbackAmt, draft.currency)})
                  </span>
                  <span className="text-[11px] text-[var(--sim-text-muted)]">
                    {cashbackPct}% early payment discount
                  </span>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-1.5 text-[var(--sim-text-secondary)]">
                    {totalsBalanced ? (
                      <CheckCircle2 className="size-3.5 shrink-0 text-[var(--sim-text-icon)]" />
                    ) : (
                      <AlertTriangle className="size-3.5 shrink-0 text-[var(--sim-text-error)]" />
                    )}
                    <span>
                      {totalsBalanced
                        ? `Totals reconciled (${formatMoney(draft.totalAmount, draft.currency)})`
                        : `Lines + VAT (${formatMoney(expectedTotal, draft.currency)}) differs from Gross (${formatMoney(draft.totalAmount, draft.currency)}) by ${formatMoney(Math.abs(totalDelta), draft.currency)}`}
                    </span>
                  </div>
                  {!totalsBalanced && draft.lineItems.length > 0 && (
                    <button
                      type="button"
                      onClick={recalculateFromLines}
                      className="rounded-[6px] border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-2 py-0.5 text-[11px] font-medium text-[var(--sim-text-primary)] hover:bg-[var(--sim-surface-hover)]"
                    >
                      Sync from lines
                    </button>
                  )}
                </>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--sim-border)] text-[11px] text-[var(--sim-text-muted)]">
                    <th className="px-3 py-1.5 font-medium">Type</th>
                    <th className="px-3 py-1.5 font-medium">Days</th>
                    <th className="px-3 py-1.5 font-medium">Due date</th>
                    <th className="px-3 py-1.5 text-right font-medium">
                      Payment amount
                    </th>
                    <th className="px-3 py-1.5 text-right font-medium">
                      Cashback %
                    </th>
                    <th className="px-3 py-1.5 text-right font-medium">
                      Cashback
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--sim-border)]/50 tabular-nums">
                  <tr>
                    <td className="px-3 py-1.5 text-[var(--sim-text-secondary)]">
                      Cashback due
                    </td>
                    <td className="px-3 py-1.5 text-[var(--sim-text-secondary)]">
                      {cashbackDays ?? "—"}
                    </td>
                    <td className="px-3 py-1.5">
                      <input
                        type="date"
                        value={draft.cashbackDueDate ?? ""}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            cashbackDueDate: e.target.value,
                          }))
                        }
                        className="bg-transparent text-xs text-[var(--sim-text-primary)] outline-none"
                      />
                    </td>
                    <td className="px-3 py-1.5 text-right font-medium text-[var(--sim-text-primary)]">
                      {formatMoney(cashbackNetPayment, draft.currency)}
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <input
                        type="number"
                        step="0.1"
                        value={draft.cashbackPercent ?? 0}
                        onChange={(e) => {
                          const pct = Number(e.target.value) || 0;
                          setDraft((p) => ({
                            ...p,
                            cashbackPercent: pct,
                            cashbackAmount: Number(
                              (
                                ((Number(p.totalAmount) || 0) * pct) /
                                100
                              ).toFixed(2),
                            ),
                          }));
                        }}
                        className="w-14 rounded border border-transparent bg-transparent px-1 text-right text-xs text-[var(--sim-text-primary)] outline-none focus:border-[var(--sim-border)]"
                      />
                    </td>
                    <td className="px-3 py-1.5 text-right text-[var(--sim-text-secondary)]">
                      {formatMoney(computedCashbackAmt, draft.currency)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3 py-1.5 text-[var(--sim-text-secondary)]">
                      Net due
                    </td>
                    <td className="px-3 py-1.5 text-[var(--sim-text-secondary)]">
                      {netDueDays ?? "—"}
                    </td>
                    <td className="px-3 py-1.5 text-[var(--sim-text-primary)]">
                      {draft.dueDate || "—"}
                    </td>
                    <td className="px-3 py-1.5 text-right font-medium text-[var(--sim-text-primary)]">
                      {formatMoney(draft.totalAmount, draft.currency)}
                    </td>
                    <td className="px-3 py-1.5 text-right text-[var(--sim-text-muted)]">
                      —
                    </td>
                    <td className="px-3 py-1.5 text-right text-[var(--sim-text-muted)]">
                      —
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Line-Item Accounting & Verification Grid */}
          <div className="overflow-hidden rounded-lg border border-[var(--sim-border)] bg-[var(--sim-surface-1)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sim-border)] px-3 py-2">
              <h3 className="text-xs font-medium text-[var(--sim-text-primary)]">
                Line Items & Verification ({draft.lineItems.length})
              </h3>
              <div className="flex flex-wrap items-center gap-1.5">
                {draft.lineItems.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={verifyAllLines}
                      className="inline-flex h-6 items-center gap-1 rounded-[6px] border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-2 text-[11px] font-medium text-[var(--sim-text-secondary)] hover:bg-[var(--sim-surface-hover)] hover:text-[var(--sim-text-primary)]"
                    >
                      <CheckCheck className="size-3.5" />
                      <span>Verify all</span>
                    </button>
                    <button
                      type="button"
                      onClick={recalculateFromLines}
                      className="inline-flex h-6 items-center gap-1 rounded-[6px] border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-2 text-[11px] font-medium text-[var(--sim-text-secondary)] hover:bg-[var(--sim-surface-hover)] hover:text-[var(--sim-text-primary)]"
                    >
                      <RefreshCw className="size-3" />
                      <span>Sync totals</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={addLineItem}
                  className="inline-flex h-6 items-center gap-1 rounded-[6px] border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-2 text-[11px] font-medium text-[var(--sim-text-primary)] hover:bg-[var(--sim-surface-hover)]"
                >
                  <Plus className="size-3" />
                  <span>Add line</span>
                </button>
              </div>
            </div>

            {draft.lineItems.length === 0 ? (
              <div className="p-5 text-center text-xs text-[var(--sim-text-muted)]">
                No line items extracted yet. Click <strong>Add line</strong> or
                inspect the <strong>Docling OCR</strong> tab.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--sim-border)] bg-[var(--sim-bg)]/50 text-[11px] text-[var(--sim-text-muted)]">
                      <th className="w-8 px-2 py-2 text-center font-medium">#</th>
                      <th className="w-24 px-2 py-2 font-medium">Order no.</th>
                      <th className="w-16 px-2 py-2 text-center font-medium">
                        Verified
                      </th>
                      <th className="px-2 py-2 font-medium">Description</th>
                      <th className="w-28 px-2 py-2 font-medium">G/L acct</th>
                      <th className="w-24 px-2 py-2 font-medium">
                        Cost center
                      </th>
                      <th className="w-14 px-2 py-2 text-right font-medium">
                        Qty
                      </th>
                      <th className="w-20 px-2 py-2 text-right font-medium">
                        Unit
                      </th>
                      <th className="w-24 px-2 py-2 text-right font-medium">
                        Net amount
                      </th>
                      <th className="w-16 px-2 py-2 font-medium">Tax</th>
                      <th className="w-24 px-2 py-2 text-right font-medium">
                        Gross amount
                      </th>
                      <th className="w-8 px-1 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--sim-border)]/50 tabular-nums">
                    {draft.lineItems.map((item, idx) => (
                      <tr
                        key={item.id}
                        className="hover:bg-[var(--sim-surface-hover)]"
                      >
                        <td className="px-2 py-1.5 text-center text-[11px] text-[var(--sim-text-muted)]">
                          {idx + 1}
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            value={item.orderNo ?? draft.poNumber ?? ""}
                            onChange={(e) =>
                              updateLineItem(item.id, {
                                orderNo: e.target.value,
                              })
                            }
                            placeholder="PO-..."
                            className="w-full bg-transparent text-xs text-[var(--sim-text-secondary)] outline-none"
                          />
                        </td>
                        <td className="px-2 py-1.5 text-center">
                          <input
                            type="checkbox"
                            checked={Boolean(item.verified)}
                            onChange={(e) =>
                              updateLineItem(item.id, {
                                verified: e.target.checked,
                              })
                            }
                            className="size-3.5 cursor-pointer rounded border-[var(--sim-border)] accent-[var(--sim-brand-secondary)]"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            value={item.description}
                            onChange={(e) =>
                              updateLineItem(item.id, {
                                description: e.target.value,
                              })
                            }
                            placeholder="Item description"
                            className="w-full bg-transparent text-xs text-[var(--sim-text-primary)] outline-none"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            value={item.glAccount ?? ""}
                            onChange={(e) =>
                              updateLineItem(item.id, {
                                glAccount: e.target.value,
                              })
                            }
                            placeholder="0500"
                            className="w-full bg-transparent text-xs text-[var(--sim-text-secondary)] outline-none"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            value={item.costCenter ?? ""}
                            onChange={(e) =>
                              updateLineItem(item.id, {
                                costCenter: e.target.value,
                              })
                            }
                            placeholder="1000"
                            className="w-full bg-transparent text-xs text-[var(--sim-text-secondary)] outline-none"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="number"
                            step="any"
                            value={item.quantity}
                            onChange={(e) =>
                              updateLineItem(item.id, {
                                quantity: Number(e.target.value) || 0,
                              })
                            }
                            className="w-full bg-transparent text-right text-xs text-[var(--sim-text-primary)] outline-none"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="number"
                            step="0.01"
                            value={item.unitPrice}
                            onChange={(e) =>
                              updateLineItem(item.id, {
                                unitPrice: Number(e.target.value) || 0,
                              })
                            }
                            className="w-full bg-transparent text-right text-xs text-[var(--sim-text-primary)] outline-none"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="number"
                            step="0.01"
                            value={item.netAmount ?? item.total}
                            onChange={(e) =>
                              updateLineItem(item.id, {
                                netAmount: Number(e.target.value) || 0,
                              })
                            }
                            className="w-full bg-transparent text-right text-xs font-medium text-[var(--sim-text-primary)] outline-none"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            value={item.taxCode ?? ""}
                            onChange={(e) =>
                              updateLineItem(item.id, {
                                taxCode: e.target.value,
                              })
                            }
                            placeholder="19%"
                            className="w-full bg-transparent text-xs text-[var(--sim-text-secondary)] outline-none"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="number"
                            step="0.01"
                            value={
                              item.grossAmount ?? item.netAmount ?? item.total
                            }
                            onChange={(e) =>
                              updateLineItem(item.id, {
                                grossAmount: Number(e.target.value) || 0,
                              })
                            }
                            className="w-full bg-transparent text-right text-xs font-medium text-[var(--sim-text-primary)] outline-none"
                          />
                        </td>
                        <td className="px-1 py-1.5 text-center">
                          <button
                            type="button"
                            onClick={() => removeLineItem(item.id)}
                            className="rounded p-1 text-[var(--sim-text-muted)] hover:text-[var(--sim-text-error)]"
                            title="Remove line item"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-[var(--sim-border)] bg-[var(--sim-bg)]/60 font-semibold tabular-nums">
                      <td className="px-2 py-2 text-center text-[var(--sim-text-muted)]">
                        Σ
                      </td>
                      <td
                        colSpan={7}
                        className="px-2 py-2 text-[11px] text-[var(--sim-text-muted)]"
                      >
                        {verifiedCount}/{draft.lineItems.length} verified
                      </td>
                      <td className="px-2 py-2 text-right text-xs text-[var(--sim-text-primary)]">
                        {formatMoney(lineNetSum, draft.currency)}
                      </td>
                      <td />
                      <td className="px-2 py-2 text-right text-xs text-[var(--sim-text-primary)]">
                        {formatMoney(lineGrossSum, draft.currency)}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex h-7 items-center gap-1.5 rounded-[7px] border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-2.5 text-[12.5px] font-medium text-[var(--sim-text-primary)] hover:bg-[var(--sim-surface-hover)]"
            >
              <Download className="size-3.5" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleDelete()}
              className="inline-flex h-7 items-center gap-1.5 rounded-[7px] border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-2.5 text-[12.5px] font-medium text-[var(--sim-text-error)] hover:bg-[var(--sim-surface-hover)] disabled:opacity-50"
            >
              <Trash2 className="size-3.5" />
              <span>{deleting ? "Deleting…" : "Delete"}</span>
            </button>
          </div>
        </div>
      </section>

      {/* ================================================================
          RIGHT PANE (42%): LIVE PDF / DOCUMENT VIEWER + DOCLING OCR
         ================================================================ */}
      <section className="flex min-h-[340px] flex-1 flex-col bg-[var(--sim-bg)] lg:w-[42%] lg:min-h-0 lg:flex-none">
        <div className="flex h-10 shrink-0 items-center justify-between border-b border-[var(--sim-border)] bg-[var(--sim-surface-1)] px-3">
          <div className="flex items-center gap-1 rounded-[7px] border border-[var(--sim-border)] bg-[var(--sim-bg)] p-0.5">
            <button
              type="button"
              onClick={() => setViewerTab("document")}
              className={cn(
                "flex items-center gap-1.5 rounded-[5px] px-2 py-0.5 text-[11px] font-medium transition-colors",
                viewerTab === "document"
                  ? "bg-[var(--sim-surface-2)] text-[var(--sim-text-primary)]"
                  : "text-[var(--sim-text-muted)] hover:text-[var(--sim-text-primary)]",
              )}
            >
              <FileText className="size-3.5" />
              <span>Document</span>
            </button>
            <button
              type="button"
              onClick={() => setViewerTab("ocr")}
              className={cn(
                "flex items-center gap-1.5 rounded-[5px] px-2 py-0.5 text-[11px] font-medium transition-colors",
                viewerTab === "ocr"
                  ? "bg-[var(--sim-surface-2)] text-[var(--sim-text-primary)]"
                  : "text-[var(--sim-text-muted)] hover:text-[var(--sim-text-primary)]",
              )}
            >
              <FileCode className="size-3.5" />
              <span>Docling OCR</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {viewerTab === "document" && !isPdf && (
              <>
                <button
                  type="button"
                  onClick={() => setImageZoom((z) => Math.max(50, z - 25))}
                  className="flex size-6 items-center justify-center rounded-[6px] border border-[var(--sim-border)] text-[var(--sim-text-secondary)] hover:bg-[var(--sim-surface-hover)]"
                  title="Zoom out"
                >
                  <ZoomOut className="size-3.5" />
                </button>
                <span className="w-10 text-center text-[11px] text-[var(--sim-text-muted)]">
                  {imageZoom}%
                </span>
                <button
                  type="button"
                  onClick={() => setImageZoom((z) => Math.min(200, z + 25))}
                  className="flex size-6 items-center justify-center rounded-[6px] border border-[var(--sim-border)] text-[var(--sim-text-secondary)] hover:bg-[var(--sim-surface-hover)]"
                  title="Zoom in"
                >
                  <ZoomIn className="size-3.5" />
                </button>
              </>
            )}
            <button
              type="button"
              disabled={reextracting}
              onClick={() => void handleReextract()}
              className="inline-flex h-6 items-center gap-1 rounded-[6px] border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-2 text-[11px] font-medium text-[var(--sim-text-secondary)] hover:bg-[var(--sim-surface-hover)] hover:text-[var(--sim-text-primary)] disabled:opacity-50"
              title="Re-run Docling extraction"
            >
              <RefreshCw
                className={cn("size-3", reextracting && "animate-spin")}
              />
              <span>{reextracting ? "Extracting…" : "Re-extract"}</span>
            </button>
            <a
              href={fileUrl}
              download={invoice.fileName}
              className="inline-flex h-6 items-center gap-1 rounded-[6px] border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-2 text-[11px] font-medium text-[var(--sim-text-secondary)] hover:bg-[var(--sim-surface-hover)] hover:text-[var(--sim-text-primary)]"
            >
              <Download className="size-3" />
              <span>File</span>
            </a>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
          {viewerTab === "document" ? (
            isPdf ? (
              <div className="h-full min-h-[420px] p-2">
                <Suspense
                  fallback={
                    <div className="flex h-64 items-center justify-center gap-2 text-xs text-[var(--sim-text-muted)]">
                      <Loader2 className="size-4 animate-spin" />
                      <span>Loading PDF viewer…</span>
                    </div>
                  }
                >
                  <PdfPreview srcUrl={fileUrl} />
                </Suspense>
              </div>
            ) : (
              <div className="flex min-h-full items-start justify-center p-4">
                <img
                  src={fileUrl}
                  alt={invoice.fileName}
                  style={{ width: `${imageZoom}%` }}
                  className="max-w-none rounded-lg border border-[var(--sim-border)] shadow-lg"
                />
              </div>
            )
          ) : (
            <div className="flex flex-col gap-3 p-4">
              {invoice.confidence && (
                <div className="grid grid-cols-2 gap-2">
                  <MetricCard
                    label="Mean Confidence"
                    value={
                      invoice.confidence.meanScore !== null
                        ? `${Math.round(invoice.confidence.meanScore * 100)}% (${invoice.confidence.meanGrade ?? "n/a"})`
                        : "—"
                    }
                  />
                  <MetricCard
                    label="Processing Time"
                    value={
                      invoice.processingTimeMs != null
                        ? `${(invoice.processingTimeMs / 1000).toFixed(2)}s`
                        : "—"
                    }
                  />
                  <MetricCard
                    label="Parse Score"
                    value={
                      invoice.confidence.parseScore !== null
                        ? `${Math.round(invoice.confidence.parseScore * 100)}%`
                        : "—"
                    }
                  />
                  <MetricCard
                    label="Layout Score"
                    value={
                      invoice.confidence.layoutScore !== null
                        ? `${Math.round(invoice.confidence.layoutScore * 100)}%`
                        : "—"
                    }
                  />
                </div>
              )}

              {invoice.extractionError && (
                <div className="rounded-lg border border-[var(--sim-border)] bg-[var(--sim-surface-1)] p-3 text-xs text-[var(--sim-text-error)]">
                  {invoice.extractionError}
                </div>
              )}

              <pre className="whitespace-pre-wrap rounded-lg border border-[var(--sim-border)] bg-[var(--sim-surface-1)] p-4 font-mono text-xs leading-relaxed text-[var(--sim-text-secondary)]">
                {invoice.extractedMarkdown || "No OCR markdown captured yet."}
              </pre>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function InlineField({
  label,
  value,
  placeholder,
  type = "text",
  prefix,
  bold,
  onChange,
}: {
  label: string;
  value: string;
  placeholder?: string;
  type?: string;
  prefix?: string;
  bold?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="grid grid-cols-[120px_1fr] items-center gap-2">
      <label className="truncate text-[11px] font-medium text-[var(--sim-text-muted)]">
        {label}
      </label>
      <div className="flex h-7 items-center rounded-[6px] border border-[var(--sim-border)] bg-[var(--sim-bg)] px-2 focus-within:border-[var(--sim-text-muted)]">
        {prefix && (
          <span className="mr-1.5 text-[11px] text-[var(--sim-text-muted)]">
            {prefix}
          </span>
        )}
        <input
          type={type}
          step={type === "number" ? "0.01" : undefined}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          className={cn(
            "w-full bg-transparent text-xs text-[var(--sim-text-primary)] placeholder:text-[var(--sim-text-muted)] outline-none tabular-nums",
            bold && "font-semibold",
          )}
        />
      </div>
    </div>
  );
}

function InlineSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
}) {
  return (
    <div className="grid grid-cols-[120px_1fr] items-center gap-2">
      <label className="truncate text-[11px] font-medium text-[var(--sim-text-muted)]">
        {label}
      </label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-7 w-full rounded-[6px] border border-[var(--sim-border)] bg-[var(--sim-bg)] px-2 text-xs text-[var(--sim-text-primary)] outline-none focus:border-[var(--sim-text-muted)]"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[var(--sim-border)] bg-[var(--sim-surface-1)] px-3 py-2">
      <div className="text-[10px] uppercase tracking-wide text-[var(--sim-text-muted)]">
        {label}
      </div>
      <div className="mt-0.5 text-xs font-medium text-[var(--sim-text-primary)]">
        {value}
      </div>
    </div>
  );
}
