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
  ChevronDown,
  ChevronRight,
  Clock,
  Database,
  FileText,
  Folder,
  FolderPlus,
  Hash,
  MoreHorizontal,
  Pencil,
  Plug,
  Plus,
  Search,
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
  return [{ title: "Knowledge bases — GHOST" }];
}

interface KnowledgeFolderRecord {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: string;
  updatedAt: string;
}

interface KnowledgeChunk {
  id: string;
  documentId: string;
  content: string;
  tokenCount: number;
  chunkIndex: number;
  enabled: boolean;
}

interface KnowledgeDocument {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  tokenCount: number;
  chunkCount: number;
  enabled: boolean;
  createdAt: string;
}

interface KnowledgeConnector {
  id: string;
  type: "github" | "notion" | "google_drive" | "web";
  label: string;
  status: "connected" | "syncing" | "paused";
  lastSyncedAt: string;
}

interface KnowledgeBase {
  id: string;
  name: string;
  description: string;
  folderId?: string | null;
  chunkSize: number;
  chunkOverlap: number;
  documents: KnowledgeDocument[];
  chunks: KnowledgeChunk[];
  connectors: KnowledgeConnector[];
  createdAt: string;
  updatedAt: string;
}

type KbSortCol = "name" | "documents" | "tokens" | "created" | "updated";
type SortDirection = "asc" | "desc";

const SORT_OPTIONS: {
  id: KbSortCol;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "name", label: "Name", icon: Type },
  { id: "documents", label: "Documents", icon: FileText },
  { id: "tokens", label: "Tokens", icon: Hash },
  { id: "created", label: "Created", icon: Calendar },
  { id: "updated", label: "Last Updated", icon: Clock },
];

function formatTokenCount(count: number): string {
  if (count > 1000) return `${(count / 1000).toFixed(1)}k`;
  return count.toLocaleString();
}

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

// Exact Sim.ai isometric 3-slab SVG for Knowledge Bases empty state
const COS_30 = Math.cos(Math.PI / 6);
function projectIso(x: number, y: number, z: number): readonly [number, number] {
  return [(x - y) * COS_30, (x + y) * 0.5 - z];
}
function toIsoPath(pts: readonly (readonly [number, number])[]): string {
  return `${pts.map(([x, y], i) => `${i === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`).join(" ")} Z`;
}
const ISO_SLABS = [0, 90, 180].map((offset) => {
  const x0 = 0;
  const x1 = 208;
  const y0 = offset;
  const y1 = offset + 46;
  const z0 = 0;
  const z1 = 236;
  return {
    key: String(offset),
    top: toIsoPath([
      projectIso(x0, y0, z1),
      projectIso(x1, y0, z1),
      projectIso(x1, y1, z1),
      projectIso(x0, y1, z1),
    ]),
    right: toIsoPath([
      projectIso(x1, y0, z1),
      projectIso(x1, y1, z1),
      projectIso(x1, y1, z0),
      projectIso(x1, y0, z0),
    ]),
    left: toIsoPath([
      projectIso(x0, y1, z1),
      projectIso(x1, y1, z1),
      projectIso(x1, y1, z0),
      projectIso(x0, y1, z0),
    ]),
  };
});

function KnowledgeEmptyGraphic() {
  return (
    <svg
      viewBox="-210 -250 420 360"
      width={185}
      height={148}
      fill="none"
      aria-hidden="true"
      focusable="false"
      className="block max-w-none shrink-0 [-webkit-mask-image:linear-gradient(to_top,#000_58%,transparent_100%)] [mask-image:linear-gradient(to_top,#000_58%,transparent_100%)] [-webkit-mask-repeat:no-repeat] [mask-repeat:no-repeat]"
    >
      {ISO_SLABS.map((slab) => (
        <g
          key={slab.key}
          stroke="var(--sim-border)"
          strokeWidth={2}
          strokeLinejoin="round"
        >
          <path d={slab.left} fill="var(--sim-surface-3)" />
          <path d={slab.right} fill="var(--sim-surface-4)" />
          <path d={slab.top} fill="var(--sim-surface-2)" />
        </g>
      ))}
    </svg>
  );
}

export default function KnowledgePage() {
  useSetPageTitle("Knowledge bases");
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedKbId = searchParams.get("kbId");
  const currentFolderId = searchParams.get("folderId");

  const [folders, setFolders] = useState<KnowledgeFolderRecord[]>([]);
  const [bases, setBases] = useState<KnowledgeBase[]>([]);
  const [loading, setLoading] = useState(true);

  // List search & sort
  const [searchTerm, setSearchTerm] = useState("");
  const [sortColumn, setSortColumn] = useState<KbSortCol | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [breadcrumbRenaming, setBreadcrumbRenaming] = useState(false);
  const [breadcrumbRenameVal, setBreadcrumbRenameVal] = useState("");

  // Create KB Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createDesc, setCreateDesc] = useState("");
  const [createChunkSize, setCreateChunkSize] = useState(1024);
  const [createOverlap, setCreateOverlap] = useState(200);

  // Detail state
  const [activeTab, setActiveTab] = useState<
    "documents" | "search" | "connectors"
  >("documents");
  const [expandedDocId, setExpandedDocId] = useState<string | null>(null);
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [pasteFilename, setPasteFilename] = useState("notes.md");
  const [pasteContent, setPasteContent] = useState("");
  const [uploadingDoc, setUploadingDoc] = useState(false);

  // Search tab
  const [queryText, setQueryText] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<
    { chunk: KnowledgeChunk; documentName: string; score: number }[]
  >([]);

  // Connector modal
  const [connectorModalOpen, setConnectorModalOpen] = useState(false);
  const [connectorType, setConnectorType] = useState<
    "github" | "notion" | "google_drive" | "web"
  >("web");
  const [connectorLabel, setConnectorLabel] = useState("");

  // Delete modal
  const [deleteTarget, setDeleteTarget] = useState<{
    kb?: KnowledgeBase;
    folder?: KnowledgeFolderRecord;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const docFileInputRef = useRef<HTMLInputElement>(null);

  const fetchBases = useCallback(async () => {
    try {
      const res = await fetch(appPath("/api/knowledge"));
      if (!res.ok) throw new Error("Failed to load knowledge bases");
      const data = (await res.json()) as {
        folders?: KnowledgeFolderRecord[];
        knowledgeBases?: KnowledgeBase[];
      };
      setFolders(data.folders ?? []);
      setBases(data.knowledgeBases ?? []);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to load knowledge bases",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchBases();
  }, [fetchBases]);

  const activeKb = useMemo(
    () => bases.find((b) => b.id === selectedKbId) ?? null,
    [bases, selectedKbId],
  );

  const navigateToFolder = useCallback(
    (folderId: string | null) => {
      setSearchTerm("");
      if (folderId) setSearchParams({ folderId });
      else setSearchParams({});
    },
    [setSearchParams],
  );

  const handleCreateKb = async () => {
    try {
      const res = await fetch(appPath("/api/knowledge"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: createName.trim() || "Untitled Knowledge Base",
          description: createDesc.trim(),
          folderId: currentFolderId ?? null,
          chunkSize: createChunkSize,
          chunkOverlap: createOverlap,
        }),
      });
      if (!res.ok) throw new Error("Failed to create knowledge base");
      const json = (await res.json()) as { knowledgeBase: KnowledgeBase };
      setCreateOpen(false);
      setCreateName("");
      setCreateDesc("");
      await fetchBases();
      const nextParams: Record<string, string> = { kbId: json.knowledgeBase.id };
      if (currentFolderId) nextParams.folderId = currentFolderId;
      setSearchParams(nextParams);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to create knowledge base",
      );
    }
  };

  const handleCreateFolder = useCallback(async () => {
    try {
      const res = await fetch(appPath("/api/knowledge/folders"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "New folder",
          parentId: currentFolderId ?? null,
        }),
      });
      if (!res.ok) throw new Error("Failed to create folder");
      const data = (await res.json()) as { folder: KnowledgeFolderRecord };
      await fetchBases();
      setRenamingId(`folder_${data.folder.id}`);
      setRenameValue(data.folder.name);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to create folder",
      );
    }
  }, [currentFolderId, fetchBases]);

  const handleRename = useCallback(async (targetId: string, name: string) => {
    const trimmed = name.trim();
    setRenamingId(null);
    setBreadcrumbRenaming(false);
    if (!trimmed) return;
    try {
      if (targetId.startsWith("folder_")) {
        const folderId = targetId.replace("folder_", "");
        const res = await fetch(appPath(`/api/knowledge/folders/${folderId}`), {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: trimmed }),
        });
        if (!res.ok) throw new Error("Rename folder failed");
        const data = (await res.json()) as { folder: KnowledgeFolderRecord };
        setFolders((prev) =>
          prev.map((f) => (f.id === data.folder.id ? data.folder : f)),
        );
      } else {
        const res = await fetch(appPath(`/api/knowledge/${targetId}`), {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: trimmed }),
        });
        if (!res.ok) throw new Error("Rename failed");
        const json = (await res.json()) as { knowledgeBase: KnowledgeBase };
        setBases((prev) =>
          prev.map((k) =>
            k.id === json.knowledgeBase.id ? json.knowledgeBase : k,
          ),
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
          appPath(`/api/knowledge/folders/${deleteTarget.folder.id}`),
          { method: "DELETE" },
        );
        if (!res.ok) throw new Error("Delete folder failed");
      } else if (deleteTarget.kb) {
        const res = await fetch(
          appPath(`/api/knowledge/${deleteTarget.kb.id}`),
          { method: "DELETE" },
        );
        if (!res.ok) throw new Error("Delete failed");
        if (selectedKbId === deleteTarget.kb.id) {
          setSearchParams(currentFolderId ? { folderId: currentFolderId } : {});
        }
      }
      setDeleteTarget(null);
      await fetchBases();
      toast.success("Deleted successfully");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeleting(false);
    }
  };

  const handleUploadDocuments = async (files: File[]) => {
    if (!activeKb || files.length === 0 || uploadingDoc) return;
    setUploadingDoc(true);
    try {
      for (const f of files) {
        const form = new FormData();
        form.append("file", f);
        const res = await fetch(
          appPath(`/api/knowledge/${activeKb.id}/documents`),
          {
            method: "POST",
            body: form,
          },
        );
        if (!res.ok) throw new Error(`Failed to upload ${f.name}`);
      }
      await fetchBases();
      toast.success(
        files.length === 1
          ? `Indexed "${files[0]?.name ?? "document"}"`
          : `Indexed ${files.length} documents`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploadingDoc(false);
    }
  };

  const handlePasteDocument = async () => {
    if (!activeKb || !pasteContent.trim()) return;
    setUploadingDoc(true);
    try {
      const res = await fetch(
        appPath(`/api/knowledge/${activeKb.id}/documents`),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            filename: pasteFilename.trim() || "notes.md",
            content: pasteContent,
          }),
        },
      );
      if (!res.ok) throw new Error("Failed to add document");
      const json = (await res.json()) as { knowledgeBase: KnowledgeBase };
      setBases((prev) =>
        prev.map((k) =>
          k.id === json.knowledgeBase.id ? json.knowledgeBase : k,
        ),
      );
      setPasteModalOpen(false);
      setPasteContent("");
      toast.success("Document indexed & chunked");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add document");
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleDeleteDocument = async (docId: string) => {
    if (!activeKb) return;
    try {
      const res = await fetch(
        appPath(`/api/knowledge/${activeKb.id}/documents/${docId}`),
        { method: "DELETE" },
      );
      if (!res.ok) throw new Error("Failed to delete document");
      const json = (await res.json()) as { knowledgeBase: KnowledgeBase };
      setBases((prev) =>
        prev.map((k) =>
          k.id === json.knowledgeBase.id ? json.knowledgeBase : k,
        ),
      );
      toast.success("Document removed");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to delete document",
      );
    }
  };

  const handleSearch = async () => {
    if (!activeKb || !queryText.trim()) return;
    setSearching(true);
    try {
      const res = await fetch(appPath(`/api/knowledge/${activeKb.id}/search`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: queryText, topK: 8 }),
      });
      if (!res.ok) throw new Error("Search failed");
      const json = (await res.json()) as {
        results: { chunk: KnowledgeChunk; documentName: string; score: number }[];
      };
      setSearchResults(json.results ?? []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Search failed");
    } finally {
      setSearching(false);
    }
  };

  const handleAddConnector = async () => {
    if (!activeKb || !connectorLabel.trim()) return;
    const nextConnectors: KnowledgeConnector[] = [
      ...activeKb.connectors,
      {
        id: `con_${Math.random().toString(36).slice(2, 8)}`,
        type: connectorType,
        label: connectorLabel.trim(),
        status: "connected",
        lastSyncedAt: new Date().toISOString(),
      },
    ];
    try {
      const res = await fetch(appPath(`/api/knowledge/${activeKb.id}`), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ connectors: nextConnectors }),
      });
      if (!res.ok) throw new Error("Failed to add connector");
      const json = (await res.json()) as { knowledgeBase: KnowledgeBase };
      setBases((prev) =>
        prev.map((k) =>
          k.id === json.knowledgeBase.id ? json.knowledgeBase : k,
        ),
      );
      setConnectorModalOpen(false);
      setConnectorLabel("");
      toast.success("Connector added");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to add connector",
      );
    }
  };

  // Folder chain
  const folderChain = useMemo(() => {
    const chain: KnowledgeFolderRecord[] = [];
    let curId = currentFolderId;
    while (curId) {
      const f = folders.find((item) => item.id === curId);
      if (!f) break;
      chain.unshift(f);
      curId = f.parentId;
    }
    return chain;
  }, [folders, currentFolderId]);

  // Unified list of folders and knowledge bases in active view
  const filteredEntries = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const isSearching = q.length > 0;

    const visibleFolders = folders.filter((fld) => {
      if (!isSearching) return (fld.parentId ?? null) === (currentFolderId ?? null);
      return fld.name.toLowerCase().includes(q);
    });

    const visibleBases = bases.filter((kb) => {
      if (!isSearching && (kb.folderId ?? null) !== (currentFolderId ?? null)) return false;
      if (q && !kb.name.toLowerCase().includes(q)) return false;
      return true;
    });

    type Entry =
      | { kind: "folder"; id: string; folder: KnowledgeFolderRecord }
      | { kind: "kb"; id: string; kb: KnowledgeBase };

    const entries: Entry[] = [
      ...visibleFolders.map((fld) => ({ kind: "folder" as const, id: `folder_${fld.id}`, folder: fld })),
      ...visibleBases.map((kb) => ({ kind: "kb" as const, id: kb.id, kb })),
    ];

    const col = sortColumn ?? "updated";
    const dir = sortColumn ? (sortDirection === "asc" ? 1 : -1) : -1;

    entries.sort((a, b) => {
      if (!sortColumn && a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
      if (col === "documents") {
        const ad = a.kind === "folder" ? 0 : a.kb.documents.length;
        const bd = b.kind === "folder" ? 0 : b.kb.documents.length;
        return (ad - bd) * dir;
      }
      if (col === "tokens") {
        const at = a.kind === "folder" ? 0 : a.kb.documents.reduce((s, d) => s + d.tokenCount, 0);
        const bt = b.kind === "folder" ? 0 : b.kb.documents.reduce((s, d) => s + d.tokenCount, 0);
        return (at - bt) * dir;
      }
      if (col === "created") {
        const ad = new Date(a.kind === "folder" ? a.folder.createdAt : a.kb.createdAt).getTime();
        const bd = new Date(b.kind === "folder" ? b.folder.createdAt : b.kb.createdAt).getTime();
        return (ad - bd) * dir;
      }
      if (col === "updated") {
        const ad = new Date(a.kind === "folder" ? a.folder.updatedAt : a.kb.updatedAt).getTime();
        const bd = new Date(b.kind === "folder" ? b.folder.updatedAt : b.kb.updatedAt).getTime();
        return (ad - bd) * dir;
      }
      const an = a.kind === "folder" ? a.folder.name : a.kb.name;
      const bn = b.kind === "folder" ? b.folder.name : b.kb.name;
      return an.localeCompare(bn) * dir;
    });

    return entries;
  }, [folders, bases, currentFolderId, searchTerm, sortColumn, sortDirection]);

  return (
    <div className="sim-scope relative flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-[var(--sim-bg)] text-[var(--sim-text-primary)]">
      <input
        ref={docFileInputRef}
        type="file"
        multiple
        accept=".txt,.md,.json,.csv,.ts,.tsx,.js,.py,.html"
        className="hidden"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (picked.length > 0) void handleUploadDocuments(picked);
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
            <Database className="size-3.5 text-[var(--sim-text-icon)]" />
            <span>Knowledge bases</span>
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

          {selectedKbId && activeKb && (
            <span className="flex items-center gap-1.5 overflow-hidden">
              <span className="select-none text-sm text-[var(--sim-text-icon)]">/</span>
              {breadcrumbRenaming ? (
                <input
                  autoFocus
                  value={breadcrumbRenameVal}
                  onChange={(e) => setBreadcrumbRenameVal(e.target.value)}
                  onBlur={() =>
                    void handleRename(activeKb.id, breadcrumbRenameVal)
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleRename(activeKb.id, breadcrumbRenameVal);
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
                      <span className="truncate">{activeKb.name}</span>
                      <ChevronDown className="size-3.5 shrink-0 text-[var(--sim-text-icon)]" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="start"
                    className="w-44 border-[var(--sim-border)] bg-[var(--sim-surface-2)] text-[var(--sim-text-primary)]"
                  >
                    <DropdownMenuItem
                      onClick={() => {
                        setBreadcrumbRenameVal(activeKb.name);
                        setBreadcrumbRenaming(true);
                      }}
                      className="gap-2 text-[13px]"
                    >
                      <Pencil className="size-3.5" />
                      Rename
                    </DropdownMenuItem>
                    <DropdownMenuSeparator className="bg-[var(--sim-border)]" />
                    <DropdownMenuItem
                      onClick={() => setDeleteTarget({ kb: activeKb })}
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

        {/* Right Header Actions (Sim.ai Order: New folder | New base) */}
        <div className="flex shrink-0 items-center gap-2">
          {selectedKbId && activeKb ? (
            <>
              <SimChip onClick={() => setPasteModalOpen(true)}>
                <Plus className="size-3.5" />
                <span>Paste text</span>
              </SimChip>
              <SimChip
                variant="primary"
                disabled={uploadingDoc}
                onClick={() => docFileInputRef.current?.click()}
              >
                <Upload className="size-3.5" />
                <span>{uploadingDoc ? "Indexing…" : "Upload documents"}</span>
              </SimChip>
            </>
          ) : (
            <>
              <SimChip onClick={() => void handleCreateFolder()}>
                <FolderPlus className="size-3.5" />
                <span>New folder</span>
              </SimChip>
              <SimChip variant="primary" onClick={() => setCreateOpen(true)}>
                <Plus className="size-3.5" />
                <span>New base</span>
              </SimChip>
            </>
          )}
          <AgentToggleButton className="hidden size-7 rounded-[7px] text-[var(--sim-text-icon)] hover:bg-[var(--sim-surface-hover)] hover:text-[var(--sim-text-primary)] md:inline-flex" />
        </div>
      </header>

      {/* ============================================================
          BODY: DETAIL VIEW OR LIST VIEW
         ============================================================ */}
      {selectedKbId && activeKb ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--sim-border)] bg-[var(--sim-surface-1)] px-4 py-2">
            <div className="flex items-center gap-1 rounded-lg border border-[var(--sim-border)] bg-[var(--sim-surface-3)] p-0.5">
              {(["documents", "search", "connectors"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors",
                    activeTab === tab
                      ? "bg-[var(--sim-surface-2)] text-[var(--sim-text-primary)] shadow-[var(--sim-shadow-subtle)]"
                      : "text-[var(--sim-text-tertiary)] hover:text-[var(--sim-text-primary)]",
                  )}
                >
                  {tab}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-4 text-xs text-[var(--sim-text-muted)]">
              <span>{activeKb.documents.length} docs</span>
              <span>{activeKb.chunks.length} chunks</span>
              <span>
                {formatTokenCount(
                  activeKb.documents.reduce((s, d) => s + d.tokenCount, 0),
                )}{" "}
                tokens
              </span>
              <span className="hidden sm:inline">
                Chunk: {activeKb.chunkSize} / {activeKb.chunkOverlap}
              </span>
            </div>
          </div>

          <div className="flex-1 overflow-auto p-4">
            {activeTab === "documents" &&
              (activeKb.documents.length === 0 ? (
                <div className="flex h-full min-h-[280px] flex-col items-center justify-center text-center">
                  <FileText className="mb-3 size-8 text-[var(--sim-text-muted)]" />
                  <p className="text-[13px] font-medium">No documents yet</p>
                  <p className="mt-1 max-w-[280px] text-[13px] text-[var(--sim-text-muted)]">
                    Upload markdown, text, or code files to automatically split
                    them into searchable chunks.
                  </p>
                  <div className="mt-4 flex items-center gap-2">
                    <SimChip
                      variant="primary"
                      onClick={() => docFileInputRef.current?.click()}
                    >
                      <Upload className="size-3.5" />
                      <span>Upload documents</span>
                    </SimChip>
                    <SimChip onClick={() => setPasteModalOpen(true)}>
                      <Plus className="size-3.5" />
                      <span>Paste text</span>
                    </SimChip>
                  </div>
                </div>
              ) : (
                <div className="mx-auto max-w-4xl space-y-2">
                  {activeKb.documents.map((doc) => {
                    const isExpanded = expandedDocId === doc.id;
                    const docChunks = activeKb.chunks.filter(
                      (c) => c.documentId === doc.id,
                    );
                    return (
                      <div
                        key={doc.id}
                        className="rounded-xl border border-[var(--sim-border)] bg-[var(--sim-surface-2)] overflow-hidden"
                      >
                        <div
                          onClick={() =>
                            setExpandedDocId(isExpanded ? null : doc.id)
                          }
                          className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--sim-surface-hover)]"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <ChevronRight
                              className={cn(
                                "size-4 shrink-0 text-[var(--sim-text-icon)] transition-transform",
                                isExpanded && "rotate-90",
                              )}
                            />
                            <FileText className="size-4 shrink-0 text-[var(--sim-text-icon)]" />
                            <span className="truncate text-[13px] font-medium">
                              {doc.filename}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-4 text-xs text-[var(--sim-text-muted)]">
                            <span>{doc.chunkCount} chunks</span>
                            <span>{formatTokenCount(doc.tokenCount)} tok</span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleDeleteDocument(doc.id);
                              }}
                              className="rounded p-1 text-[var(--sim-text-icon)] hover:bg-[var(--sim-surface-4)] hover:text-[var(--sim-text-error)]"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="divide-y divide-[var(--sim-border)]/60 border-t border-[var(--sim-border)] bg-[var(--sim-surface-1)]">
                            {docChunks.map((chunk) => (
                              <div key={chunk.id} className="p-3 text-xs">
                                <div className="mb-1 flex items-center justify-between text-[11px] text-[var(--sim-text-muted)]">
                                  <span className="font-mono">
                                    Chunk #{chunk.chunkIndex + 1}
                                  </span>
                                  <span>{chunk.tokenCount} tokens</span>
                                </div>
                                <pre className="whitespace-pre-wrap font-mono text-[12px] leading-relaxed text-[var(--sim-text-body)]">
                                  {chunk.content}
                                </pre>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}

            {activeTab === "search" && (
              <div className="mx-auto max-w-3xl space-y-4">
                <div className="flex items-center gap-2">
                  <div className="flex h-9 flex-1 items-center gap-2 rounded-lg border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-3">
                    <Search className="size-4 text-[var(--sim-text-muted)]" />
                    <input
                      type="text"
                      value={queryText}
                      onChange={(e) => setQueryText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void handleSearch();
                      }}
                      placeholder="Test keyword search across indexed chunks..."
                      className="w-full bg-transparent text-[13px] outline-none placeholder:text-[var(--sim-text-muted)]"
                    />
                  </div>
                  <SimChip
                    variant="primary"
                    disabled={searching}
                    onClick={() => void handleSearch()}
                  >
                    {searching ? "Searching…" : "Search"}
                  </SimChip>
                </div>

                {searchResults.length > 0 ? (
                  <div className="space-y-2.5">
                    {searchResults.map((res) => (
                      <div
                        key={res.chunk.id}
                        className="rounded-xl border border-[var(--sim-border)] bg-[var(--sim-surface-2)] p-3.5"
                      >
                        <div className="mb-1.5 flex items-center justify-between text-xs">
                          <span className="font-medium text-[var(--sim-text-primary)]">
                            {res.documentName} · Chunk #{res.chunk.chunkIndex + 1}
                          </span>
                          <span className="rounded bg-[var(--sim-surface-4)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--sim-brand-secondary)]">
                            score {(res.score * 100).toFixed(0)}%
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap text-[12.5px] leading-relaxed text-[var(--sim-text-body)]">
                          {res.chunk.content}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="py-8 text-center text-[13px] text-[var(--sim-text-muted)]">
                    Enter a query to test chunk retrieval.
                  </p>
                )}
              </div>
            )}

            {activeTab === "connectors" && (
              <div className="mx-auto max-w-3xl space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-[13px] font-semibold">Connectors</h3>
                    <p className="text-xs text-[var(--sim-text-muted)]">
                      Connect external sources to sync into this knowledge base.
                    </p>
                  </div>
                  <SimChip
                    variant="primary"
                    onClick={() => setConnectorModalOpen(true)}
                  >
                    <Plus className="size-3.5" />
                    <span>Add connector</span>
                  </SimChip>
                </div>

                {activeKb.connectors.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[var(--sim-border)] py-10 text-center text-[13px] text-[var(--sim-text-muted)]">
                    No connectors configured.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {activeKb.connectors.map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between rounded-xl border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-4 py-3 text-[13px]"
                      >
                        <div className="flex items-center gap-2.5">
                          <Plug className="size-4 text-[var(--sim-text-icon)]" />
                          <span className="font-medium">{c.label}</span>
                          <span className="rounded bg-[var(--sim-surface-4)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--sim-text-muted)]">
                            {c.type}
                          </span>
                        </div>
                        <span className="text-xs text-[var(--sim-text-success)]">
                          {c.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ============================================================
           KNOWLEDGE BASES LIST VIEW
           ============================================================ */
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sim-border)] bg-[var(--sim-bg)] px-4 py-2">
            <div className="flex h-7 w-full max-w-[280px] items-center gap-2 rounded-[7px] border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-2.5 focus-within:border-[var(--sim-text-muted)]">
              <Search className="size-[13.5px] shrink-0 text-[var(--sim-text-muted)]" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search knowledge bases..."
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
                  "minmax(0, 2.5fr) minmax(0, 0.7fr) minmax(0, 0.7fr) minmax(0, 0.8fr) minmax(0, 1fr) minmax(0, 1fr) 44px",
              }}
            >
              <div className="py-2 pr-2">Name</div>
              <div className="px-2 py-2">Documents</div>
              <div className="px-2 py-2">Tokens</div>
              <div className="px-2 py-2">Connectors</div>
              <div className="px-2 py-2">Created</div>
              <div className="px-2 py-2">Last Updated</div>
              <div className="py-2" />
            </div>

            {loading ? (
              <div className="flex flex-1 items-center justify-center text-[13px] text-[var(--sim-text-muted)]">
                Loading knowledge bases…
              </div>
            ) : filteredEntries.length === 0 ? (
              searchTerm.trim() ? (
                <div className="flex flex-1 flex-col items-center justify-center px-6 py-8 text-center">
                  <p className="text-[13px] font-medium">No results</p>
                  <p className="mt-1 text-[13px] text-[var(--sim-text-muted)]">
                    No knowledge bases match "{searchTerm}".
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
                    <KnowledgeEmptyGraphic />
                  </div>
                  <p className="text-[13px] font-medium text-[var(--sim-text-primary)]">
                    {currentFolderId ? "This folder is empty" : "Knowledge bases"}
                  </p>
                  <p className="mt-1 max-w-[260px] text-[13px] leading-5 text-[var(--sim-text-muted)]">
                    {currentFolderId
                      ? "Create a new knowledge base or sub-folder inside."
                      : "Upload documents and chunk them for fast retrieval."}
                  </p>
                  <div className="mt-4 flex items-center justify-center gap-2">
                    <SimChip onClick={() => void handleCreateFolder()}>
                      <FolderPlus className="size-3.5" />
                      <span>New folder</span>
                    </SimChip>
                    <SimChip
                      variant="primary"
                      onClick={() => setCreateOpen(true)}
                    >
                      <Plus className="size-3.5" />
                      <span>New base</span>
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
                            "minmax(0, 2.5fr) minmax(0, 0.7fr) minmax(0, 0.7fr) minmax(0, 0.8fr) minmax(0, 1fr) minmax(0, 1fr) 44px",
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

                  const kb = entry.kb;
                  const totalTokens = kb.documents.reduce(
                    (s, d) => s + d.tokenCount,
                    0,
                  );
                  return (
                    <div
                      key={kb.id}
                      onClick={() => {
                        if (!isRenaming) {
                          const nextParams: Record<string, string> = { kbId: kb.id };
                          if (currentFolderId) nextParams.folderId = currentFolderId;
                          setSearchParams(nextParams);
                        }
                      }}
                      className="group grid cursor-pointer items-center px-4 text-[13px] transition-colors hover:bg-[var(--sim-surface-hover)]"
                      style={{
                        gridTemplateColumns:
                          "minmax(0, 2.5fr) minmax(0, 0.7fr) minmax(0, 0.7fr) minmax(0, 0.8fr) minmax(0, 1fr) minmax(0, 1fr) 44px",
                      }}
                    >
                      <div className="flex min-w-0 items-center gap-2.5 py-2.5 pr-2">
                        <Database className="size-4 shrink-0 text-[var(--sim-text-icon)]" />
                        {isRenaming ? (
                          <input
                            autoFocus
                            value={renameValue}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onBlur={() => void handleRename(kb.id, renameValue)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                void handleRename(kb.id, renameValue);
                              } else if (e.key === "Escape") {
                                setRenamingId(null);
                              }
                            }}
                            className="h-6 w-full max-w-[240px] rounded border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-1.5 text-[13px] outline-none"
                          />
                        ) : (
                          <span className="truncate font-medium">
                            {kb.name}
                          </span>
                        )}
                      </div>
                      <div className="px-2 py-2.5 text-[var(--sim-text-secondary)]">
                        {kb.documents.length}
                      </div>
                      <div className="px-2 py-2.5 text-[var(--sim-text-secondary)]">
                        {formatTokenCount(totalTokens)}
                      </div>
                      <div className="px-2 py-2.5 text-[var(--sim-text-secondary)]">
                        {kb.connectors.length || "—"}
                      </div>
                      <div className="truncate px-2 py-2.5 text-[var(--sim-text-secondary)]">
                        {formatRelativeTime(kb.createdAt)}
                      </div>
                      <div className="truncate px-2 py-2.5 text-[var(--sim-text-secondary)]">
                        {formatRelativeTime(kb.updatedAt)}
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
                                const nextParams: Record<string, string> = { kbId: kb.id };
                                if (currentFolderId) nextParams.folderId = currentFolderId;
                                setSearchParams(nextParams);
                              }}
                              className="gap-2 text-[13px]"
                            >
                              <Database className="size-3.5" />
                              Open
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => {
                                setRenamingId(kb.id);
                                setRenameValue(kb.name);
                              }}
                              className="gap-2 text-[13px]"
                            >
                              <Pencil className="size-3.5" />
                              Rename
                            </DropdownMenuItem>
                            <DropdownMenuSeparator className="bg-[var(--sim-border)]" />
                            <DropdownMenuItem
                              onClick={() => setDeleteTarget({ kb })}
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

      {/* Create Knowledge Base Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-[440px] rounded-xl border border-[var(--sim-border)] bg-[var(--sim-surface-2)] p-5 shadow-[var(--sim-shadow-overlay)]">
            <h2 className="text-[15px] font-semibold">Create knowledge base</h2>
            <div className="mt-4 space-y-3 text-[13px]">
              <div>
                <label className="mb-1 block text-xs text-[var(--sim-text-muted)]">
                  Name
                </label>
                <input
                  autoFocus
                  type="text"
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  placeholder="Product Documentation"
                  className="h-8 w-full rounded-lg border border-[var(--sim-border)] bg-[var(--sim-surface-1)] px-2.5 outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[var(--sim-text-muted)]">
                  Description
                </label>
                <input
                  type="text"
                  value={createDesc}
                  onChange={(e) => setCreateDesc(e.target.value)}
                  placeholder="Optional description..."
                  className="h-8 w-full rounded-lg border border-[var(--sim-border)] bg-[var(--sim-surface-1)] px-2.5 outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-[var(--sim-text-muted)]">
                    Chunk size (chars)
                  </label>
                  <input
                    type="number"
                    value={createChunkSize}
                    onChange={(e) => setCreateChunkSize(Number(e.target.value))}
                    className="h-8 w-full rounded-lg border border-[var(--sim-border)] bg-[var(--sim-surface-1)] px-2.5 outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[var(--sim-text-muted)]">
                    Overlap (chars)
                  </label>
                  <input
                    type="number"
                    value={createOverlap}
                    onChange={(e) => setCreateOverlap(Number(e.target.value))}
                    className="h-8 w-full rounded-lg border border-[var(--sim-border)] bg-[var(--sim-surface-1)] px-2.5 outline-none"
                  />
                </div>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <SimChip onClick={() => setCreateOpen(false)}>Cancel</SimChip>
              <SimChip variant="primary" onClick={() => void handleCreateKb()}>
                Create
              </SimChip>
            </div>
          </div>
        </div>
      )}

      {/* Paste Document Modal */}
      {pasteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-[520px] rounded-xl border border-[var(--sim-border)] bg-[var(--sim-surface-2)] p-5 shadow-[var(--sim-shadow-overlay)]">
            <h2 className="text-[15px] font-semibold">Add text document</h2>
            <div className="mt-4 space-y-3 text-[13px]">
              <input
                type="text"
                value={pasteFilename}
                onChange={(e) => setPasteFilename(e.target.value)}
                placeholder="notes.md"
                className="h-8 w-full rounded-lg border border-[var(--sim-border)] bg-[var(--sim-surface-1)] px-2.5 outline-none"
              />
              <textarea
                rows={8}
                value={pasteContent}
                onChange={(e) => setPasteContent(e.target.value)}
                placeholder="Paste markdown or plain text content..."
                className="w-full rounded-lg border border-[var(--sim-border)] bg-[var(--sim-surface-1)] p-2.5 font-mono text-xs outline-none"
              />
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <SimChip onClick={() => setPasteModalOpen(false)}>Cancel</SimChip>
              <SimChip
                variant="primary"
                disabled={uploadingDoc || !pasteContent.trim()}
                onClick={() => void handlePasteDocument()}
              >
                {uploadingDoc ? "Indexing…" : "Index document"}
              </SimChip>
            </div>
          </div>
        </div>
      )}

      {/* Add Connector Modal */}
      {connectorModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-[400px] rounded-xl border border-[var(--sim-border)] bg-[var(--sim-surface-2)] p-5 shadow-[var(--sim-shadow-overlay)]">
            <h2 className="text-[15px] font-semibold">Add connector</h2>
            <div className="mt-4 space-y-3 text-[13px]">
              <select
                value={connectorType}
                onChange={(e) =>
                  setConnectorType(
                    e.target.value as
                      | "github"
                      | "notion"
                      | "google_drive"
                      | "web",
                  )
                }
                className="h-8 w-full rounded-lg border border-[var(--sim-border)] bg-[var(--sim-surface-1)] px-2.5 outline-none"
              >
                <option value="web">Web URL</option>
                <option value="github">GitHub</option>
                <option value="notion">Notion</option>
                <option value="google_drive">Google Drive</option>
              </select>
              <input
                type="text"
                value={connectorLabel}
                onChange={(e) => setConnectorLabel(e.target.value)}
                placeholder="e.g. https://docs.example.com or org/repo"
                className="h-8 w-full rounded-lg border border-[var(--sim-border)] bg-[var(--sim-surface-1)] px-2.5 outline-none"
              />
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <SimChip onClick={() => setConnectorModalOpen(false)}>
                Cancel
              </SimChip>
              <SimChip
                variant="primary"
                onClick={() => void handleAddConnector()}
              >
                Connect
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
              Delete {deleteTarget.folder?.name ?? deleteTarget.kb?.name}?
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--sim-text-muted)]">
              This will permanently delete this item.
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
  disabled,
  onClick,
}: {
  children: React.ReactNode;
  variant?: "default" | "primary" | "destructive";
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
          "border-[var(--sim-border)] bg-[var(--sim-surface-2)] text-[var(--sim-text-primary)] hover:bg-[var(--sim-surface-hover)]",
      )}
    >
      {children}
    </button>
  );
}
