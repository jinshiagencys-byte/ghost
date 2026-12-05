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
  ChevronDown,
  Columns3,
  Download,
  Filter,
  Folder,
  FolderPlus,
  Hash,
  Lock,
  MoreHorizontal,
  Pencil,
  Plus,
  Rows3,
  Search,
  Shield,
  Table2,
  Trash2,
  Type,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export function meta() {
  return [{ title: "Tables — GHOST" }];
}

type TableColumnType = "string" | "number" | "boolean" | "date" | "json";

interface TableFolderRecord {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: string;
  updatedAt: string;
}

interface TableColumnDef {
  id: string;
  name: string;
  type: TableColumnType;
  required?: boolean;
  unique?: boolean;
}

interface TableRowRecord {
  id: string;
  data: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

interface WorkspaceTable {
  id: string;
  name: string;
  description: string;
  folderId?: string | null;
  columns: TableColumnDef[];
  rows: TableRowRecord[];
  security?: {
    readOnly?: boolean;
    requireConfirmDelete?: boolean;
  };
  createdAt: string;
  updatedAt: string;
}

type TableSortCol = "name" | "columns" | "rows" | "created" | "updated";
type SortDirection = "asc" | "desc";

const COLUMN_TYPES: { value: TableColumnType; label: string }[] = [
  { value: "string", label: "string" },
  { value: "number", label: "number" },
  { value: "boolean", label: "boolean" },
  { value: "date", label: "date" },
  { value: "json", label: "json" },
];

const SORT_OPTIONS: {
  id: TableSortCol;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "name", label: "Name", icon: Type },
  { id: "columns", label: "Columns", icon: Columns3 },
  { id: "rows", label: "Rows", icon: Rows3 },
  { id: "created", label: "Created", icon: Calendar },
  { id: "updated", label: "Last Updated", icon: Hash },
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

function parseCsvText(csvText: string): {
  headers: string[];
  rows: Record<string, string>[];
} {
  const lines: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    if (ch === '"') {
      if (inQuotes && csvText[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if ((ch === "\n" || ch === "\r") && !inQuotes) {
      if (ch === "\r" && csvText[i + 1] === "\n") i++;
      if (cur.trim().length > 0) lines.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur.trim().length > 0) lines.push(cur);
  if (lines.length === 0) return { headers: [], rows: [] };

  const splitLine = (line: string) => {
    const cells: string[] = [];
    let cell = "";
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (q && line[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          q = !q;
        }
      } else if (ch === "," && !q) {
        cells.push(cell.trim());
        cell = "";
      } else {
        cell += ch;
      }
    }
    cells.push(cell.trim());
    return cells;
  };

  const headers = splitLine(lines[0] ?? "").map(
    (h, idx) => h || `col_${idx + 1}`,
  );
  const rows = lines.slice(1).map((line) => {
    const vals = splitLine(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      obj[h] = vals[i] ?? "";
    });
    return obj;
  });
  return { headers, rows };
}

function exportTableToCsv(table: WorkspaceTable) {
  const esc = (v: unknown) => {
    const s =
      v === undefined || v === null
        ? ""
        : typeof v === "object"
          ? JSON.stringify(v)
          : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const headerLine = table.columns.map((c) => esc(c.name)).join(",");
  const rowLines = table.rows.map((r) =>
    table.columns.map((c) => esc(r.data[c.name])).join(","),
  );
  const csv = [headerLine, ...rowLines].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${table.name}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function TablesEmptyGraphic() {
  return (
    <svg
      viewBox="0 0 210 132"
      width={196}
      height={124}
      fill="none"
      aria-hidden="true"
      focusable="false"
      className="block max-w-none shrink-0 [-webkit-mask-image:linear-gradient(to_right,#000_55%,transparent_100%),linear-gradient(to_bottom,#000_58%,transparent_100%)] [mask-image:linear-gradient(to_right,#000_55%,transparent_100%),linear-gradient(to_bottom,#000_58%,transparent_100%)] [-webkit-mask-composite:source-in] [mask-composite:intersect] [-webkit-mask-repeat:no-repeat] [mask-repeat:no-repeat]"
    >
      <rect
        x="14"
        y="12"
        width="182"
        height="108"
        rx="8"
        fill="var(--sim-surface-2)"
        stroke="var(--sim-border)"
        strokeWidth={1.1}
      />
      <line
        x1="74"
        y1="12"
        x2="74"
        y2="120"
        stroke="var(--sim-border)"
        strokeWidth={1.1}
      />
      <line
        x1="130"
        y1="12"
        x2="130"
        y2="120"
        stroke="var(--sim-border)"
        strokeWidth={1.1}
      />
      {[34, 56, 78, 100].map((y) => (
        <line
          key={y}
          x1="14"
          y1={y}
          x2="196"
          y2={y}
          stroke="var(--sim-border)"
          strokeWidth={1.1}
        />
      ))}
      <rect
        x="14"
        y="56"
        width="60"
        height="22"
        rx="3"
        stroke="var(--sim-text-subtle)"
        strokeWidth={1.3}
      />
    </svg>
  );
}

export default function TablesPage() {
  useSetPageTitle("Tables");
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedTableId = searchParams.get("tableId");
  const currentFolderId = searchParams.get("folderId");

  const [folders, setFolders] = useState<TableFolderRecord[]>([]);
  const [tables, setTables] = useState<WorkspaceTable[]>([]);
  const [loading, setLoading] = useState(true);

  // List search & sort
  const [searchTerm, setSearchTerm] = useState("");
  const [sortColumn, setSortColumn] = useState<TableSortCol | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [breadcrumbRenaming, setBreadcrumbRenaming] = useState(false);
  const [breadcrumbRenameVal, setBreadcrumbRenameVal] = useState("");

  // Detail state
  const [editingCell, setEditingCell] = useState<{
    rowId: string;
    colName: string;
    value: string;
  } | null>(null);
  const [showFilterBar, setShowFilterBar] = useState(false);
  const [filterCol, setFilterCol] = useState<string>("");
  const [filterOp, setFilterOp] = useState<
    "contains" | "equals" | "not_equals"
  >("contains");
  const [filterVal, setFilterVal] = useState("");
  const [columnsDrawerOpen, setColumnsDrawerOpen] = useState(false);
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [newColName, setNewColName] = useState("");
  const [newColType, setNewColType] = useState<TableColumnType>("string");

  // Delete modal
  const [deleteTarget, setDeleteTarget] = useState<{
    table?: WorkspaceTable;
    folder?: TableFolderRecord;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const csvInputRef = useRef<HTMLInputElement>(null);

  const fetchTables = useCallback(async () => {
    try {
      const res = await fetch(appPath("/api/tables"));
      if (!res.ok) throw new Error("Failed to load tables");
      const data = (await res.json()) as {
        folders?: TableFolderRecord[];
        tables?: WorkspaceTable[];
      };
      setFolders(data.folders ?? []);
      setTables(data.tables ?? []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load tables");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchTables();
  }, [fetchTables]);

  const activeTable = useMemo(
    () => tables.find((t) => t.id === selectedTableId) ?? null,
    [tables, selectedTableId],
  );

  const navigateToFolder = useCallback(
    (folderId: string | null) => {
      setSearchTerm("");
      if (folderId) setSearchParams({ folderId });
      else setSearchParams({});
    },
    [setSearchParams],
  );

  const handleCreateTable = useCallback(async () => {
    try {
      const res = await fetch(appPath("/api/tables"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ folderId: currentFolderId ?? null }),
      });
      if (!res.ok) throw new Error("Failed to create table");
      const data = (await res.json()) as { table: WorkspaceTable };
      await fetchTables();
      const nextParams: Record<string, string> = { tableId: data.table.id };
      if (currentFolderId) nextParams.folderId = currentFolderId;
      setSearchParams(nextParams);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to create table",
      );
    }
  }, [currentFolderId, fetchTables, setSearchParams]);

  const handleCreateFolder = useCallback(async () => {
    try {
      const res = await fetch(appPath("/api/tables/folders"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "New folder",
          parentId: currentFolderId ?? null,
        }),
      });
      if (!res.ok) throw new Error("Failed to create folder");
      const data = (await res.json()) as { folder: TableFolderRecord };
      await fetchTables();
      setRenamingId(`folder_${data.folder.id}`);
      setRenameValue(data.folder.name);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to create folder",
      );
    }
  }, [currentFolderId, fetchTables]);

  const handleRename = useCallback(async (targetId: string, name: string) => {
    const trimmed = name.trim();
    setRenamingId(null);
    setBreadcrumbRenaming(false);
    if (!trimmed) return;
    try {
      if (targetId.startsWith("folder_")) {
        const folderId = targetId.replace("folder_", "");
        const res = await fetch(appPath(`/api/tables/folders/${folderId}`), {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: trimmed }),
        });
        if (!res.ok) throw new Error("Rename folder failed");
        const data = (await res.json()) as { folder: TableFolderRecord };
        setFolders((prev) =>
          prev.map((f) => (f.id === data.folder.id ? data.folder : f)),
        );
      } else {
        const res = await fetch(appPath(`/api/tables/${targetId}`), {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: trimmed }),
        });
        if (!res.ok) throw new Error("Rename failed");
        const data = (await res.json()) as { table: WorkspaceTable };
        setTables((prev) =>
          prev.map((t) => (t.id === data.table.id ? data.table : t)),
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Rename failed");
    }
  }, []);

  const handleDeleteTarget = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      if (deleteTarget.folder) {
        const res = await fetch(
          appPath(`/api/tables/folders/${deleteTarget.folder.id}`),
          { method: "DELETE" },
        );
        if (!res.ok) throw new Error("Delete folder failed");
      } else if (deleteTarget.table) {
        const res = await fetch(
          appPath(`/api/tables/${deleteTarget.table.id}`),
          { method: "DELETE" },
        );
        if (!res.ok) throw new Error("Delete failed");
        if (selectedTableId === deleteTarget.table.id) {
          setSearchParams(currentFolderId ? { folderId: currentFolderId } : {});
        }
      }
      setDeleteTarget(null);
      await fetchTables();
      toast.success("Deleted successfully");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeleting(false);
    }
  };

  const handleAddRow = async () => {
    if (!activeTable || activeTable.security?.readOnly) return;
    const emptyData: Record<string, unknown> = {};
    for (const c of activeTable.columns) {
      emptyData[c.name] = c.type === "boolean" ? false : "";
    }
    try {
      const res = await fetch(appPath(`/api/tables/${activeTable.id}/rows`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: emptyData }),
      });
      if (!res.ok) throw new Error("Failed to add row");
      const json = (await res.json()) as { table: WorkspaceTable };
      setTables((prev) =>
        prev.map((t) => (t.id === json.table.id ? json.table : t)),
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add row");
    }
  };

  const handleSaveCell = async (
    rowId: string,
    col: TableColumnDef,
    rawVal: string,
  ) => {
    if (!activeTable || activeTable.security?.readOnly) {
      setEditingCell(null);
      return;
    }
    let parsed: unknown = rawVal;
    if (col.type === "number") {
      parsed = rawVal.trim() === "" ? null : Number(rawVal);
    } else if (col.type === "boolean") {
      parsed = rawVal === "true" || rawVal === "1";
    } else if (col.type === "json") {
      try {
        parsed = rawVal.trim() ? JSON.parse(rawVal) : null;
      } catch {
        parsed = rawVal;
      }
    }
    setEditingCell(null);
    try {
      const res = await fetch(
        appPath(`/api/tables/${activeTable.id}/rows/${rowId}`),
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ data: { [col.name]: parsed } }),
        },
      );
      if (!res.ok) throw new Error("Update failed");
      const json = (await res.json()) as { table: WorkspaceTable };
      setTables((prev) =>
        prev.map((t) => (t.id === json.table.id ? json.table : t)),
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update cell");
    }
  };

  const handleDeleteRow = async (rowId: string) => {
    if (!activeTable || activeTable.security?.readOnly) return;
    try {
      const res = await fetch(
        appPath(`/api/tables/${activeTable.id}/rows/${rowId}`),
        { method: "DELETE" },
      );
      if (!res.ok) throw new Error("Failed to delete row");
      const json = (await res.json()) as { table: WorkspaceTable };
      setTables((prev) =>
        prev.map((t) => (t.id === json.table.id ? json.table : t)),
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete row");
    }
  };

  const handleUpdateColumns = async (nextColumns: TableColumnDef[]) => {
    if (!activeTable) return;
    try {
      const res = await fetch(appPath(`/api/tables/${activeTable.id}`), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ columns: nextColumns }),
      });
      if (!res.ok) throw new Error("Failed to update columns");
      const json = (await res.json()) as { table: WorkspaceTable };
      setTables((prev) =>
        prev.map((t) => (t.id === json.table.id ? json.table : t)),
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to update columns",
      );
    }
  };

  const handleAddColumn = async () => {
    if (!activeTable) return;
    const trimmed = newColName.trim();
    if (!trimmed) return;
    if (activeTable.columns.some((c) => c.name === trimmed)) {
      toast.error(`Column "${trimmed}" already exists`);
      return;
    }
    const nextCols: TableColumnDef[] = [
      ...activeTable.columns,
      {
        id: `col_${Math.random().toString(36).slice(2, 8)}`,
        name: trimmed,
        type: newColType,
      },
    ];
    setNewColName("");
    await handleUpdateColumns(nextCols);
  };

  const handleImportCsv = async (file: File) => {
    if (!activeTable) return;
    try {
      const text = await file.text();
      const { headers, rows } = parseCsvText(text);
      if (headers.length === 0 || rows.length === 0) {
        toast.error("CSV file is empty");
        return;
      }
      const existingNames = new Set(activeTable.columns.map((c) => c.name));
      const addedCols: TableColumnDef[] = headers
        .filter((h) => !existingNames.has(h))
        .map((h) => ({
          id: `col_${Math.random().toString(36).slice(2, 8)}`,
          name: h,
          type: "string" as TableColumnType,
        }));
      if (addedCols.length > 0) {
        await handleUpdateColumns([...activeTable.columns, ...addedCols]);
      }
      const res = await fetch(appPath(`/api/tables/${activeTable.id}/rows`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows }),
      });
      if (!res.ok) throw new Error("CSV import failed");
      const json = (await res.json()) as { table: WorkspaceTable };
      setTables((prev) =>
        prev.map((t) => (t.id === json.table.id ? json.table : t)),
      );
      toast.success(`Imported ${rows.length} rows`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "CSV import failed");
    }
  };

  // Folder chain
  const folderChain = useMemo(() => {
    const chain: TableFolderRecord[] = [];
    let curId = currentFolderId;
    while (curId) {
      const f = folders.find((item) => item.id === curId);
      if (!f) break;
      chain.unshift(f);
      curId = f.parentId;
    }
    return chain;
  }, [folders, currentFolderId]);

  // Unified list of folders and tables in the active view
  const filteredEntries = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const isSearching = q.length > 0;

    const visibleFolders = folders.filter((fld) => {
      if (!isSearching) return (fld.parentId ?? null) === (currentFolderId ?? null);
      return fld.name.toLowerCase().includes(q);
    });

    const visibleTables = tables.filter((tbl) => {
      if (!isSearching && (tbl.folderId ?? null) !== (currentFolderId ?? null)) return false;
      if (q && !tbl.name.toLowerCase().includes(q)) return false;
      return true;
    });

    type Entry =
      | { kind: "folder"; id: string; folder: TableFolderRecord }
      | { kind: "table"; id: string; table: WorkspaceTable };

    const entries: Entry[] = [
      ...visibleFolders.map((fld) => ({ kind: "folder" as const, id: `folder_${fld.id}`, folder: fld })),
      ...visibleTables.map((tbl) => ({ kind: "table" as const, id: tbl.id, table: tbl })),
    ];

    const col = sortColumn ?? "updated";
    const dir = sortColumn ? (sortDirection === "asc" ? 1 : -1) : -1;

    entries.sort((a, b) => {
      if (!sortColumn && a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
      if (col === "columns") {
        const ac = a.kind === "folder" ? 0 : a.table.columns.length;
        const bc = b.kind === "folder" ? 0 : b.table.columns.length;
        return (ac - bc) * dir;
      }
      if (col === "rows") {
        const ar = a.kind === "folder" ? 0 : a.table.rows.length;
        const br = b.kind === "folder" ? 0 : b.table.rows.length;
        return (ar - br) * dir;
      }
      if (col === "created") {
        const ad = new Date(a.kind === "folder" ? a.folder.createdAt : a.table.createdAt).getTime();
        const bd = new Date(b.kind === "folder" ? b.folder.createdAt : b.table.createdAt).getTime();
        return (ad - bd) * dir;
      }
      if (col === "updated") {
        const ad = new Date(a.kind === "folder" ? a.folder.updatedAt : a.table.updatedAt).getTime();
        const bd = new Date(b.kind === "folder" ? b.folder.updatedAt : b.table.updatedAt).getTime();
        return (ad - bd) * dir;
      }
      const an = a.kind === "folder" ? a.folder.name : a.table.name;
      const bn = b.kind === "folder" ? b.folder.name : b.table.name;
      return an.localeCompare(bn) * dir;
    });

    return entries;
  }, [folders, tables, currentFolderId, searchTerm, sortColumn, sortDirection]);

  const filteredRows = useMemo(() => {
    if (!activeTable) return [];
    if (!showFilterBar || !filterCol || !filterVal.trim()) {
      return activeTable.rows;
    }
    const needle = filterVal.trim().toLowerCase();
    return activeTable.rows.filter((r) => {
      const raw = String(r.data[filterCol] ?? "").toLowerCase();
      if (filterOp === "equals") return raw === needle;
      if (filterOp === "not_equals") return raw !== needle;
      return raw.includes(needle);
    });
  }, [activeTable, showFilterBar, filterCol, filterOp, filterVal]);

  return (
    <div className="sim-scope relative flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-[var(--sim-bg)] text-[var(--sim-text-primary)]">
      <input
        ref={csvInputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void handleImportCsv(f);
        }}
      />

      {/* ============================================================
          RESOURCE HEADER (48px Sim.ai Canonical Header)
         ============================================================ */}
      <header className="flex min-h-[48px] shrink-0 items-center justify-between gap-3 border-b border-[var(--sim-border)] bg-[var(--sim-bg)] px-4">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
          <button
            type="button"
            onClick={() => navigateToFolder(null)}
            className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[7px] px-2 text-[13px] font-medium text-[var(--sim-text-body)] transition-colors hover:bg-[var(--sim-surface-hover)] hover:text-[var(--sim-text-primary)]"
          >
            <Table2 className="size-3.5 text-[var(--sim-text-icon)]" />
            <span>Tables</span>
          </button>

          {folderChain.map((fld) => (
            <span key={fld.id} className="flex items-center gap-1.5">
              <span className="select-none text-sm text-[var(--sim-text-icon)]">/</span>
              <button
                type="button"
                onClick={() => navigateToFolder(fld.id)}
                className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[7px] px-2 text-[13px] font-medium text-[var(--sim-text-body)] transition-colors hover:bg-[var(--sim-surface-hover)] hover:text-[var(--sim-text-primary)]"
              >
                <Folder className="size-3.5 text-[var(--sim-text-icon)]" />
                <span>{fld.name}</span>
              </button>
            </span>
          ))}

          {selectedTableId && activeTable && (
            <span className="flex items-center gap-1.5 overflow-hidden">
              <span className="select-none text-sm text-[var(--sim-text-icon)]">/</span>
              {breadcrumbRenaming ? (
                <input
                  autoFocus
                  value={breadcrumbRenameVal}
                  onChange={(e) => setBreadcrumbRenameVal(e.target.value)}
                  onBlur={() =>
                    void handleRename(activeTable.id, breadcrumbRenameVal)
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleRename(activeTable.id, breadcrumbRenameVal);
                    } else if (e.key === "Escape") {
                      setBreadcrumbRenaming(false);
                    }
                  }}
                  className="h-7 min-w-[160px] rounded-[7px] border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-2 text-[13px] font-medium text-[var(--sim-text-primary)] outline-none"
                />
              ) : (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className="inline-flex h-7 min-w-0 max-w-[320px] items-center gap-1.5 rounded-[7px] px-2 text-[13px] font-medium text-[var(--sim-text-primary)] transition-colors hover:bg-[var(--sim-surface-hover)]"
                    >
                      <span className="truncate">{activeTable.name}</span>
                      <ChevronDown className="size-3.5 shrink-0 text-[var(--sim-text-icon)]" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="start"
                    className="w-44 border-[var(--sim-border)] bg-[var(--sim-surface-2)] text-[var(--sim-text-primary)]"
                  >
                    <DropdownMenuItem
                      onClick={() => {
                        setBreadcrumbRenameVal(activeTable.name);
                        setBreadcrumbRenaming(true);
                      }}
                      className="gap-2 text-[13px]"
                    >
                      <Pencil className="size-3.5" />
                      Rename
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => csvInputRef.current?.click()}
                      className="gap-2 text-[13px]"
                    >
                      <Upload className="size-3.5" />
                      Import CSV
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => exportTableToCsv(activeTable)}
                      className="gap-2 text-[13px]"
                    >
                      <Download className="size-3.5" />
                      Export CSV
                    </DropdownMenuItem>
                    <DropdownMenuSeparator className="bg-[var(--sim-border)]" />
                    <DropdownMenuItem
                      onClick={() => setDeleteTarget({ table: activeTable })}
                      className="gap-2 text-[13px] text-[var(--sim-text-error)] focus:text-[var(--sim-text-error)]"
                    >
                      <Trash2 className="size-3.5" />
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </span>
          )}
        </div>

        {/* Right Header Actions (Sim.ai Order: Upload CSV | New folder | New table) */}
        <div className="flex shrink-0 items-center gap-2">
          {selectedTableId && activeTable ? (
            <>
              <SimChip
                active={showFilterBar}
                onClick={() => {
                  setShowFilterBar((v) => !v);
                  if (!filterCol && activeTable.columns[0]) {
                    setFilterCol(activeTable.columns[0].name);
                  }
                }}
              >
                <Filter className="size-3.5" />
                <span>Filter</span>
              </SimChip>
              <SimChip
                active={columnsDrawerOpen}
                onClick={() => setColumnsDrawerOpen((v) => !v)}
              >
                <Columns3 className="size-3.5" />
                <span>Columns</span>
              </SimChip>
              <SimChip onClick={() => setSecurityModalOpen(true)}>
                <Shield className="size-3.5" />
                <span>Security</span>
              </SimChip>
              <SimChip
                variant="primary"
                disabled={Boolean(activeTable.security?.readOnly)}
                onClick={() => void handleAddRow()}
              >
                <Plus className="size-3.5" />
                <span>Add row</span>
              </SimChip>
            </>
          ) : (
            <>
              <SimChip onClick={() => csvInputRef.current?.click()}>
                <Upload className="size-3.5" />
                <span>Import CSV</span>
              </SimChip>
              <SimChip onClick={() => void handleCreateFolder()}>
                <FolderPlus className="size-3.5" />
                <span>New folder</span>
              </SimChip>
              <SimChip variant="primary" onClick={() => void handleCreateTable()}>
                <Plus className="size-3.5" />
                <span>New table</span>
              </SimChip>
            </>
          )}
          <AgentToggleButton className="hidden size-7 rounded-[7px] text-[var(--sim-text-icon)] hover:bg-[var(--sim-surface-hover)] hover:text-[var(--sim-text-primary)] md:inline-flex" />
        </div>
      </header>

      {/* ============================================================
          BODY: TABLE DETAIL OR TABLE LIST
         ============================================================ */}
      {selectedTableId && activeTable ? (
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          {showFilterBar && (
            <div className="flex flex-wrap items-center gap-2 border-b border-[var(--sim-border)] bg-[var(--sim-surface-1)] px-4 py-2 text-[12.5px]">
              <span className="text-[var(--sim-text-muted)]">Where</span>
              <select
                value={filterCol}
                onChange={(e) => setFilterCol(e.target.value)}
                className="h-7 rounded-[6px] border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-2 text-[var(--sim-text-primary)] outline-none"
              >
                {activeTable.columns.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={filterOp}
                onChange={(e) =>
                  setFilterOp(
                    e.target.value as "contains" | "equals" | "not_equals",
                  )
                }
                className="h-7 rounded-[6px] border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-2 text-[var(--sim-text-primary)] outline-none"
              >
                <option value="contains">contains</option>
                <option value="equals">equals</option>
                <option value="not_equals">not equals</option>
              </select>
              <input
                type="text"
                value={filterVal}
                onChange={(e) => setFilterVal(e.target.value)}
                placeholder="Value..."
                className="h-7 w-48 rounded-[6px] border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-2 text-[var(--sim-text-primary)] outline-none placeholder:text-[var(--sim-text-muted)]"
              />
              {filterVal && (
                <button
                  type="button"
                  onClick={() => setFilterVal("")}
                  className="text-xs text-[var(--sim-text-muted)] hover:text-[var(--sim-text-primary)]"
                >
                  Clear
                </button>
              )}
              {activeTable.security?.readOnly && (
                <span className="ml-auto inline-flex items-center gap-1 rounded bg-[var(--sim-surface-4)] px-2 py-0.5 text-[11px] text-[var(--sim-text-muted)]">
                  <Lock className="size-3" /> Read-only
                </span>
              )}
            </div>
          )}

          <div className="flex min-h-0 flex-1 overflow-hidden">
            <div className="flex-1 overflow-auto">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead className="sticky top-0 z-10 bg-[var(--sim-surface-1)]">
                  <tr className="border-b border-[var(--sim-border)]">
                    <th className="w-12 border-r border-[var(--sim-border)] px-3 py-2 text-center text-[11px] font-medium text-[var(--sim-text-muted)]">
                      #
                    </th>
                    {activeTable.columns.map((col) => (
                      <th
                        key={col.id}
                        className="min-w-[160px] border-r border-[var(--sim-border)] px-3 py-2 font-medium text-[var(--sim-text-primary)]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate">{col.name}</span>
                          <span className="rounded bg-[var(--sim-surface-4)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--sim-text-muted)]">
                            {col.type}
                          </span>
                        </div>
                      </th>
                    ))}
                    <th className="w-12 px-2 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => setColumnsDrawerOpen(true)}
                        title="Manage columns"
                        className="inline-flex size-6 items-center justify-center rounded text-[var(--sim-text-icon)] hover:bg-[var(--sim-surface-hover)] hover:text-[var(--sim-text-primary)]"
                      >
                        <Plus className="size-3.5" />
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--sim-border)]/60">
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={activeTable.columns.length + 2}
                        className="py-12 text-center text-[13px] text-[var(--sim-text-muted)]"
                      >
                        {activeTable.rows.length === 0
                          ? 'No rows yet. Click "Add row" or import a CSV.'
                          : "No rows match the active filter."}
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((row, rIdx) => (
                      <tr
                        key={row.id}
                        className="group hover:bg-[var(--sim-surface-hover)]"
                      >
                        <td className="border-r border-[var(--sim-border)] px-3 py-2 text-center font-mono text-[11px] text-[var(--sim-text-muted)]">
                          {rIdx + 1}
                        </td>
                        {activeTable.columns.map((col) => {
                          const isEditing =
                            editingCell?.rowId === row.id &&
                            editingCell?.colName === col.name;
                          const raw = row.data[col.name];
                          const display =
                            raw === null || raw === undefined
                              ? ""
                              : typeof raw === "object"
                                ? JSON.stringify(raw)
                                : String(raw);

                          return (
                            <td
                              key={col.id}
                              onClick={() => {
                                if (!activeTable.security?.readOnly) {
                                  setEditingCell({
                                    rowId: row.id,
                                    colName: col.name,
                                    value: display,
                                  });
                                }
                              }}
                              className="max-w-[280px] cursor-text border-r border-[var(--sim-border)] px-3 py-2 align-middle"
                            >
                              {isEditing ? (
                                col.type === "boolean" ? (
                                  <select
                                    autoFocus
                                    value={editingCell.value || "false"}
                                    onChange={(e) =>
                                      void handleSaveCell(
                                        row.id,
                                        col,
                                        e.target.value,
                                      )
                                    }
                                    onBlur={() => setEditingCell(null)}
                                    className="h-6 w-full rounded border border-[var(--sim-brand-secondary)] bg-[var(--sim-surface-2)] px-1 text-[13px] text-[var(--sim-text-primary)] outline-none"
                                  >
                                    <option value="true">true</option>
                                    <option value="false">false</option>
                                  </select>
                                ) : (
                                  <input
                                    autoFocus
                                    type={
                                      col.type === "number"
                                        ? "number"
                                        : col.type === "date"
                                          ? "date"
                                          : "text"
                                    }
                                    value={editingCell.value}
                                    onChange={(e) =>
                                      setEditingCell({
                                        ...editingCell,
                                        value: e.target.value,
                                      })
                                    }
                                    onBlur={() =>
                                      void handleSaveCell(
                                        row.id,
                                        col,
                                        editingCell.value,
                                      )
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        e.preventDefault();
                                        void handleSaveCell(
                                          row.id,
                                          col,
                                          editingCell.value,
                                        );
                                      } else if (e.key === "Escape") {
                                        setEditingCell(null);
                                      }
                                    }}
                                    className="h-6 w-full rounded border border-[var(--sim-brand-secondary)] bg-[var(--sim-surface-2)] px-1.5 text-[13px] text-[var(--sim-text-primary)] outline-none"
                                  />
                                )
                              ) : (
                                <span
                                  className={cn(
                                    "block truncate",
                                    display === "" &&
                                      "text-[var(--sim-text-muted)]",
                                    col.type === "json" && "font-mono text-xs",
                                  )}
                                >
                                  {display || "—"}
                                </span>
                              )}
                            </td>
                          );
                        })}
                        <td className="px-2 py-2 text-center">
                          {!activeTable.security?.readOnly && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteRow(row.id)}
                              className="inline-flex size-6 items-center justify-center rounded text-[var(--sim-text-icon)] opacity-0 transition-opacity hover:bg-[var(--sim-surface-4)] hover:text-[var(--sim-text-error)] group-hover:opacity-100"
                              aria-label="Delete row"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {columnsDrawerOpen && (
              <aside className="flex w-[300px] shrink-0 flex-col border-l border-[var(--sim-border)] bg-[var(--sim-surface-1)]">
                <div className="flex items-center justify-between border-b border-[var(--sim-border)] px-4 py-3">
                  <span className="text-[13px] font-semibold">Columns</span>
                  <button
                    type="button"
                    onClick={() => setColumnsDrawerOpen(false)}
                    className="rounded p-1 text-[var(--sim-text-icon)] hover:bg-[var(--sim-surface-hover)]"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
                <div className="flex-1 space-y-2 overflow-y-auto p-3">
                  {activeTable.columns.map((col) => (
                    <div
                      key={col.id}
                      className="flex items-center gap-2 rounded-lg border border-[var(--sim-border)] bg-[var(--sim-surface-2)] p-2"
                    >
                      <input
                        type="text"
                        defaultValue={col.name}
                        onBlur={(e) => {
                          const nextName = e.target.value.trim();
                          if (nextName && nextName !== col.name) {
                            void handleUpdateColumns(
                              activeTable.columns.map((c) =>
                                c.id === col.id ? { ...c, name: nextName } : c,
                              ),
                            );
                          }
                        }}
                        className="min-w-0 flex-1 bg-transparent text-[13px] font-medium outline-none"
                      />
                      <select
                        value={col.type}
                        onChange={(e) =>
                          void handleUpdateColumns(
                            activeTable.columns.map((c) =>
                              c.id === col.id
                                ? {
                                    ...c,
                                    type: e.target.value as TableColumnType,
                                  }
                                : c,
                            ),
                          )
                        }
                        className="rounded border border-[var(--sim-border)] bg-[var(--sim-surface-3)] px-1.5 py-0.5 font-mono text-[11px] outline-none"
                      >
                        {COLUMN_TYPES.map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={activeTable.columns.length <= 1}
                        onClick={() =>
                          void handleUpdateColumns(
                            activeTable.columns.filter((c) => c.id !== col.id),
                          )
                        }
                        className="rounded p-1 text-[var(--sim-text-icon)] hover:text-[var(--sim-text-error)] disabled:opacity-30"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="border-t border-[var(--sim-border)] p-3">
                  <div className="mb-2 text-[11px] font-medium text-[var(--sim-text-muted)]">
                    Add column
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={newColName}
                      onChange={(e) => setNewColName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void handleAddColumn();
                      }}
                      placeholder="column_name"
                      className="h-7 min-w-0 flex-1 rounded-[6px] border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-2 text-[12.5px] outline-none"
                    />
                    <select
                      value={newColType}
                      onChange={(e) =>
                        setNewColType(e.target.value as TableColumnType)
                      }
                      className="h-7 rounded-[6px] border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-1.5 font-mono text-[11px] outline-none"
                    >
                      {COLUMN_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                    <SimChip
                      variant="primary"
                      onClick={() => void handleAddColumn()}
                    >
                      Add
                    </SimChip>
                  </div>
                </div>
              </aside>
            )}
          </div>
        </div>
      ) : (
        /* ============================================================
           TABLE LIST VIEW
           ============================================================ */
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sim-border)] bg-[var(--sim-bg)] px-4 py-2">
            <div className="flex h-7 w-full max-w-[280px] items-center gap-2 rounded-[7px] border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-2.5 focus-within:border-[var(--sim-text-muted)]">
              <Search className="size-[13.5px] shrink-0 text-[var(--sim-text-muted)]" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search tables..."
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
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <div className="relative flex min-h-0 flex-1 flex-col overflow-auto">
            <div
              role="row"
              className="sticky top-0 z-10 grid shrink-0 items-center border-b border-[var(--sim-border)] bg-[var(--sim-surface-1)] px-4 text-[12px] font-medium text-[var(--sim-text-muted)]"
              style={{
                gridTemplateColumns:
                  "minmax(0, 2.8fr) minmax(0, 0.7fr) minmax(0, 0.7fr) minmax(0, 1fr) minmax(0, 1fr) 44px",
              }}
            >
              <div className="py-2 pr-2">Name</div>
              <div className="px-2 py-2">Columns</div>
              <div className="px-2 py-2">Rows</div>
              <div className="px-2 py-2">Created</div>
              <div className="px-2 py-2">Last Updated</div>
              <div className="py-2" />
            </div>

            {loading ? (
              <div className="flex flex-1 items-center justify-center text-[13px] text-[var(--sim-text-muted)]">
                Loading tables…
              </div>
            ) : filteredEntries.length === 0 ? (
              searchTerm.trim() ? (
                <div className="flex flex-1 flex-col items-center justify-center px-6 py-8 text-center">
                  <p className="text-[13px] font-medium">No results</p>
                  <p className="mt-1 text-[13px] text-[var(--sim-text-muted)]">
                    No tables match "{searchTerm}".
                  </p>
                  <div className="mt-4">
                    <SimChip onClick={() => setSearchTerm("")}>
                      Clear search
                    </SimChip>
                  </div>
                </div>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center px-6 py-8 text-center">
                  <div className="mb-6 flex items-center justify-center">
                    <TablesEmptyGraphic />
                  </div>
                  <p className="text-[13px] font-medium text-[var(--sim-text-primary)]">
                    {currentFolderId ? "This folder is empty" : "Tables"}
                  </p>
                  <p className="mt-1 max-w-[260px] text-[13px] leading-5 text-[var(--sim-text-muted)]">
                    {currentFolderId
                      ? "Create a new table or sub-folder inside."
                      : "Store structured data and query it across your workspace."}
                  </p>
                  <div className="mt-4 flex items-center justify-center gap-2">
                    <SimChip onClick={() => csvInputRef.current?.click()}>
                      <Upload className="size-3.5" />
                      <span>Import CSV</span>
                    </SimChip>
                    <SimChip onClick={() => void handleCreateFolder()}>
                      <FolderPlus className="size-3.5" />
                      <span>New folder</span>
                    </SimChip>
                    <SimChip
                      variant="primary"
                      onClick={() => void handleCreateTable()}
                    >
                      <Plus className="size-3.5" />
                      <span>New table</span>
                    </SimChip>
                  </div>
                </div>
              )
            ) : (
              <div className="divide-y divide-[var(--sim-border)]/50">
                {filteredEntries.map((entry) => {
                  const isRenaming = renamingId === entry.id;

                  if (entry.kind === "folder") {
                    const fld = entry.folder;
                    return (
                      <div
                        key={entry.id}
                        onClick={() => {
                          if (!isRenaming) navigateToFolder(fld.id);
                        }}
                        className="group grid cursor-pointer items-center px-4 text-[13px] transition-colors hover:bg-[var(--sim-surface-hover)]"
                        style={{
                          gridTemplateColumns:
                            "minmax(0, 2.8fr) minmax(0, 0.7fr) minmax(0, 0.7fr) minmax(0, 1fr) minmax(0, 1fr) 44px",
                        }}
                      >
                        <div className="flex min-w-0 items-center gap-2.5 py-2.5 pr-2">
                          <Folder className="size-4 shrink-0 text-[var(--sim-text-icon)]" />
                          {isRenaming ? (
                            <input
                              autoFocus
                              value={renameValue}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => setRenameValue(e.target.value)}
                              onBlur={() => void handleRename(entry.id, renameValue)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  void handleRename(entry.id, renameValue);
                                } else if (e.key === "Escape") {
                                  setRenamingId(null);
                                }
                              }}
                              className="h-6 w-full max-w-[240px] rounded border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-1.5 text-[13px] outline-none"
                            />
                          ) : (
                            <span className="truncate font-medium">
                              {fld.name}
                            </span>
                          )}
                        </div>
                        <div className="px-2 py-2.5 text-[var(--sim-text-secondary)]">—</div>
                        <div className="px-2 py-2.5 text-[var(--sim-text-secondary)]">—</div>
                        <div className="truncate px-2 py-2.5 text-[var(--sim-text-secondary)]">
                          {formatRelativeTime(fld.createdAt)}
                        </div>
                        <div className="truncate px-2 py-2.5 text-[var(--sim-text-secondary)]">
                          {formatRelativeTime(fld.updatedAt)}
                        </div>
                        <div
                          className="flex items-center justify-center py-2.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button
                                type="button"
                                className="flex size-7 items-center justify-center rounded-md text-[var(--sim-text-icon)] opacity-0 transition-opacity hover:bg-[var(--sim-surface-4)] group-hover:opacity-100 data-[state=open]:opacity-100"
                              >
                                <MoreHorizontal className="size-4" />
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                              align="end"
                              className="w-40 border-[var(--sim-border)] bg-[var(--sim-surface-2)] text-[var(--sim-text-primary)]"
                            >
                              <DropdownMenuItem
                                onClick={() => navigateToFolder(fld.id)}
                                className="gap-2 text-[13px]"
                              >
                                <Folder className="size-3.5" />
                                Open
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => {
                                  setRenamingId(entry.id);
                                  setRenameValue(fld.name);
                                }}
                                className="gap-2 text-[13px]"
                              >
                                <Pencil className="size-3.5" />
                                Rename
                              </DropdownMenuItem>
                              <DropdownMenuSeparator className="bg-[var(--sim-border)]" />
                              <DropdownMenuItem
                                onClick={() => setDeleteTarget({ folder: fld })}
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
                  }

                  const tbl = entry.table;
                  return (
                    <div
                      key={tbl.id}
                      onClick={() => {
                        if (!isRenaming) {
                          const nextParams: Record<string, string> = { tableId: tbl.id };
                          if (currentFolderId) nextParams.folderId = currentFolderId;
                          setSearchParams(nextParams);
                        }
                      }}
                      className="group grid cursor-pointer items-center px-4 text-[13px] transition-colors hover:bg-[var(--sim-surface-hover)]"
                      style={{
                        gridTemplateColumns:
                          "minmax(0, 2.8fr) minmax(0, 0.7fr) minmax(0, 0.7fr) minmax(0, 1fr) minmax(0, 1fr) 44px",
                      }}
                    >
                      <div className="flex min-w-0 items-center gap-2.5 py-2.5 pr-2">
                        <Table2 className="size-4 shrink-0 text-[var(--sim-text-icon)]" />
                        {isRenaming ? (
                          <input
                            autoFocus
                            value={renameValue}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onBlur={() => void handleRename(tbl.id, renameValue)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                void handleRename(tbl.id, renameValue);
                              } else if (e.key === "Escape") {
                                setRenamingId(null);
                              }
                            }}
                            className="h-6 w-full max-w-[240px] rounded border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-1.5 text-[13px] outline-none"
                          />
                        ) : (
                          <span className="truncate font-medium">
                            {tbl.name}
                          </span>
                        )}
                      </div>
                      <div className="px-2 py-2.5 text-[var(--sim-text-secondary)]">
                        {tbl.columns.length}
                      </div>
                      <div className="px-2 py-2.5 text-[var(--sim-text-secondary)]">
                        {tbl.rows.length}
                      </div>
                      <div className="truncate px-2 py-2.5 text-[var(--sim-text-secondary)]">
                        {formatRelativeTime(tbl.createdAt)}
                      </div>
                      <div className="truncate px-2 py-2.5 text-[var(--sim-text-secondary)]">
                        {formatRelativeTime(tbl.updatedAt)}
                      </div>
                      <div
                        className="flex items-center justify-center py-2.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              className="flex size-7 items-center justify-center rounded-md text-[var(--sim-text-icon)] opacity-0 transition-opacity hover:bg-[var(--sim-surface-4)] group-hover:opacity-100 data-[state=open]:opacity-100"
                            >
                              <MoreHorizontal className="size-4" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            align="end"
                            className="w-40 border-[var(--sim-border)] bg-[var(--sim-surface-2)] text-[var(--sim-text-primary)]"
                          >
                            <DropdownMenuItem
                              onClick={() => {
                                const nextParams: Record<string, string> = { tableId: tbl.id };
                                if (currentFolderId) nextParams.folderId = currentFolderId;
                                setSearchParams(nextParams);
                              }}
                              className="gap-2 text-[13px]"
                            >
                              <Table2 className="size-3.5" />
                              Open
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => {
                                setRenamingId(tbl.id);
                                setRenameValue(tbl.name);
                              }}
                              className="gap-2 text-[13px]"
                            >
                              <Pencil className="size-3.5" />
                              Rename
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => exportTableToCsv(tbl)}
                              className="gap-2 text-[13px]"
                            >
                              <Download className="size-3.5" />
                              Export CSV
                            </DropdownMenuItem>
                            <DropdownMenuSeparator className="bg-[var(--sim-border)]" />
                            <DropdownMenuItem
                              onClick={() => setDeleteTarget({ table: tbl })}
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

      {/* Table Security Modal */}
      {securityModalOpen && activeTable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-[400px] rounded-xl border border-[var(--sim-border)] bg-[var(--sim-surface-2)] p-5 shadow-[var(--sim-shadow-overlay)]">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold">Table Security</h2>
              <button
                type="button"
                onClick={() => setSecurityModalOpen(false)}
                className="rounded p-1 text-[var(--sim-text-icon)] hover:bg-[var(--sim-surface-hover)]"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-[13px]">
              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[var(--sim-border)] bg-[var(--sim-surface-1)] p-3">
                <div>
                  <div className="font-medium">Read-only mode</div>
                  <div className="text-xs text-[var(--sim-text-muted)]">
                    Prevent editing or deleting rows
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(activeTable.security?.readOnly)}
                  onChange={async (e) => {
                    const res = await fetch(
                      appPath(`/api/tables/${activeTable.id}`),
                      {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          security: { readOnly: e.target.checked },
                        }),
                      },
                    );
                    if (res.ok) {
                      const json = (await res.json()) as {
                        table: WorkspaceTable;
                      };
                      setTables((prev) =>
                        prev.map((t) =>
                          t.id === json.table.id ? json.table : t,
                        ),
                      );
                    }
                  }}
                  className="size-4 accent-[var(--sim-brand-secondary)]"
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end">
              <SimChip
                variant="primary"
                onClick={() => setSecurityModalOpen(false)}
              >
                Done
              </SimChip>
            </div>
          </div>
        </div>
      )}

      {/* Delete confirmation modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-[380px] rounded-xl border border-[var(--sim-border)] bg-[var(--sim-surface-2)] p-5 shadow-[var(--sim-shadow-overlay)]">
            <h2 className="text-[15px] font-semibold">
              Delete {deleteTarget.folder?.name ?? deleteTarget.table?.name}?
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--sim-text-muted)]">
              This action cannot be undone and will permanently remove this item.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <SimChip
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </SimChip>
              <SimChip
                variant="destructive"
                disabled={deleting}
                onClick={() => void handleDeleteTarget()}
              >
                {deleting ? "Deleting…" : "Delete"}
              </SimChip>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SimChip({
  children,
  variant = "default",
  active,
  disabled,
  onClick,
}: {
  children: React.ReactNode;
  variant?: "default" | "primary" | "destructive";
  active?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-[7px] border px-2.5 text-[12.5px] font-medium transition-colors disabled:pointer-events-none disabled:opacity-50",
        variant === "primary" &&
          "border-transparent bg-[var(--sim-text-primary)] text-[var(--sim-text-inverse)] hover:opacity-90",
        variant === "destructive" &&
          "border-[var(--sim-border)] bg-[var(--sim-surface-2)] text-[var(--sim-text-error)] hover:bg-[var(--sim-surface-hover)]",
        variant === "default" &&
          (active
            ? "border-[var(--sim-text-muted)] bg-[var(--sim-surface-active)] text-[var(--sim-text-primary)]"
            : "border-[var(--sim-border)] bg-[var(--sim-surface-2)] text-[var(--sim-text-primary)] hover:bg-[var(--sim-surface-hover)]"),
      )}
    >
      {children}
    </button>
  );
}
