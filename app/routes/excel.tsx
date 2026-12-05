import { useState } from "react";
import { Link } from "react-router";
import { AgentToggleButton } from "@agent-native/toolkit/app/chat";
import {
  IconFileSpreadsheet,
  IconPlus,
  IconSearch,
  IconFilter,
  IconArrowRight,
  IconUpload,
} from "@tabler/icons-react";

export function meta() {
  return [{ title: "Excel Channel — GHOST" }];
}

export default function ExcelPage() {
  const [searchQuery, setSearchQuery] = useState("");

  return (
    <div className="flex h-full w-full flex-col bg-[var(--sim-bg,#0d0d0d)] text-[var(--sim-text-primary,#f3f3f3)]">
      {/* 48px Header */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--sim-border,#262626)] bg-[var(--sim-surface,#141414)] px-4">
        <div className="flex items-center gap-2">
          <Link
            to="/excel"
            className="flex items-center gap-2 text-sm font-medium hover:text-[var(--sim-text-secondary,#a3a3a3)]"
          >
            <IconFileSpreadsheet className="size-4 text-[var(--sim-text-muted,#737373)]" strokeWidth={1.8} />
            <span>Excel</span>
          </Link>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <IconSearch className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--sim-text-muted,#737373)]" />
            <input
              type="text"
              placeholder="Search sheets…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-7 w-44 rounded-md border border-[var(--sim-border,#262626)] bg-[var(--sim-bg,#0d0d0d)] pl-8 pr-2.5 text-xs text-[var(--sim-text-primary,#f3f3f3)] placeholder-[var(--sim-text-muted,#737373)] outline-none focus:border-[var(--sim-text-muted,#737373)]"
            />
          </div>
          <button
            type="button"
            className="flex h-7 items-center gap-1.5 rounded-md border border-[var(--sim-border,#262626)] bg-[var(--sim-surface-2,#1f1f1f)] px-2.5 text-xs font-medium text-[var(--sim-text-primary,#f3f3f3)] hover:bg-[var(--sim-surface-3,#2a2a2a)]"
          >
            <IconFilter className="size-3.5" />
            <span>Filter</span>
          </button>
          <button
            type="button"
            className="flex h-7 items-center gap-1.5 rounded-md bg-[var(--sim-primary,#f3f3f3)] px-3 text-xs font-medium text-[var(--sim-primary-foreground,#0d0d0d)] hover:opacity-90"
          >
            <IconUpload className="size-3.5" />
            <span>Import Excel</span>
          </button>
          <AgentToggleButton className="hidden size-7 rounded-md text-[var(--sim-text-muted,#737373)] hover:bg-[var(--sim-surface-2,#1f1f1f)] hover:text-[var(--sim-text-primary,#f3f3f3)] md:inline-flex" />
        </div>
      </header>

      {/* Main Content / Empty State */}
      <main className="flex flex-1 items-center justify-center p-6">
        <div className="flex max-w-sm flex-col items-center text-center">
          <div className="mb-4 flex size-12 items-center justify-center rounded-xl border border-[var(--sim-border,#262626)] bg-[var(--sim-surface,#141414)] text-[var(--sim-text-secondary,#a3a3a3)]">
            <IconFileSpreadsheet className="size-6" strokeWidth={1.5} />
          </div>
          <h2 className="text-base font-medium text-[var(--sim-text-primary,#f3f3f3)]">
            No spreadsheets connected
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--sim-text-muted,#737373)]">
            Import .xlsx or .xls spreadsheets directly, sync with Microsoft 365, or map Excel tables to native GHOST database tables.
          </p>
          <div className="mt-5 flex gap-2">
            <button
              type="button"
              className="flex h-8 items-center gap-1.5 rounded-md bg-[var(--sim-primary,#f3f3f3)] px-3.5 text-xs font-medium text-[var(--sim-primary-foreground,#0d0d0d)] hover:opacity-90"
            >
              <IconUpload className="size-3.5" />
              <span>Import .xlsx</span>
            </button>
            <Link
              to="/tables"
              className="flex h-8 items-center gap-1.5 rounded-md border border-[var(--sim-border,#262626)] bg-[var(--sim-surface-2,#1f1f1f)] px-3 text-xs font-medium text-[var(--sim-text-secondary,#a3a3a3)] hover:text-[var(--sim-text-primary,#f3f3f3)]"
            >
              <span>Open Tables</span>
              <IconArrowRight className="size-3" />
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
