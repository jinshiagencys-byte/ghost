import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Bold,
  Code,
  Columns2,
  Eye,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link as LinkIcon,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Pencil,
  Pilcrow,
  Quote,
  Search,
  Table,
  X,
  ChevronUp,
  ChevronDown,
} from "lucide-react";
import { marked } from "marked";
import { appPath } from "@agent-native/core/client/api-path";
import { cn } from "@/lib/utils";

export interface FileRecord {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  createdAt: string;
  updatedAt: string;
}

export type SaveStatus = "idle" | "saving" | "saved" | "error";

interface SlashCommand {
  title: string;
  group: string;
  icon: React.ComponentType<{ className?: string }>;
  snippet: string;
}

const SLASH_COMMANDS: SlashCommand[] = [
  { title: "Text", group: "Basic", icon: Pilcrow, snippet: "" },
  { title: "Heading 1", group: "Basic", icon: Heading1, snippet: "# " },
  { title: "Heading 2", group: "Basic", icon: Heading2, snippet: "## " },
  { title: "Heading 3", group: "Basic", icon: Heading3, snippet: "### " },
  { title: "Bulleted list", group: "Lists", icon: List, snippet: "- " },
  { title: "Numbered list", group: "Lists", icon: ListOrdered, snippet: "1. " },
  { title: "Task list", group: "Lists", icon: ListChecks, snippet: "- [ ] " },
  { title: "Quote", group: "Blocks", icon: Quote, snippet: "> " },
  { title: "Code block", group: "Blocks", icon: Code, snippet: "```ts\n\n```" },
  {
    title: "Table",
    group: "Blocks",
    icon: Table,
    snippet: "| Column A | Column B |\n| --- | --- |\n| Value 1 | Value 2 |",
  },
  { title: "Divider", group: "Blocks", icon: Minus, snippet: "\n---\n" },
];

export const RichMarkdownEditor = memo(function RichMarkdownEditor({
  file,
  initialContent,
  autoFocus = false,
  onDirtyChange,
  onSaveStatusChange,
  onFileUpdated,
  onDeriveTitleFromHeading,
  saveRef,
}: {
  file: FileRecord;
  initialContent: string;
  autoFocus?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onSaveStatusChange?: (status: SaveStatus) => void;
  onFileUpdated?: (file: FileRecord) => void;
  onDeriveTitleFromHeading?: (fileId: string, headingText: string) => void;
  saveRef?: React.MutableRefObject<(() => Promise<void>) | null>;
}) {
  const [content, setContent] = useState(initialContent);
  const [savedContent, setSavedContent] = useState(initialContent);
  const [viewMode, setViewMode] = useState<"edit" | "split" | "preview">(
    initialContent.trim().length > 0 ? "split" : "edit",
  );

  // Slash menu state
  const [slashOpen, setSlashOpen] = useState(false);
  const [slashQuery, setSlashQuery] = useState("");
  const [slashIndex, setSlashIndex] = useState(0);
  const [slashRange, setSlashRange] = useState<{
    start: number;
    end: number;
  } | null>(null);

  // Find bar state
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [findIdx, setFindIdx] = useState(0);
  const findInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const contentRef = useRef(content);
  contentRef.current = content;
  const derivedOnceRef = useRef(false);

  useEffect(() => {
    setContent(initialContent);
    setSavedContent(initialContent);
    derivedOnceRef.current = false;
  }, [file.id, initialContent]);

  useEffect(() => {
    if (autoFocus) {
      textareaRef.current?.focus();
    }
  }, [autoFocus, file.id]);

  const isDirty = content !== savedContent;
  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const performSave = useCallback(async () => {
    const nextText = contentRef.current;
    if (nextText === savedContent) return;
    onSaveStatusChange?.("saving");
    try {
      const res = await fetch(appPath(`/api/files/${file.id}`), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: nextText }),
      });
      if (!res.ok) throw new Error("Failed to save");
      const data = (await res.json()) as { file: FileRecord };
      setSavedContent(nextText);
      onFileUpdated?.(data.file);
      onSaveStatusChange?.("saved");

      if (
        !derivedOnceRef.current &&
        /^untitled(-\d+)?(\.md)?$/i.test(file.name.trim())
      ) {
        const headingMatch = nextText.match(/^#\s+(.+)$/m);
        if (headingMatch?.[1]?.trim()) {
          derivedOnceRef.current = true;
          onDeriveTitleFromHeading?.(file.id, headingMatch[1].trim());
        }
      }
    } catch {
      onSaveStatusChange?.("error");
    }
  }, [
    file.id,
    file.name,
    savedContent,
    onFileUpdated,
    onSaveStatusChange,
    onDeriveTitleFromHeading,
  ]);

  useEffect(() => {
    if (saveRef) saveRef.current = performSave;
  }, [saveRef, performSave]);

  // Autosave debounce (1000ms)
  useEffect(() => {
    if (!isDirty) return;
    const timer = setTimeout(() => {
      void performSave();
    }, 1000);
    return () => clearTimeout(timer);
  }, [content, isDirty, performSave]);

  // Cmd/Ctrl+F find-in-document
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setFindOpen(true);
        setTimeout(() => findInputRef.current?.focus(), 0);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const filteredSlash = useMemo(() => {
    const q = slashQuery.trim().toLowerCase();
    if (!q) return SLASH_COMMANDS;
    return SLASH_COMMANDS.filter((c) => c.title.toLowerCase().includes(q));
  }, [slashQuery]);

  const applyWrap = (prefix: string, suffix = prefix) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = content.slice(start, end);
    const next =
      content.slice(0, start) +
      prefix +
      (selected || "text") +
      suffix +
      content.slice(end);
    setContent(next);
    setTimeout(() => {
      el.focus();
      const selStart = start + prefix.length;
      const selEnd = selStart + (selected ? selected.length : 4);
      el.setSelectionRange(selStart, selEnd);
    }, 0);
  };

  const applyLinePrefix = (prefix: string) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const lineStart = content.lastIndexOf("\n", start - 1) + 1;
    const next =
      content.slice(0, lineStart) + prefix + content.slice(lineStart);
    setContent(next);
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + prefix.length, start + prefix.length);
    }, 0);
  };

  const applySlashCommand = (cmd: SlashCommand) => {
    if (!slashRange) return;
    const before = content.slice(0, slashRange.start);
    const after = content.slice(slashRange.end);
    const next = before + cmd.snippet + after;
    setContent(next);
    setSlashOpen(false);
    setSlashQuery("");
    setSlashRange(null);
    const cursor = before.length + cmd.snippet.length;
    setTimeout(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(cursor, cursor);
    }, 0);
  };

  const findMatches = useMemo(() => {
    const q = findQuery.trim().toLowerCase();
    if (!findOpen || !q) return [] as number[];
    const lower = content.toLowerCase();
    const indices: number[] = [];
    let pos = 0;
    while ((pos = lower.indexOf(q, pos)) !== -1) {
      indices.push(pos);
      pos += q.length;
    }
    return indices;
  }, [content, findOpen, findQuery]);

  const jumpToMatch = (index: number) => {
    if (findMatches.length === 0) return;
    const wrapped =
      ((index % findMatches.length) + findMatches.length) % findMatches.length;
    setFindIdx(wrapped);
    const start = findMatches[wrapped];
    const el = textareaRef.current;
    if (el && start !== undefined && viewMode !== "preview") {
      el.focus();
      el.setSelectionRange(start, start + findQuery.trim().length);
    }
  };

  const isRawHtml = useMemo(() => {
    const trimmed = content.trimStart().toLowerCase();
    return trimmed.startsWith("<!doctype") || trimmed.startsWith("<html");
  }, [content]);

  const renderedHtml = useMemo(() => {
    if (isRawHtml) return "";
    const sanitised = content
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
    return marked.parse(sanitised, { async: false }) as string;
  }, [content, isRawHtml]);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--sim-bg)]">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sim-border)] bg-[var(--sim-surface-1)] px-4 py-1.5">
        <div className="flex flex-wrap items-center gap-0.5">
          <ToolbarBtn label="Heading 1" onClick={() => applyLinePrefix("# ")}>
            <Heading1 className="size-[14px]" />
          </ToolbarBtn>
          <ToolbarBtn label="Heading 2" onClick={() => applyLinePrefix("## ")}>
            <Heading2 className="size-[14px]" />
          </ToolbarBtn>
          <div className="mx-1 h-4 w-px bg-[var(--sim-border)]" />
          <ToolbarBtn label="Bold" onClick={() => applyWrap("**")}>
            <Bold className="size-[14px]" />
          </ToolbarBtn>
          <ToolbarBtn label="Italic" onClick={() => applyWrap("*")}>
            <Italic className="size-[14px]" />
          </ToolbarBtn>
          <ToolbarBtn label="Inline code" onClick={() => applyWrap("`")}>
            <Code className="size-[14px]" />
          </ToolbarBtn>
          <ToolbarBtn
            label="Link"
            onClick={() => applyWrap("[", "](https://)")}
          >
            <LinkIcon className="size-[14px]" />
          </ToolbarBtn>
          <div className="mx-1 h-4 w-px bg-[var(--sim-border)]" />
          <ToolbarBtn
            label="Bulleted list"
            onClick={() => applyLinePrefix("- ")}
          >
            <List className="size-[14px]" />
          </ToolbarBtn>
          <ToolbarBtn
            label="Numbered list"
            onClick={() => applyLinePrefix("1. ")}
          >
            <ListOrdered className="size-[14px]" />
          </ToolbarBtn>
          <ToolbarBtn
            label="Checklist"
            onClick={() => applyLinePrefix("- [ ] ")}
          >
            <ListChecks className="size-[14px]" />
          </ToolbarBtn>
          <ToolbarBtn label="Quote" onClick={() => applyLinePrefix("> ")}>
            <Quote className="size-[14px]" />
          </ToolbarBtn>
        </div>

        <div className="flex items-center gap-0.5 rounded-lg border border-[var(--sim-border)] bg-[var(--sim-surface-3)] p-0.5">
          <button
            type="button"
            onClick={() => setViewMode("edit")}
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors",
              viewMode === "edit"
                ? "bg-[var(--sim-surface-2)] text-[var(--sim-text-primary)] shadow-[var(--sim-shadow-subtle)]"
                : "text-[var(--sim-text-tertiary)] hover:text-[var(--sim-text-primary)]",
            )}
          >
            <Pencil className="size-3" />
            Write
          </button>
          <button
            type="button"
            onClick={() => setViewMode("split")}
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors",
              viewMode === "split"
                ? "bg-[var(--sim-surface-2)] text-[var(--sim-text-primary)] shadow-[var(--sim-shadow-subtle)]"
                : "text-[var(--sim-text-tertiary)] hover:text-[var(--sim-text-primary)]",
            )}
          >
            <Columns2 className="size-3" />
            Split
          </button>
          <button
            type="button"
            onClick={() => setViewMode("preview")}
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors",
              viewMode === "preview"
                ? "bg-[var(--sim-surface-2)] text-[var(--sim-text-primary)] shadow-[var(--sim-shadow-subtle)]"
                : "text-[var(--sim-text-tertiary)] hover:text-[var(--sim-text-primary)]",
            )}
          >
            <Eye className="size-3" />
            Read
          </button>
        </div>
      </div>

      {/* Find bar */}
      {findOpen && (
        <div className="flex items-center gap-2 border-b border-[var(--sim-border)] bg-[var(--sim-surface-2)] px-4 py-1.5 text-xs">
          <Search className="size-3.5 text-[var(--sim-text-muted)]" />
          <input
            ref={findInputRef}
            type="text"
            value={findQuery}
            onChange={(e) => {
              setFindQuery(e.target.value);
              setFindIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                jumpToMatch(e.shiftKey ? findIdx - 1 : findIdx + 1);
              } else if (e.key === "Escape") {
                setFindOpen(false);
                setFindQuery("");
              }
            }}
            placeholder="Find in document..."
            className="w-56 bg-transparent text-[var(--sim-text-primary)] outline-none placeholder:text-[var(--sim-text-muted)]"
          />
          <span className="text-[var(--sim-text-muted)]">
            {findMatches.length > 0
              ? `${findIdx + 1}/${findMatches.length}`
              : "0/0"}
          </span>
          <button
            type="button"
            onClick={() => jumpToMatch(findIdx - 1)}
            className="rounded p-1 text-[var(--sim-text-icon)] hover:bg-[var(--sim-surface-hover)]"
            aria-label="Previous match"
          >
            <ChevronUp className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => jumpToMatch(findIdx + 1)}
            className="rounded p-1 text-[var(--sim-text-icon)] hover:bg-[var(--sim-surface-hover)]"
            aria-label="Next match"
          >
            <ChevronDown className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setFindOpen(false);
              setFindQuery("");
            }}
            className="ml-auto rounded p-1 text-[var(--sim-text-icon)] hover:bg-[var(--sim-surface-hover)]"
            aria-label="Close find"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {/* Editor & Preview Split */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {viewMode !== "preview" && (
          <div
            className={cn(
              "relative flex min-h-0 flex-1 flex-col overflow-hidden",
              viewMode === "split" && "border-r border-[var(--sim-border)]",
            )}
          >
            <textarea
              ref={textareaRef}
              value={content}
              placeholder="Write something, or press '/' for commands…"
              onChange={(e) => {
                const val = e.target.value;
                setContent(val);
                const caret = e.target.selectionStart;
                const lineStart = val.lastIndexOf("\n", caret - 1) + 1;
                const lineBeforeCaret = val.slice(lineStart, caret);
                const slashMatch = lineBeforeCaret.match(/^\/([a-z0-9 ]*)$/i);
                if (slashMatch) {
                  setSlashOpen(true);
                  setSlashQuery(slashMatch[1] ?? "");
                  setSlashIndex(0);
                  setSlashRange({ start: lineStart, end: caret });
                } else {
                  setSlashOpen(false);
                }
              }}
              onKeyDown={(e) => {
                if (slashOpen && filteredSlash.length > 0) {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setSlashIndex((i) => (i + 1) % filteredSlash.length);
                    return;
                  }
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setSlashIndex(
                      (i) =>
                        (i - 1 + filteredSlash.length) % filteredSlash.length,
                    );
                    return;
                  }
                  if (e.key === "Enter" || e.key === "Tab") {
                    e.preventDefault();
                    const picked = filteredSlash[slashIndex] ?? filteredSlash[0];
                    if (picked) applySlashCommand(picked);
                    return;
                  }
                  if (e.key === "Escape") {
                    e.preventDefault();
                    setSlashOpen(false);
                    return;
                  }
                }
              }}
              className="h-full w-full flex-1 resize-none bg-[var(--sim-bg)] px-8 py-6 font-mono text-[13.5px] leading-relaxed text-[var(--sim-text-primary)] outline-none placeholder:text-[var(--sim-text-muted)]"
            />

            {slashOpen && filteredSlash.length > 0 && (
              <div className="absolute bottom-4 left-8 z-20 max-h-[260px] w-[240px] overflow-y-auto rounded-xl border border-[var(--sim-border)] bg-[var(--sim-surface-2)] p-1.5 shadow-[var(--sim-shadow-medium)]">
                <div className="px-2 py-1 text-[11px] font-medium text-[var(--sim-text-muted)]">
                  Insert block
                </div>
                {filteredSlash.map((cmd, idx) => {
                  const Icon = cmd.icon;
                  return (
                    <button
                      key={cmd.title}
                      type="button"
                      onClick={() => applySlashCommand(cmd)}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors",
                        idx === slashIndex
                          ? "bg-[var(--sim-surface-active)] text-[var(--sim-text-primary)]"
                          : "text-[var(--sim-text-body)] hover:bg-[var(--sim-surface-hover)]",
                      )}
                    >
                      <Icon className="size-[14px] text-[var(--sim-text-icon)]" />
                      <span className="flex-1 truncate">{cmd.title}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {(viewMode === "preview" || viewMode === "split") && (
          <div className="flex-1 overflow-auto bg-[var(--sim-bg)]">
            {isRawHtml ? (
              <iframe
                srcDoc={content}
                sandbox="allow-scripts allow-same-origin"
                className="h-full w-full border-0"
                title="HTML preview"
              />
            ) : (
              <div
                className="sim-markdown-prose mx-auto max-w-[48rem] px-8 py-6"
                dangerouslySetInnerHTML={{ __html: renderedHtml }}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
});

function ToolbarBtn({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className="flex size-7 items-center justify-center rounded-md text-[var(--sim-text-icon)] transition-colors hover:bg-[var(--sim-surface-hover)] hover:text-[var(--sim-text-primary)]"
    >
      {children}
    </button>
  );
}
