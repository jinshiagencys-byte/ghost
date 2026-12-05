import {
  type DragEvent,
  useCallback,
  useEffect,
  lazy,
  useMemo,
  useRef,
  useState,
  Suspense,
} from "react";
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
  Clock,
  Copy,
  Download,
  File as FileIcon,
  FileCode,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  ListFilter,
  MoreHorizontal,
  Pencil,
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
import {
  type FileRecord,
  RichMarkdownEditor,
  type SaveStatus,
} from "@/components/files/RichMarkdownEditor";
import { cn } from "@/lib/utils";

const PdfPreview = lazy(() =>
  import("@/components/files/PdfPreview").then((module) => ({
    default: module.PdfPreview,
  })),
);

export function meta() {
  return [{ title: "Files — GHOST" }];
}

interface FolderRecord {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: string;
  updatedAt: string;
}

interface ExtendedFileRecord extends FileRecord {
  folderId?: string | null;
}

type SortColumn = "name" | "size" | "type" | "created" | "updated";
type SortDirection = "asc" | "desc";

interface UploadProgress {
  percent: number;
}

function uploadFileWithProgress(
  url: string,
  file: File,
  onProgress: (loaded: number, total: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append("file", file);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) onProgress(event.loaded, event.total);
    });
    xhr.addEventListener("load", () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(`Failed to upload ${file.name}`));
      }
    });
    xhr.addEventListener("error", () => {
      reject(new Error(`Network error while uploading ${file.name}`));
    });
    xhr.addEventListener("abort", () => {
      reject(new Error(`Upload aborted: ${file.name}`));
    });
    xhr.send(form);
  });
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return idx === 0
    ? `${val} ${units[idx]}`
    : `${val < 10 ? val.toFixed(1) : Math.round(val)} ${units[idx]}`;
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

function fileTypeLabel(mime: string, name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith(".md") || mime === "text/markdown") return "Markdown";
  if (lower.endsWith(".json") || mime === "application/json") return "JSON";
  if (lower.endsWith(".csv") || mime === "text/csv") return "CSV";
  if (lower.endsWith(".html") || lower.endsWith(".htm")) return "HTML";
  if (lower.endsWith(".ts") || lower.endsWith(".tsx")) return "TypeScript";
  if (lower.endsWith(".js") || lower.endsWith(".jsx")) return "JavaScript";
  if (lower.endsWith(".py")) return "Python";
  if (mime.startsWith("image/")) return "Image";
  if (mime === "application/pdf" || lower.endsWith(".pdf")) return "PDF";
  return "Text";
}

function isPdfFile(file: FileRecord): boolean {
  return (
    file.mimeType === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")
  );
}

function getFileIcon(mime: string, name: string) {
  const lower = name.toLowerCase();
  if (lower.endsWith(".csv") || lower.endsWith(".xlsx")) return FileSpreadsheet;
  if (
    lower.endsWith(".json") ||
    lower.endsWith(".ts") ||
    lower.endsWith(".tsx") ||
    lower.endsWith(".js") ||
    lower.endsWith(".py") ||
    lower.endsWith(".html")
  ) {
    return FileCode;
  }
  if (lower.endsWith(".md") || mime.startsWith("text/")) return FileText;
  return FileIcon;
}

const FOLDER_BACK_PATH = [
  "M 22 34",
  "H 66",
  "Q 72 34 75.5 38",
  "L 82.5 46",
  "Q 86 50 92 50",
  "H 178",
  "Q 188 50 188 60",
  "V 140",
  "Q 188 150 178 150",
  "H 22",
  "Q 12 150 12 140",
  "V 44",
  "Q 12 34 22 34",
  "Z",
].join(" ");

function FilesEmptyGraphic() {
  return (
    <svg
      viewBox="0 0 200 160"
      width={185}
      height={148}
      fill="none"
      aria-hidden="true"
      focusable="false"
      className="block max-w-none shrink-0 [-webkit-mask-image:linear-gradient(to_top,#000_58%,transparent_100%)] [mask-image:linear-gradient(to_top,#000_58%,transparent_100%)] [-webkit-mask-repeat:no-repeat] [mask-repeat:no-repeat]"
    >
      <path
        d={FOLDER_BACK_PATH}
        fill="var(--sim-surface-4)"
        stroke="var(--sim-border)"
        strokeWidth={1.1}
        strokeLinejoin="round"
      />
      <rect
        x="34"
        y="56"
        width="132"
        height="84"
        rx="5"
        fill="var(--sim-surface-2)"
        stroke="var(--sim-border)"
        strokeWidth={1.1}
        strokeLinejoin="round"
      />
      <rect
        x="26"
        y="64"
        width="148"
        height="76"
        rx="5"
        fill="var(--sim-surface-2)"
        stroke="var(--sim-border)"
        strokeWidth={1.1}
        strokeLinejoin="round"
      />
      <rect
        x="12"
        y="74"
        width="176"
        height="76"
        rx="10"
        fill="var(--sim-surface-2)"
        stroke="var(--sim-border)"
        strokeWidth={1.1}
        strokeLinejoin="round"
      />
    </svg>
  );
}

const SORT_OPTIONS: {
  id: SortColumn;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "name", label: "Name", icon: Type },
  { id: "size", label: "Size", icon: HardDrive },
  { id: "type", label: "Type", icon: FileIcon },
  { id: "created", label: "Created", icon: Calendar },
  { id: "updated", label: "Last Updated", icon: Clock },
];

export default function FilesPage() {
  useSetPageTitle("Files");
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedFileId = searchParams.get("fileId");
  const currentFolderId = searchParams.get("folderId");

  const [folders, setFolders] = useState<FolderRecord[]>([]);
  const [files, setFiles] = useState<ExtendedFileRecord[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  const [selectedDetail, setSelectedDetail] = useState<{
    file: ExtendedFileRecord;
    content: string;
  } | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [isDirty, setIsDirty] = useState(false);
  const saveRef = useRef<(() => Promise<void>) | null>(null);

  // Search, filter, sort
  const [searchTerm, setSearchTerm] = useState("");
  const [typeFilter, setTypeFilter] = useState<string[]>([]);
  const [sortColumn, setSortColumn] = useState<SortColumn | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");

  // Selection
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Inline rename
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameSaving, setRenameSaving] = useState(false);
  const [breadcrumbRenaming, setBreadcrumbRenaming] = useState(false);
  const [breadcrumbRenameVal, setBreadcrumbRenameVal] = useState("");

  // Upload & drag-drop
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(
    null,
  );
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const dragDepthRef = useRef(0);
  const [copiedLink, setCopiedLink] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<{
    fileIds: string[];
    folderIds: string[];
    label: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchFiles = useCallback(async () => {
    try {
      const res = await fetch(appPath("/api/files"));
      if (!res.ok) throw new Error("Failed to load files");
      const data = (await res.json()) as {
        folders?: FolderRecord[];
        files?: ExtendedFileRecord[];
      };
      setFolders(data.folders ?? []);
      setFiles(data.files ?? []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load files");
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void fetchFiles();
  }, [fetchFiles]);

  // Load selected file detail
  useEffect(() => {
    if (!selectedFileId) {
      setSelectedDetail(null);
      setIsDirty(false);
      setSaveStatus("idle");
      return;
    }
    setLoadingDetail(true);
    void fetch(appPath(`/api/files/${selectedFileId}`))
      .then(async (res) => {
        if (!res.ok) throw new Error("File not found");
        return (await res.json()) as { file: ExtendedFileRecord; content: string };
      })
      .then((data) => {
        setSelectedDetail(data);
        setSaveStatus("idle");
      })
      .catch((err) => {
        toast.error(err instanceof Error ? err.message : "Could not load file");
        setSearchParams(currentFolderId ? { folderId: currentFolderId } : {});
      })
      .finally(() => setLoadingDetail(false));
  }, [selectedFileId, currentFolderId, setSearchParams]);

  // Global Cmd/Ctrl+S in editor
  useEffect(() => {
    if (!selectedFileId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void saveRef.current?.();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedFileId]);

  const openFile = useCallback(
    (id: string) => {
      const params: Record<string, string> = { fileId: id };
      if (currentFolderId) params.folderId = currentFolderId;
      setSearchParams(params);
    },
    [currentFolderId, setSearchParams],
  );

  const closeFile = useCallback(async () => {
    if (isDirty && saveRef.current) {
      await saveRef.current();
    }
    setSearchParams(currentFolderId ? { folderId: currentFolderId } : {});
  }, [isDirty, currentFolderId, setSearchParams]);

  const navigateToFolder = useCallback(
    (folderId: string | null) => {
      setSelectedIds(new Set());
      setSearchTerm("");
      if (folderId) setSearchParams({ folderId });
      else setSearchParams({});
    },
    [setSearchParams],
  );

  const handleCreateFile = useCallback(async () => {
    try {
      const existingNames = new Set(files.map((f) => f.name.toLowerCase()));
      let candidate = "untitled.md";
      let n = 1;
      while (existingNames.has(candidate.toLowerCase())) {
        candidate = `untitled-${n++}.md`;
      }
      const res = await fetch(appPath("/api/files"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: candidate,
          content: "",
          folderId: currentFolderId ?? null,
        }),
      });
      if (!res.ok) throw new Error("Failed to create file");
      const data = (await res.json()) as { file: ExtendedFileRecord };
      await fetchFiles();
      openFile(data.file.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create file");
    }
  }, [files, currentFolderId, fetchFiles, openFile]);

  const handleCreateFolder = useCallback(async () => {
    try {
      const res = await fetch(appPath("/api/files/folders"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "New folder",
          parentId: currentFolderId ?? null,
        }),
      });
      if (!res.ok) throw new Error("Failed to create folder");
      const data = (await res.json()) as { folder: FolderRecord };
      await fetchFiles();
      setRenamingId(`folder_${data.folder.id}`);
      setRenameValue(data.folder.name);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create folder");
    }
  }, [currentFolderId, fetchFiles]);

  const handleUploadFiles = useCallback(
    async (fileList: File[]) => {
      if (fileList.length === 0 || uploading) return;
      setUploading(true);
      let completed = 0;
      const total = fileList.length;
      setUploadProgress({ percent: 0 });
      try {
        for (const f of fileList) {
          const url = currentFolderId
            ? appPath(`/api/files/upload?folderId=${encodeURIComponent(currentFolderId)}`)
            : appPath("/api/files/upload");
          await uploadFileWithProgress(url, f, (loaded, fileTotal) => {
            const fraction =
              fileTotal > 0 ? Math.min(1, loaded / fileTotal) : 0;
            const percent = Math.floor(((completed + fraction) / total) * 100);
            setUploadProgress({ percent });
          });
          completed += 1;
          setUploadProgress({
            percent: Math.round((completed / total) * 100),
          });
        }
        await fetchFiles();
        toast.success(
          fileList.length === 1
            ? `Uploaded "${fileList[0]?.name ?? "file"}"`
            : `Uploaded ${fileList.length} files`,
        );
      } catch (err) {
        if (completed > 0) await fetchFiles();
        toast.error(err instanceof Error ? err.message : "Upload failed");
      } finally {
        setUploading(false);
        setUploadProgress(null);
      }
    },
    [uploading, currentFolderId, fetchFiles],
  );

  const submitRename = useCallback(
    async (targetId: string, nextName: string) => {
      const trimmed = nextName.trim();
      if (!trimmed || renameSaving) {
        setRenamingId(null);
        setBreadcrumbRenaming(false);
        return;
      }
      setRenameSaving(true);
      try {
        if (targetId.startsWith("folder_")) {
          const folderId = targetId.replace("folder_", "");
          const res = await fetch(appPath(`/api/files/folders/${folderId}`), {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: trimmed }),
          });
          if (!res.ok) throw new Error("Rename folder failed");
          const data = (await res.json()) as { folder: FolderRecord };
          setFolders((prev) =>
            prev.map((f) => (f.id === data.folder.id ? data.folder : f)),
          );
        } else {
          const res = await fetch(appPath(`/api/files/${targetId}`), {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: trimmed }),
          });
          if (!res.ok) throw new Error("Rename failed");
          const data = (await res.json()) as { file: ExtendedFileRecord };
          setFiles((prev) =>
            prev.map((f) => (f.id === data.file.id ? data.file : f)),
          );
          setSelectedDetail((prev) =>
            prev && prev.file.id === data.file.id
              ? { ...prev, file: data.file }
              : prev,
          );
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Rename failed");
      } finally {
        setRenameSaving(false);
        setRenamingId(null);
        setBreadcrumbRenaming(false);
      }
    },
    [renameSaving],
  );

  const handleDeriveTitle = useCallback(
    async (fileId: string, headingText: string) => {
      const clean = headingText
        .replace(/[^a-zA-Z0-9\s-_]/g, "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "-")
        .slice(0, 48);
      if (!clean) return;
      const nextName = `${clean}.md`;
      await submitRename(fileId, nextName);
    },
    [submitRename],
  );

  const handleDownload = useCallback((id: string, name: string) => {
    const a = document.createElement("a");
    a.href = appPath(`/api/files/${id}/download`);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }, []);

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      for (const id of deleteTarget.folderIds) {
        await fetch(appPath(`/api/files/folders/${id}`), { method: "DELETE" });
      }
      for (const id of deleteTarget.fileIds) {
        await fetch(appPath(`/api/files/${id}`), { method: "DELETE" });
      }
      const deletedOpen =
        selectedFileId && deleteTarget.fileIds.includes(selectedFileId);
      setDeleteTarget(null);
      setSelectedIds(new Set());
      await fetchFiles();
      toast.success("Deleted successfully");
      if (deletedOpen) {
        setSearchParams(currentFolderId ? { folderId: currentFolderId } : {});
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeleting(false);
    }
  };

  // Breadcrumb folder chain calculation
  const folderChain = useMemo(() => {
    const chain: FolderRecord[] = [];
    let curId = currentFolderId;
    while (curId) {
      const f = folders.find((item) => item.id === curId);
      if (!f) break;
      chain.unshift(f);
      curId = f.parentId;
    }
    return chain;
  }, [folders, currentFolderId]);

  const availableTypes = useMemo(() => {
    const set = new Set<string>();
    for (const f of files) set.add(fileTypeLabel(f.mimeType, f.name));
    return Array.from(set).sort();
  }, [files]);

  // Combine visible folders and files
  const filteredAndSortedEntries = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const isSearching = q.length > 0 || typeFilter.length > 0;

    const visibleFolders = folders.filter((fld) => {
      if (typeFilter.length > 0) return false;
      if (!isSearching) return (fld.parentId ?? null) === (currentFolderId ?? null);
      return fld.name.toLowerCase().includes(q);
    });

    const visibleFiles = files.filter((f) => {
      if (!isSearching && (f.folderId ?? null) !== (currentFolderId ?? null)) return false;
      if (q && !f.name.toLowerCase().includes(q)) return false;
      if (typeFilter.length > 0 && !typeFilter.includes(fileTypeLabel(f.mimeType, f.name))) {
        return false;
      }
      return true;
    });

    type Entry =
      | { kind: "folder"; id: string; folder: FolderRecord }
      | { kind: "file"; id: string; file: ExtendedFileRecord };

    const entries: Entry[] = [
      ...visibleFolders.map((fld) => ({ kind: "folder" as const, id: `folder_${fld.id}`, folder: fld })),
      ...visibleFiles.map((f) => ({ kind: "file" as const, id: f.id, file: f })),
    ];

    const col = sortColumn ?? "updated";
    const dir = sortColumn ? (sortDirection === "asc" ? 1 : -1) : -1;

    entries.sort((a, b) => {
      if (!sortColumn && a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
      if (col === "size") {
        const as = a.kind === "folder" ? 0 : a.file.size;
        const bs = b.kind === "folder" ? 0 : b.file.size;
        return (as - bs) * dir;
      }
      if (col === "created") {
        const ad = new Date(a.kind === "folder" ? a.folder.createdAt : a.file.createdAt).getTime();
        const bd = new Date(b.kind === "folder" ? b.folder.createdAt : b.file.createdAt).getTime();
        return (ad - bd) * dir;
      }
      if (col === "updated") {
        const ad = new Date(a.kind === "folder" ? a.folder.updatedAt : a.file.updatedAt).getTime();
        const bd = new Date(b.kind === "folder" ? b.folder.updatedAt : b.file.updatedAt).getTime();
        return (ad - bd) * dir;
      }
      const an = a.kind === "folder" ? a.folder.name : a.file.name;
      const bn = b.kind === "folder" ? b.folder.name : b.file.name;
      return an.localeCompare(bn) * dir;
    });

    return entries;
  }, [folders, files, currentFolderId, searchTerm, typeFilter, sortColumn, sortDirection]);

  const isAllSelected =
    filteredAndSortedEntries.length > 0 &&
    filteredAndSortedEntries.every((e) => selectedIds.has(e.id));

  const toggleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(new Set(filteredAndSortedEntries.map((e) => e.id)));
    } else {
      setSelectedIds(new Set());
    }
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Drag & Drop handlers
  const onDragEnter = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    dragDepthRef.current++;
    setIsDraggingOver(true);
  };
  const onDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDraggingOver(false);
  };
  const onDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingOver(false);
    const dropped = Array.from(e.dataTransfer.files);
    if (dropped.length > 0) void handleUploadFiles(dropped);
  };

  const hasActiveFilters = searchTerm.trim().length > 0 || typeFilter.length > 0;

  return (
    <div
      className="sim-scope relative flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-[var(--sim-bg)] text-[var(--sim-text-primary)]"
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (picked.length > 0) void handleUploadFiles(picked);
        }}
      />

      {/* ============================================================
          RESOURCE HEADER (48px Sim.ai canonical header)
         ============================================================ */}
      <header className="relative flex min-h-[48px] shrink-0 items-center justify-between gap-3 border-b border-[var(--sim-border)] bg-[var(--sim-bg)] px-4">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
          <button
            type="button"
            onClick={() => navigateToFolder(null)}
            className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[7px] px-2 text-[13px] font-medium text-[var(--sim-text-body)] transition-colors hover:bg-[var(--sim-surface-hover)] hover:text-[var(--sim-text-primary)]"
          >
            <FileIcon className="size-3.5 text-[var(--sim-text-icon)]" />
            <span>Files</span>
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

          {selectedFileId && selectedDetail && (
            <span className="flex items-center gap-1.5 overflow-hidden">
              <span className="select-none text-sm text-[var(--sim-text-icon)]">/</span>
              {breadcrumbRenaming ? (
                <input
                  autoFocus
                  value={breadcrumbRenameVal}
                  onChange={(e) => setBreadcrumbRenameVal(e.target.value)}
                  onBlur={() =>
                    void submitRename(selectedDetail.file.id, breadcrumbRenameVal)
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void submitRename(selectedDetail.file.id, breadcrumbRenameVal);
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
                      className="inline-flex h-7 min-w-0 max-w-[360px] items-center gap-1.5 rounded-[7px] px-2 text-[13px] font-medium text-[var(--sim-text-primary)] transition-colors hover:bg-[var(--sim-surface-hover)]"
                    >
                      <span className="truncate">{selectedDetail.file.name}</span>
                      <ChevronDown className="size-3.5 shrink-0 text-[var(--sim-text-icon)]" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="start"
                    className="w-44 border-[var(--sim-border)] bg-[var(--sim-surface-2)] text-[var(--sim-text-primary)]"
                  >
                    <DropdownMenuItem
                      onClick={() => {
                        setBreadcrumbRenameVal(selectedDetail.file.name);
                        setBreadcrumbRenaming(true);
                      }}
                      className="gap-2 text-[13px]"
                    >
                      <Pencil className="size-3.5" />
                      Rename
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() =>
                        handleDownload(selectedDetail.file.id, selectedDetail.file.name)
                      }
                      className="gap-2 text-[13px]"
                    >
                      <Download className="size-3.5" />
                      Download
                    </DropdownMenuItem>
                    <DropdownMenuSeparator className="bg-[var(--sim-border)]" />
                    <DropdownMenuItem
                      onClick={() =>
                        setDeleteTarget({
                          fileIds: [selectedDetail.file.id],
                          folderIds: [],
                          label: selectedDetail.file.name,
                        })
                      }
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

        {/* Right Header Actions (Sim.ai Order: Upload | New folder | New file) */}
        <div className="flex shrink-0 items-center gap-2">
          {selectedFileId && selectedDetail ? (
            <>
              {saveStatus !== "idle" && (
                <span
                  className={cn(
                    "mr-1 text-xs",
                    saveStatus === "error"
                      ? "text-[var(--sim-text-error)]"
                      : "text-[var(--sim-text-muted)]",
                  )}
                >
                  {saveStatus === "saving"
                    ? "Saving…"
                    : saveStatus === "saved"
                      ? "Saved"
                      : "Save failed"}
                </span>
              )}
              <SimChip
                onClick={() => {
                  void navigator.clipboard.writeText(window.location.href);
                  setCopiedLink(true);
                  setTimeout(() => setCopiedLink(false), 1500);
                }}
              >
                {copiedLink ? (
                  <Check className="size-3.5 text-[var(--sim-text-success)]" />
                ) : (
                  <Copy className="size-3.5" />
                )}
                <span>{copiedLink ? "Copied" : "Copy link"}</span>
              </SimChip>
              <SimChip
                onClick={() =>
                  handleDownload(selectedDetail.file.id, selectedDetail.file.name)
                }
              >
                <Download className="size-3.5" />
                <span>Download</span>
              </SimChip>
              <SimChip
                variant="destructive"
                onClick={() =>
                  setDeleteTarget({
                    fileIds: [selectedDetail.file.id],
                    folderIds: [],
                    label: selectedDetail.file.name,
                  })
                }
              >
                <Trash2 className="size-3.5" />
                <span>Delete</span>
              </SimChip>
            </>
          ) : (
            <>
              <SimChip
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="size-3.5" />
                <span>{uploading ? "Uploading…" : "Upload"}</span>
              </SimChip>
              <SimChip onClick={() => void handleCreateFolder()}>
                <FolderPlus className="size-3.5" />
                <span>New folder</span>
              </SimChip>
              <SimChip variant="primary" onClick={() => void handleCreateFile()}>
                <Plus className="size-3.5" />
                <span>New file</span>
              </SimChip>
            </>
          )}
          <AgentToggleButton className="hidden size-7 rounded-[7px] text-[var(--sim-text-icon)] hover:bg-[var(--sim-surface-hover)] hover:text-[var(--sim-text-primary)] md:inline-flex" />
        </div>
        {uploadProgress ? (
          <div
            role="progressbar"
            aria-label="File upload progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={uploadProgress.percent}
            className="absolute inset-x-0 bottom-0 h-0.5 overflow-hidden bg-[var(--sim-border)]"
          >
            <div
              className="h-full bg-[var(--sim-text-primary)] transition-[width] duration-150 ease-out motion-reduce:transition-none"
              style={{ width: `${uploadProgress.percent}%` }}
            />
          </div>
        ) : null}
      </header>

      {/* ============================================================
          BODY: FILE EDITOR OR FILE LIST
         ============================================================ */}
      {selectedFileId ? (
        loadingDetail || !selectedDetail ? (
          <div className="flex flex-1 items-center justify-center text-[13px] text-[var(--sim-text-muted)]">
            Loading file…
          </div>
        ) : (
          isPdfFile(selectedDetail.file) ? (
            <Suspense
              fallback={
                <div className="flex flex-1 items-center justify-center text-[13px] text-[var(--sim-text-muted)]">
                  Loading PDF…
                </div>
              }
            >
              <PdfPreview fileId={selectedDetail.file.id} />
            </Suspense>
          ) : (
            <RichMarkdownEditor
              file={selectedDetail.file}
              initialContent={selectedDetail.content}
              autoFocus={selectedDetail.content.length === 0}
              onDirtyChange={setIsDirty}
              onSaveStatusChange={setSaveStatus}
              onFileUpdated={(updated) => {
                setSelectedDetail((prev) =>
                  prev ? { ...prev, file: updated } : prev,
                );
                setFiles((prev) =>
                  prev.map((f) => (f.id === updated.id ? updated : f)),
                );
              }}
              onDeriveTitleFromHeading={(id, heading) =>
                void handleDeriveTitle(id, heading)
              }
              saveRef={saveRef}
            />
          )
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
                placeholder="Search files..."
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
              {/* Filter Dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className={cn(
                      "inline-flex h-7 items-center gap-1.5 rounded-[7px] border px-2.5 text-[12.5px] font-medium transition-colors",
                      typeFilter.length > 0
                        ? "border-[var(--sim-text-muted)] bg-[var(--sim-surface-active)] text-[var(--sim-text-primary)]"
                        : "border-[var(--sim-border)] bg-[var(--sim-surface-2)] text-[var(--sim-text-body)] hover:bg-[var(--sim-surface-hover)]",
                    )}
                  >
                    <ListFilter className="size-3.5 text-[var(--sim-text-icon)]" />
                    <span>Filter</span>
                    {typeFilter.length > 0 && (
                      <span className="rounded bg-[var(--sim-surface-5)] px-1 text-[11px]">
                        {typeFilter.length}
                      </span>
                    )}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-48 border-[var(--sim-border)] bg-[var(--sim-surface-2)] p-1.5 text-[var(--sim-text-primary)]"
                >
                  <div className="px-2 py-1 text-[11px] font-medium text-[var(--sim-text-muted)]">
                    File Type
                  </div>
                  {availableTypes.length === 0 ? (
                    <div className="px-2 py-1.5 text-xs text-[var(--sim-text-muted)]">
                      No file types
                    </div>
                  ) : (
                    availableTypes.map((typeLabel) => {
                      const active = typeFilter.includes(typeLabel);
                      return (
                        <DropdownMenuItem
                          key={typeLabel}
                          onClick={() =>
                            setTypeFilter((prev) =>
                              active
                                ? prev.filter((t) => t !== typeLabel)
                                : [...prev, typeLabel],
                            )
                          }
                          className="flex items-center justify-between text-[13px]"
                        >
                          <span>{typeLabel}</span>
                          {active && <Check className="size-3.5" />}
                        </DropdownMenuItem>
                      );
                    })
                  )}
                  {typeFilter.length > 0 && (
                    <>
                      <DropdownMenuSeparator className="bg-[var(--sim-border)]" />
                      <DropdownMenuItem
                        onClick={() => setTypeFilter([])}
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
                  "52px minmax(0, 2.875fr) minmax(0, 0.85fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) 44px",
              }}
            >
              <div className="flex items-center justify-center py-2">
                <input
                  type="checkbox"
                  checked={isAllSelected}
                  onChange={(e) => toggleSelectAll(e.target.checked)}
                  aria-label="Select all items"
                  className="size-3.5 cursor-pointer rounded border-[var(--sim-border)] accent-[var(--sim-brand-secondary)]"
                />
              </div>
              <div className="px-2 py-2">Name</div>
              <div className="px-2 py-2">Size</div>
              <div className="px-2 py-2">Type</div>
              <div className="px-2 py-2">Created</div>
              <div className="px-2 py-2">Last Updated</div>
              <div className="py-2" />
            </div>

            {/* Table Body */}
            {loadingList ? (
              <div className="flex flex-1 items-center justify-center text-[13px] text-[var(--sim-text-muted)]">
                Loading files…
              </div>
            ) : filteredAndSortedEntries.length === 0 ? (
              hasActiveFilters ? (
                <div className="flex flex-1 flex-col items-center justify-center px-6 py-8 text-center">
                  <p className="text-[13px] font-medium text-[var(--sim-text-primary)]">
                    No results
                  </p>
                  <p className="mt-1 max-w-[260px] text-[13px] leading-5 text-[var(--sim-text-muted)]">
                    No items match your search or active filters.
                  </p>
                  <div className="mt-4">
                    <SimChip
                      onClick={() => {
                        setSearchTerm("");
                        setTypeFilter([]);
                      }}
                    >
                      Clear filters
                    </SimChip>
                  </div>
                </div>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center px-6 py-8 text-center">
                  <div className="mb-6 flex items-center justify-center">
                    <FilesEmptyGraphic />
                  </div>
                  <p className="text-[13px] font-medium text-[var(--sim-text-primary)]">
                    {currentFolderId ? "This folder is empty" : "Files"}
                  </p>
                  <p className="mt-1 max-w-[240px] text-[13px] leading-5 text-[var(--sim-text-muted)]">
                    {currentFolderId
                      ? "Drop files here or create a new file or folder."
                      : "Upload files to share them across your team and every agent."}
                  </p>
                  <div className="mt-4 flex items-center justify-center gap-2">
                    <SimChip
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload className="size-3.5" />
                      <span>Upload</span>
                    </SimChip>
                    <SimChip onClick={() => void handleCreateFolder()}>
                      <FolderPlus className="size-3.5" />
                      <span>New folder</span>
                    </SimChip>
                    <SimChip
                      variant="primary"
                      onClick={() => void handleCreateFile()}
                    >
                      <Plus className="size-3.5" />
                      <span>New file</span>
                    </SimChip>
                  </div>
                </div>
              )
            ) : (
              <div role="rowgroup" className="divide-y divide-[var(--sim-border)]/50">
                {filteredAndSortedEntries.map((entry) => {
                  const isChecked = selectedIds.has(entry.id);
                  const isRenaming = renamingId === entry.id;

                  if (entry.kind === "folder") {
                    const fld = entry.folder;
                    return (
                      <div
                        key={entry.id}
                        role="row"
                        onClick={() => {
                          if (!isRenaming) navigateToFolder(fld.id);
                        }}
                        className={cn(
                          "group grid cursor-pointer items-center text-[13px] transition-colors",
                          isChecked
                            ? "bg-[var(--sim-surface-active)]"
                            : "hover:bg-[var(--sim-surface-hover)]",
                        )}
                        style={{
                          gridTemplateColumns:
                            "52px minmax(0, 2.875fr) minmax(0, 0.85fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) 44px",
                        }}
                      >
                        <div
                          className="flex items-center justify-center py-2.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleSelectRow(entry.id)}
                            aria-label={`Select ${fld.name}`}
                            className="size-3.5 cursor-pointer rounded border-[var(--sim-border)] accent-[var(--sim-brand-secondary)]"
                          />
                        </div>

                        <div className="flex min-w-0 items-center gap-2.5 px-2 py-2.5">
                          <Folder className="size-4 shrink-0 text-[var(--sim-text-icon)]" />
                          {isRenaming ? (
                            <input
                              autoFocus
                              value={renameValue}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => setRenameValue(e.target.value)}
                              onBlur={() => void submitRename(entry.id, renameValue)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  void submitRename(entry.id, renameValue);
                                } else if (e.key === "Escape") {
                                  setRenamingId(null);
                                }
                              }}
                              className="h-6 w-full max-w-[260px] rounded border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-1.5 text-[13px] text-[var(--sim-text-primary)] outline-none"
                            />
                          ) : (
                            <span className="truncate font-medium text-[var(--sim-text-primary)]">
                              {fld.name}
                            </span>
                          )}
                        </div>

                        <div className="truncate px-2 py-2.5 text-[var(--sim-text-secondary)]">
                          —
                        </div>

                        <div className="flex min-w-0 items-center gap-1.5 px-2 py-2.5 text-[var(--sim-text-secondary)]">
                          <span className="truncate">Folder</span>
                        </div>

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
                                aria-label="Folder actions"
                                className="flex size-7 items-center justify-center rounded-md text-[var(--sim-text-icon)] opacity-0 transition-opacity hover:bg-[var(--sim-surface-4)] hover:text-[var(--sim-text-primary)] group-hover:opacity-100 data-[state=open]:opacity-100"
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
                                onClick={() =>
                                  setDeleteTarget({
                                    fileIds: [],
                                    folderIds: [fld.id],
                                    label: fld.name,
                                  })
                                }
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

                  const file = entry.file;
                  const Icon = getFileIcon(file.mimeType, file.name);

                  return (
                    <div
                      key={file.id}
                      role="row"
                      onClick={() => {
                        if (!isRenaming) openFile(file.id);
                      }}
                      className={cn(
                        "group grid cursor-pointer items-center text-[13px] transition-colors",
                        isChecked
                          ? "bg-[var(--sim-surface-active)]"
                          : "hover:bg-[var(--sim-surface-hover)]",
                      )}
                      style={{
                        gridTemplateColumns:
                          "52px minmax(0, 2.875fr) minmax(0, 0.85fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) 44px",
                      }}
                    >
                      <div
                        className="flex items-center justify-center py-2.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelectRow(file.id)}
                          aria-label={`Select ${file.name}`}
                          className="size-3.5 cursor-pointer rounded border-[var(--sim-border)] accent-[var(--sim-brand-secondary)]"
                        />
                      </div>

                      <div className="flex min-w-0 items-center gap-2.5 px-2 py-2.5">
                        <Icon className="size-4 shrink-0 text-[var(--sim-text-icon)]" />
                        {isRenaming ? (
                          <input
                            autoFocus
                            value={renameValue}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onBlur={() => void submitRename(file.id, renameValue)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                void submitRename(file.id, renameValue);
                              } else if (e.key === "Escape") {
                                setRenamingId(null);
                              }
                            }}
                            className="h-6 w-full max-w-[260px] rounded border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-1.5 text-[13px] text-[var(--sim-text-primary)] outline-none"
                          />
                        ) : (
                          <span className="truncate font-medium text-[var(--sim-text-primary)]">
                            {file.name}
                          </span>
                        )}
                      </div>

                      <div className="truncate px-2 py-2.5 text-[var(--sim-text-secondary)]">
                        {formatFileSize(file.size)}
                      </div>

                      <div className="flex min-w-0 items-center gap-1.5 px-2 py-2.5 text-[var(--sim-text-secondary)]">
                        <span className="truncate">
                          {fileTypeLabel(file.mimeType, file.name)}
                        </span>
                      </div>

                      <div
                        title={new Date(file.createdAt).toLocaleString()}
                        className="truncate px-2 py-2.5 text-[var(--sim-text-secondary)]"
                      >
                        {formatRelativeTime(file.createdAt)}
                      </div>

                      <div
                        title={new Date(file.updatedAt).toLocaleString()}
                        className="truncate px-2 py-2.5 text-[var(--sim-text-secondary)]"
                      >
                        {formatRelativeTime(file.updatedAt)}
                      </div>

                      <div
                        className="flex items-center justify-center py-2.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              aria-label="File actions"
                              className="flex size-7 items-center justify-center rounded-md text-[var(--sim-text-icon)] opacity-0 transition-opacity hover:bg-[var(--sim-surface-4)] hover:text-[var(--sim-text-primary)] group-hover:opacity-100 data-[state=open]:opacity-100"
                            >
                              <MoreHorizontal className="size-4" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            align="end"
                            className="w-40 border-[var(--sim-border)] bg-[var(--sim-surface-2)] text-[var(--sim-text-primary)]"
                          >
                            <DropdownMenuItem
                              onClick={() => openFile(file.id)}
                              className="gap-2 text-[13px]"
                            >
                              <FileText className="size-3.5" />
                              Open
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => {
                                setRenamingId(file.id);
                                setRenameValue(file.name);
                              }}
                              className="gap-2 text-[13px]"
                            >
                              <Pencil className="size-3.5" />
                              Rename
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => handleDownload(file.id, file.name)}
                              className="gap-2 text-[13px]"
                            >
                              <Download className="size-3.5" />
                              Download
                            </DropdownMenuItem>
                            <DropdownMenuSeparator className="bg-[var(--sim-border)]" />
                            <DropdownMenuItem
                              onClick={() =>
                                setDeleteTarget({
                                  fileIds: [file.id],
                                  folderIds: [],
                                  label: file.name,
                                })
                              }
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

            {/* Floating Selection Action Bar */}
            {selectedIds.size > 0 && (
              <div className="sticky bottom-4 z-20 mx-auto mt-auto flex items-center gap-2 rounded-xl border border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-3 py-2 shadow-[var(--sim-shadow-overlay)]">
                <span className="px-1.5 text-[12.5px] font-medium text-[var(--sim-text-primary)]">
                  {selectedIds.size} selected
                </span>
                <div className="h-4 w-px bg-[var(--sim-border)]" />
                {selectedIds.size === 1 && !Array.from(selectedIds)[0]?.startsWith("folder_") && (
                  <SimChip
                    onClick={() => {
                      const id = Array.from(selectedIds)[0];
                      const f = files.find((item) => item.id === id);
                      if (f) handleDownload(f.id, f.name);
                    }}
                  >
                    <Download className="size-3.5" />
                    <span>Download</span>
                  </SimChip>
                )}
                <SimChip
                  variant="destructive"
                  onClick={() => {
                    const ids = Array.from(selectedIds);
                    const folderIds = ids
                      .filter((id) => id.startsWith("folder_"))
                      .map((id) => id.replace("folder_", ""));
                    const fileIds = ids.filter((id) => !id.startsWith("folder_"));
                    setDeleteTarget({
                      fileIds,
                      folderIds,
                      label: `${ids.length} items`,
                    });
                  }}
                >
                  <Trash2 className="size-3.5" />
                  <span>Delete</span>
                </SimChip>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="rounded-md p-1 text-[var(--sim-text-muted)] hover:bg-[var(--sim-surface-hover)] hover:text-[var(--sim-text-primary)]"
                  aria-label="Clear selection"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Drag-and-drop overlay */}
      {isDraggingOver && !selectedFileId && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[var(--sim-bg)]/80 backdrop-blur-[2px]">
          <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-[var(--sim-brand-secondary)] bg-[var(--sim-surface-2)] px-10 py-8 shadow-[var(--sim-shadow-overlay)]">
            <Upload className="size-8 text-[var(--sim-brand-secondary)]" />
            <p className="text-sm font-medium text-[var(--sim-text-primary)]">
              Drop files to upload
            </p>
          </div>
        </div>
      )}

      {/* Delete confirmation modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-[380px] rounded-xl border border-[var(--sim-border)] bg-[var(--sim-surface-2)] p-5 shadow-[var(--sim-shadow-overlay)]">
            <h2 className="text-[15px] font-semibold text-[var(--sim-text-primary)]">
              Delete {deleteTarget.label}?
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--sim-text-muted)]">
              This action cannot be undone. Items will be permanently removed.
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
                onClick={() => void handleConfirmDelete()}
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
