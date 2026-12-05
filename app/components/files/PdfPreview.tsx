import { useEffect, useRef, useState } from "react";
import {
  getDocument,
  GlobalWorkerOptions,
  TextLayer,
  type PDFDocumentProxy,
  type RenderTask,
} from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { appPath } from "@agent-native/core/client/api-path";
import "./PdfPreview.css";

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfPreviewProps {
  fileId?: string;
  srcUrl?: string;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Could not render this PDF";
}

export function PdfPreview({ fileId, srcUrl }: PdfPreviewProps) {
  const resolvedUrl =
    srcUrl ?? (fileId ? appPath(`/api/files/${fileId}/download`) : "");
  const containerRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [containerWidth, setContainerWidth] = useState(0);
  const [pdfDocument, setPdfDocument] = useState<PDFDocumentProxy | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const observer = new ResizeObserver(([entry]) => {
      if (entry) setContainerWidth(entry.contentRect.width);
    });
    observer.observe(container);
    setContainerWidth(container.clientWidth);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    let loadingTask: ReturnType<typeof getDocument> | null = null;

    setPdfDocument(null);
    setPageCount(0);
    setLoading(true);
    setError(null);

    void (async () => {
      if (!resolvedUrl) throw new Error("Missing PDF source");
      const response = await fetch(resolvedUrl, { signal: controller.signal });
      if (!response.ok) throw new Error("Could not load this PDF");

      const data = new Uint8Array(await response.arrayBuffer());
      loadingTask = getDocument({ data });
      const document = await loadingTask.promise;
      if (cancelled) return;

      setPdfDocument(document);
      setPageCount(document.numPages);
      setLoading(false);
    })().catch((loadError: unknown) => {
      if (!cancelled) {
        setError(getErrorMessage(loadError));
        setLoading(false);
      }
    });

    return () => {
      cancelled = true;
      controller.abort();
      if (loadingTask) {
        void loadingTask.destroy().catch((destroyError: unknown) => {
          console.error("Failed to clean up PDF.js loading task", destroyError);
        });
      }
    };
  }, [resolvedUrl]);

  useEffect(() => {
    if (!pdfDocument || !pageCount || !containerWidth) return;

    let cancelled = false;
    const renderTasks: RenderTask[] = [];
    const textLayers: TextLayer[] = [];

    void (async () => {
      try {
        for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
          const host = pageRefs.current[pageNumber - 1];
          if (!host) throw new Error(`Could not prepare PDF page ${pageNumber}`);

          const page = await pdfDocument.getPage(pageNumber);
          if (cancelled) return;

          const unscaledViewport = page.getViewport({ scale: 1 });
          const scale =
            Math.max(1, Math.min(containerWidth - 32, 900)) /
            unscaledViewport.width;
          const viewport = page.getViewport({ scale });
          const outputScale = Math.min(window.devicePixelRatio || 1, 2);
          const canvas = host.querySelector("canvas");
          const textLayerContainer =
            host.querySelector<HTMLDivElement>(".textLayer");
          const context = canvas?.getContext("2d");
          if (!canvas || !textLayerContainer || !context) {
            throw new Error(`Could not prepare PDF page ${pageNumber}`);
          }

          host.style.width = `${viewport.width}px`;
          host.style.height = `${viewport.height}px`;
          host.style.setProperty(
            "--total-scale-factor",
            String(scale * page.userUnit),
          );
          canvas.width = Math.ceil(viewport.width * outputScale);
          canvas.height = Math.ceil(viewport.height * outputScale);
          canvas.style.width = `${viewport.width}px`;
          canvas.style.height = `${viewport.height}px`;
          textLayerContainer.replaceChildren();

          const renderTask = page.render({
            canvas,
            canvasContext: context,
            viewport,
            ...(outputScale !== 1
              ? { transform: [outputScale, 0, 0, outputScale, 0, 0] }
              : {}),
          });
          renderTasks.push(renderTask);

          const [textContent] = await Promise.all([
            page.getTextContent(),
            renderTask.promise,
          ]);
          if (cancelled) return;

          const textLayer = new TextLayer({
            textContentSource: textContent,
            container: textLayerContainer,
            viewport,
          });
          textLayers.push(textLayer);
          await textLayer.render();
        }
      } catch (renderError: unknown) {
        if (!cancelled) setError(getErrorMessage(renderError));
      }
    })();

    return () => {
      cancelled = true;
      renderTasks.forEach((task) => task.cancel());
      textLayers.forEach((layer) => layer.cancel());
    };
  }, [containerWidth, pageCount, pdfDocument]);

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div
        ref={containerRef}
        className="min-h-0 flex-1 overflow-auto bg-[var(--sim-surface-2)] p-4"
      >
        {loading && (
          <p className="py-8 text-center text-[13px] text-[var(--sim-text-muted)]">
            Loading PDF…
          </p>
        )}
        {error && (
          <p
            role="alert"
            className="py-8 text-center text-[13px] text-[var(--sim-text-error)]"
          >
            {error}
          </p>
        )}
        {!loading && !error && (
          <div className="flex flex-col items-center gap-4">
            {Array.from({ length: pageCount }, (_, index) => (
              <div
                key={index + 1}
                ref={(element) => {
                  pageRefs.current[index] = element;
                }}
                aria-label={`PDF page ${index + 1}`}
                className="pdf-preview-page relative shrink-0 overflow-hidden bg-white shadow-sm"
              >
                <canvas aria-hidden="true" className="block" />
                <div className="textLayer" />
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
