import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { appPath } from "@agent-native/core/client/api-path";
import { useSetPageTitle } from "@agent-native/toolkit/app-shell";
import { AgentToggleButton } from "@agent-native/toolkit/app/chat";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Calendar,
  Check,
  DollarSign,
  Download,
  FileText,
  ListFilter,
  Loader2,
  MoreHorizontal,
  Receipt,
  RefreshCw,
  Search,
  Trash2,
  Type,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { InvoicePreviewWorkspace } from "@/components/invoices/InvoicePreviewWorkspace";
import {
  formatMoney,
  INVOICE_STATUS_LABELS,
  type InvoiceRecord,
  type InvoiceStatus,
} from "@/components/invoices/types";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export function meta() {
  return [{ title: "Invoices — GHOST" }];
}

type SortColumn = "name" | "vendor" | "amount" | "status" | "date";
type SortDirection = "asc" | "desc";

const STATUS_OPTIONS: Array<{ value: InvoiceStatus; label: string }> = [
  { value: "needs_review", label: "Needs review" },
  { value: "approved", label: "Approved" },
  { value: "paid", label: "Paid" },
  { value: "flagged", label: "Flagged" },
  { value: "failed", label: "Failed" },
];

const SORT_OPTIONS: Array<{
  id: SortColumn;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "name", label: "Invoice #", icon: Type },
  { id: "vendor", label: "Vendor", icon: FileText },
  { id: "amount", label: "Amount", icon: DollarSign },
  { id: "date", label: "Date", icon: Calendar },
];

function formatRelativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 60_000) return "Just now";
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

function SimChip({
  children,
  variant = "default",
  disabled = false,
  onClick,
  className,
}: {
  children: React.ReactNode;
  variant?: "default" | "primary" | "destructive";
  disabled?: boolean;
  onClick?: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[7px] border px-2.5 text-[12.5px] font-medium transition-colors disabled:pointer-events-none disabled:opacity-50",
        variant === "primary"
          ? "border-transparent bg-[var(--sim-surface-inverted)] text-[var(--sim-text-inverse)] hover:bg-[var(--sim-surface-inverted-hover)] dark:bg-[#ececec] dark:text-[#141414] dark:hover:bg-white"
          : variant === "destructive"
            ? "border-[var(--sim-border)] bg-[var(--sim-surface-2)] text-[var(--sim-text-error)] hover:bg-[var(--sim-surface-hover)]"
            : "border-[var(--sim-border)] bg-[var(--sim-surface-2)] text-[var(--sim-text-primary)] hover:bg-[var(--sim-surface-hover)]",
        className,
      )}
    >
      {children}
    </button>
  );
}

export default function InvoicesPage() {
  useSetPageTitle("Invoices");
  const [searchParams, setSearchParams] = useSearchParams();
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<InvoiceStatus[]>([]);
  const [sortColumn, setSortColumn] = useState<SortColumn | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedInvoiceId = searchParams.get("id");

  const fetchInvoices = useCallback(async () => {
    try {
      const res = await fetch(appPath("/api/invoices"));
      if (!res.ok) throw new Error("Could not fetch invoices");
      const data = (await res.json()) as { invoices: InvoiceRecord[] };
      setInvoices(data.invoices ?? []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load invoices");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchInvoices();
  }, [fetchInvoices]);

  const selectedInvoice = useMemo(() => {
    if (!selectedInvoiceId) return null;
    return invoices.find((inv) => inv.id === selectedInvoiceId) ?? null;
  }, [invoices, selectedInvoiceId]);

  const filteredAndSortedInvoices = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = invoices.filter((inv) => {
      if (statusFilter.length > 0 && !statusFilter.includes(inv.status)) {
        return false;
      }
      if (!q) return true;
      return (
        inv.fileName.toLowerCase().includes(q) ||
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.supplierName.toLowerCase().includes(q) ||
        inv.poNumber.toLowerCase().includes(q)
      );
    });

    if (!sortColumn) return list;

    return [...list].sort((a, b) => {
      let cmp = 0;
      switch (sortColumn) {
        case "name":
          cmp = (a.invoiceNumber || a.fileName).localeCompare(
            b.invoiceNumber || b.fileName,
          );
          break;
        case "vendor":
          cmp = (a.supplierName || "").localeCompare(b.supplierName || "");
          break;
        case "amount":
          cmp = (a.totalAmount || 0) - (b.totalAmount || 0);
          break;
        case "status":
          cmp = a.status.localeCompare(b.status);
          break;
        case "date":
          cmp =
            new Date(a.issueDate || a.createdAt).getTime() -
            new Date(b.issueDate || b.createdAt).getTime();
          break;
      }
      return sortDirection === "asc" ? cmp : -cmp;
    });
  }, [invoices, searchTerm, statusFilter, sortColumn, sortDirection]);

  const hasActiveFilters = searchTerm.trim().length > 0 || statusFilter.length > 0;
  const isAllSelected =
    filteredAndSortedInvoices.length > 0 &&
    filteredAndSortedInvoices.every((inv) => selectedIds.has(inv.id));

  function openInvoice(id: string) {
    setSearchParams({ id });
  }

  function backToList() {
    setSearchParams({});
  }

  function toggleSelectAll(checked: boolean) {
    if (checked) {
      setSelectedIds(new Set(filteredAndSortedInvoices.map((inv) => inv.id)));
    } else {
      setSelectedIds(new Set());
    }
  }

  function toggleSelectRow(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleUploadFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setUploadingCount((c) => c + files.length);

    for (const file of files) {
      try {
        const form = new FormData();
        form.append("file", file);
        const res = await fetch(appPath("/api/invoices/upload"), {
          method: "POST",
          body: form,
        });
        if (!res.ok) {
          const err = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(err.error || `Failed to upload ${file.name}`);
        }
        const data = (await res.json()) as { invoice: InvoiceRecord };
        setInvoices((prev) => [
          data.invoice,
          ...prev.filter((item) => item.id !== data.invoice.id),
        ]);
        if (data.invoice.status === "failed") {
          toast.error(
            `${file.name} uploaded, extraction failed: ${data.invoice.extractionError || "Unknown error"}`,
          );
        } else {
          toast.success(`${file.name} extracted and added to Invoices`);
        }
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : `Upload failed: ${file.name}`,
        );
      } finally {
        setUploadingCount((c) => Math.max(0, c - 1));
      }
    }
  }

  async function handleDeleteOne(id: string) {
    try {
      const res = await fetch(appPath(`/api/invoices/${id}`), {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Could not delete invoice");
      setInvoices((prev) => prev.filter((inv) => inv.id !== id));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      if (selectedInvoiceId === id) backToList();
      toast.success("Invoice deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  }

  async function handleBulkDelete() {
    const ids = Array.from(selectedIds);
    for (const id of ids) {
      await handleDeleteOne(id);
    }
    setSelectedIds(new Set());
  }

  async function handleReextractRow(id: string) {
    try {
      const res = await fetch(appPath(`/api/invoices/${id}/reextract`), {
        method: "POST",
      });
      if (!res.ok) throw new Error("Re-extraction failed");
      const data = (await res.json()) as { invoice: InvoiceRecord };
      setInvoices((prev) =>
        prev.map((inv) => (inv.id === data.invoice.id ? data.invoice : inv)),
      );
      toast.success("Docling extraction refreshed");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Re-extraction failed");
    }
  }

  return (
    <div
      className="sim-scope relative flex h-full w-full flex-col overflow-hidden bg-[var(--sim-bg)] text-[var(--sim-text-primary)]"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsDragging(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        void handleUploadFiles(e.dataTransfer.files);
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,image/png,image/jpeg,image/webp"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleUploadFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {isDragging && (
        <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[1px]">
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-[var(--sim-text-primary)] bg-[var(--sim-surface-2)] px-8 py-6 text-center shadow-xl">
            <Upload className="size-7 text-[var(--sim-text-primary)]" />
            <p className="text-sm font-medium">
              Drop invoices to extract with IBM Docling
            </p>
            <p className="text-xs text-[var(--sim-text-muted)]">
              Supports PDF, PNG, JPG, WEBP
            </p>
          </div>
        </div>
      )}

      {/* ============================================================
          RESOURCE HEADER (48px Sim.ai canonical header)
         ============================================================ */}
      <header className="relative flex min-h-[48px] shrink-0 items-center justify-between gap-3 border-b border-[var(--sim-border)] bg-[var(--sim-bg)] px-4">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
          <button
            type="button"
            onClick={backToList}
            className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[7px] px-2 text-[13px] font-medium text-[var(--sim-text-body)] transition-colors hover:bg-[var(--sim-surface-hover)] hover:text-[var(--sim-text-primary)]"
          >
            <Receipt className="size-3.5 text-[var(--sim-text-icon)]" />
            <span>Invoices</span>
          </button>

          {selectedInvoice && (
            <span className="flex items-center gap-1.5 overflow-hidden">
              <span className="select-none text-sm text-[var(--sim-text-icon)]">
                /
              </span>
              <span className="truncate px-1 text-[13px] font-medium text-[var(--sim-text-primary)]">
                {selectedInvoice.invoiceNumber || selectedInvoice.fileName}
              </span>
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <SimChip
            variant="primary"
            disabled={uploadingCount > 0}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploadingCount > 0 ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Upload className="size-3.5" />
            )}
            <span>
              {uploadingCount > 0
                ? `Extracting (${uploadingCount})…`
                : "Upload invoice"}
            </span>
          </SimChip>
          <AgentToggleButton className="hidden size-7 rounded-[7px] text-[var(--sim-text-icon)] hover:bg-[var(--sim-surface-hover)] hover:text-[var(--sim-text-primary)] md:inline-flex" />
        </div>
      </header>

      {/* ============================================================
          BODY: DETAIL SPLIT-PREVIEW OR RESOURCE LIST TABLE
         ============================================================ */}
      {selectedInvoiceId ? (
        loading ? (
          <div className="flex flex-1 items-center justify-center text-[13px] text-[var(--sim-text-muted)]">
            Loading invoice…
          </div>
        ) : !selectedInvoice ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
            <p className="text-[13px] text-[var(--sim-text-muted)]">
              Invoice not found.
            </p>
            <SimChip onClick={backToList}>Back to Invoices</SimChip>
          </div>
        ) : (
          <InvoicePreviewWorkspace
            invoice={selectedInvoice}
            onUpdated={(updated) =>
              setInvoices((prev) =>
                prev.map((inv) => (inv.id === updated.id ? updated : inv)),
              )
            }
            onDeleted={(deletedId) => {
              setInvoices((prev) => prev.filter((inv) => inv.id !== deletedId));
              backToList();
            }}
          />
        )
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {/* ResourceOptions Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sim-border)] bg-[var(--sim-bg)] px-4 py-2">
            <div className="flex h-7 w-full max-w-[280px] items-center gap-2 rounded-[7px] border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-2.5 focus-within:border-[var(--sim-text-muted)]">
              <Search className="size-[13.5px] shrink-0 text-[var(--sim-text-muted)]" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search invoices..."
                className="w-full bg-transparent text-[13px] text-[var(--sim-text-primary)] outline-none placeholder:text-[var(--sim-text-muted)]"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm("")}
                  className="text-[var(--sim-text-muted)] hover:text-[var(--sim-text-primary)]"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {selectedIds.size > 0 && (
                <SimChip
                  variant="destructive"
                  onClick={() => void handleBulkDelete()}
                >
                  <Trash2 className="size-3.5" />
                  <span>Delete ({selectedIds.size})</span>
                </SimChip>
              )}

              {/* Filter Dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className={cn(
                      "inline-flex h-7 items-center gap-1.5 rounded-[7px] border px-2.5 text-[12.5px] font-medium transition-colors",
                      statusFilter.length > 0
                        ? "border-[var(--sim-text-muted)] bg-[var(--sim-surface-active)] text-[var(--sim-text-primary)]"
                        : "border-[var(--sim-border)] bg-[var(--sim-surface-2)] text-[var(--sim-text-body)] hover:bg-[var(--sim-surface-hover)]",
                    )}
                  >
                    <ListFilter className="size-3.5 text-[var(--sim-text-icon)]" />
                    <span>Filter</span>
                    {statusFilter.length > 0 && (
                      <span className="rounded bg-[var(--sim-surface-5)] px-1 text-[11px]">
                        {statusFilter.length}
                      </span>
                    )}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-48 border-[var(--sim-border)] bg-[var(--sim-surface-2)] p-1.5 text-[var(--sim-text-primary)]"
                >
                  <div className="px-2 py-1 text-[11px] font-medium text-[var(--sim-text-muted)]">
                    Status
                  </div>
                  {STATUS_OPTIONS.map((opt) => {
                    const active = statusFilter.includes(opt.value);
                    return (
                      <DropdownMenuItem
                        key={opt.value}
                        onClick={() =>
                          setStatusFilter((prev) =>
                            active
                              ? prev.filter((s) => s !== opt.value)
                              : [...prev, opt.value],
                          )
                        }
                        className="flex items-center justify-between text-[13px]"
                      >
                        <span>{opt.label}</span>
                        {active && <Check className="size-3.5" />}
                      </DropdownMenuItem>
                    );
                  })}
                  {statusFilter.length > 0 && (
                    <>
                      <DropdownMenuSeparator className="bg-[var(--sim-border)]" />
                      <DropdownMenuItem
                        onClick={() => setStatusFilter([])}
                        className="justify-center text-xs text-[var(--sim-text-muted)]"
                      >
                        Clear filters
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>

              {/* Sort Dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className={cn(
                      "inline-flex h-7 items-center gap-1.5 rounded-[7px] border px-2.5 text-[12.5px] font-medium transition-colors",
                      sortColumn
                        ? "border-[var(--sim-text-muted)] bg-[var(--sim-surface-active)] text-[var(--sim-text-primary)]"
                        : "border-[var(--sim-border)] bg-[var(--sim-surface-2)] text-[var(--sim-text-body)] hover:bg-[var(--sim-surface-hover)]",
                    )}
                  >
                    <ArrowUpDown className="size-3.5 text-[var(--sim-text-icon)]" />
                    <span>Sort</span>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-48 border-[var(--sim-border)] bg-[var(--sim-surface-2)] p-1.5 text-[var(--sim-text-primary)]"
                >
                  {SORT_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = sortColumn === opt.id;
                    return (
                      <DropdownMenuItem
                        key={opt.id}
                        onClick={() => {
                          if (active) {
                            setSortDirection((d) =>
                              d === "asc" ? "desc" : "asc",
                            );
                          } else {
                            setSortColumn(opt.id);
                            setSortDirection("asc");
                          }
                        }}
                        className="flex items-center justify-between text-[13px]"
                      >
                        <span className="flex items-center gap-2">
                          <Icon className="size-3.5 text-[var(--sim-text-icon)]" />
                          {opt.label}
                        </span>
                        {active &&
                          (sortDirection === "asc" ? (
                            <ArrowUp className="size-3.5" />
                          ) : (
                            <ArrowDown className="size-3.5" />
                          ))}
                      </DropdownMenuItem>
                    );
                  })}
                  {sortColumn && (
                    <>
                      <DropdownMenuSeparator className="bg-[var(--sim-border)]" />
                      <DropdownMenuItem
                        onClick={() => setSortColumn(null)}
                        className="justify-center text-xs text-[var(--sim-text-muted)]"
                      >
                        Reset sort
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          {/* Resource Table */}
          <div className="relative flex min-h-0 flex-1 flex-col overflow-auto">
            {/* Table Header */}
            <div
              role="row"
              className="sticky top-0 z-10 grid shrink-0 items-center border-b border-[var(--sim-border)] bg-[var(--sim-surface-1)] text-[12px] font-medium text-[var(--sim-text-muted)]"
              style={{
                gridTemplateColumns:
                  "52px minmax(0, 2.2fr) minmax(0, 1.5fr) minmax(0, 1fr) minmax(0, 0.9fr) minmax(0, 1fr) 44px",
              }}
            >
              <div className="flex items-center justify-center py-2">
                <input
                  type="checkbox"
                  checked={isAllSelected}
                  onChange={(e) => toggleSelectAll(e.target.checked)}
                  aria-label="Select all invoices"
                  className="size-3.5 cursor-pointer rounded border-[var(--sim-border)] accent-[var(--sim-brand-secondary)]"
                />
              </div>
              <div className="px-2 py-2">Invoice</div>
              <div className="px-2 py-2">Vendor</div>
              <div className="px-2 py-2">Status</div>
              <div className="px-2 py-2 text-right">Amount</div>
              <div className="px-2 py-2">Uploaded</div>
              <div className="py-2" />
            </div>

            {/* Table Body */}
            {loading ? (
              <div className="flex flex-1 items-center justify-center text-[13px] text-[var(--sim-text-muted)]">
                Loading invoices…
              </div>
            ) : filteredAndSortedInvoices.length === 0 ? (
              hasActiveFilters ? (
                <div className="flex flex-1 flex-col items-center justify-center px-6 py-8 text-center">
                  <p className="text-[13px] font-medium text-[var(--sim-text-primary)]">
                    No results
                  </p>
                  <p className="mt-1 max-w-[260px] text-[13px] leading-5 text-[var(--sim-text-muted)]">
                    No invoices match your search or active filters.
                  </p>
                  <div className="mt-4">
                    <SimChip
                      onClick={() => {
                        setSearchTerm("");
                        setStatusFilter([]);
                      }}
                    >
                      Clear filters
                    </SimChip>
                  </div>
                </div>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center px-6 py-8 text-center">
                  <div className="mb-4 flex size-11 items-center justify-center rounded-xl border border-[var(--sim-border)] bg-[var(--sim-surface-1)] text-[var(--sim-text-icon)]">
                    <Receipt className="size-5" />
                  </div>
                  <p className="text-[13px] font-medium text-[var(--sim-text-primary)]">
                    Invoices
                  </p>
                  <p className="mt-1 max-w-[280px] text-[13px] leading-5 text-[var(--sim-text-muted)]">
                    Upload PDF or image invoices to extract line items with IBM Docling and verify them side-by-side.
                  </p>
                  <div className="mt-4 flex items-center justify-center gap-2">
                    <SimChip
                      variant="primary"
                      disabled={uploadingCount > 0}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload className="size-3.5" />
                      <span>Upload invoice</span>
                    </SimChip>
                  </div>
                </div>
              )
            ) : (
              <div role="rowgroup" className="divide-y divide-[var(--sim-border)]/50">
                {filteredAndSortedInvoices.map((inv) => {
                  const isChecked = selectedIds.has(inv.id);
                  const statusLabel =
                    INVOICE_STATUS_LABELS[inv.status] ?? "Needs review";

                  return (
                    <div
                      key={inv.id}
                      role="row"
                      onClick={() => openInvoice(inv.id)}
                      className={cn(
                        "group grid cursor-pointer items-center text-[13px] transition-colors",
                        isChecked
                          ? "bg-[var(--sim-surface-active)]"
                          : "hover:bg-[var(--sim-surface-hover)]",
                      )}
                      style={{
                        gridTemplateColumns:
                          "52px minmax(0, 2.2fr) minmax(0, 1.5fr) minmax(0, 1fr) minmax(0, 0.9fr) minmax(0, 1fr) 44px",
                      }}
                    >
                      <div
                        className="flex items-center justify-center py-2.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelectRow(inv.id)}
                          aria-label={`Select ${inv.invoiceNumber || inv.fileName}`}
                          className="size-3.5 cursor-pointer rounded border-[var(--sim-border)] accent-[var(--sim-brand-secondary)]"
                        />
                      </div>

                      <div className="flex min-w-0 items-center gap-2.5 px-2 py-2.5">
                        <FileText className="size-4 shrink-0 text-[var(--sim-text-icon)]" />
                        <span className="truncate font-medium text-[var(--sim-text-primary)]">
                          {inv.invoiceNumber || inv.fileName}
                        </span>
                      </div>

                      <div className="truncate px-2 py-2.5 text-[var(--sim-text-secondary)]">
                        {inv.supplierName || "—"}
                      </div>

                      <div className="truncate px-2 py-2.5 text-[var(--sim-text-secondary)]">
                        {statusLabel}
                      </div>

                      <div className="truncate px-2 py-2.5 text-right font-medium tabular-nums text-[var(--sim-text-primary)]">
                        {formatMoney(inv.totalAmount, inv.currency)}
                      </div>

                      <div className="truncate px-2 py-2.5 text-[var(--sim-text-secondary)]">
                        {formatRelativeTime(inv.createdAt)}
                      </div>

                      <div
                        className="flex items-center justify-center py-2.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              aria-label="Invoice actions"
                              className="flex size-7 items-center justify-center rounded-[6px] text-[var(--sim-text-icon)] opacity-0 transition-opacity hover:bg-[var(--sim-surface-5)] group-hover:opacity-100 data-[state=open]:opacity-100"
                            >
                              <MoreHorizontal className="size-4" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            align="end"
                            className="w-44 border-[var(--sim-border)] bg-[var(--sim-surface-2)] text-[var(--sim-text-primary)]"
                          >
                            <DropdownMenuItem
                              onClick={() => openInvoice(inv.id)}
                              className="gap-2 text-[13px]"
                            >
                              <FileText className="size-3.5" />
                              Open preview
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => void handleReextractRow(inv.id)}
                              className="gap-2 text-[13px]"
                            >
                              <RefreshCw className="size-3.5" />
                              Re-extract
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild className="gap-2 text-[13px]">
                              <a
                                href={appPath(`/api/invoices/${inv.id}/file`)}
                                download={inv.fileName}
                              >
                                <Download className="size-3.5" />
                                Download
                              </a>
                            </DropdownMenuItem>
                            <DropdownMenuSeparator className="bg-[var(--sim-border)]" />
                            <DropdownMenuItem
                              onClick={() => void handleDeleteOne(inv.id)}
                              className="gap-2 text-[13px] text-[var(--sim-text-error)] focus:text-[var(--sim-text-error)]"
                            >
                              <Trash2 className="size-3.5" />
                              Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
