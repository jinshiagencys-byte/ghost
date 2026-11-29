/**
 * POST /api/knowledge/:id/documents — add & chunk a document (JSON or multipart)
 */
import {
  defineEventHandler,
  getHeader,
  getRouterParam,
  readBody,
  readMultipartFormData,
  setResponseStatus,
} from "h3";
import {
  chunkText,
  loadKnowledgeDb,
  saveKnowledgeDb,
  type KnowledgeDocument,
} from "../../../../lib/knowledge-db.js";
import crypto from "node:crypto";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const db = loadKnowledgeDb();
  const kb = db.knowledgeBases.find((k) => k.id === id);
  if (!kb) {
    setResponseStatus(event, 404);
    return { error: "Knowledge base not found" };
  }

  let filename = "document.txt";
  let mimeType = "text/plain";
  let content = "";

  const contentType = getHeader(event, "content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const parts = await readMultipartFormData(event);
    const filePart = parts?.find((p) => p.filename) ?? parts?.[0];
    if (!filePart || !filePart.data) {
      setResponseStatus(event, 400);
      return { error: "Missing file data" };
    }
    filename = filePart.filename ?? "uploaded.txt";
    mimeType = filePart.type ?? "text/plain";
    content = Buffer.from(filePart.data).toString("utf8");
  } else {
    const body = (await readBody(event)) as {
      filename?: string;
      mimeType?: string;
      content?: string;
    };
    filename = body.filename?.trim() || "document.md";
    mimeType = body.mimeType ?? "text/markdown";
    content = body.content ?? "";
  }

  const docId = `doc_${crypto.randomBytes(6).toString("hex")}`;
  const chunks = chunkText(content, docId, kb.chunkSize, kb.chunkOverlap);
  const totalTokens = chunks.reduce((acc, c) => acc + c.tokenCount, 0);
  const now = new Date().toISOString();

  const doc: KnowledgeDocument = {
    id: docId,
    filename,
    mimeType,
    size: Buffer.byteLength(content, "utf8"),
    tokenCount: totalTokens,
    chunkCount: chunks.length,
    enabled: true,
    createdAt: now,
  };

  kb.documents.push(doc);
  kb.chunks.push(...chunks);
  kb.updatedAt = now;
  saveKnowledgeDb(db);

  return { document: doc, chunks, knowledgeBase: kb };
});
