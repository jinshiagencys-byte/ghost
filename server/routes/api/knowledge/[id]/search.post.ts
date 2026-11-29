/**
 * POST /api/knowledge/:id/search — keyword relevance search over chunks
 */
import {
  defineEventHandler,
  getRouterParam,
  readBody,
  setResponseStatus,
} from "h3";
import { loadKnowledgeDb } from "../../../../lib/knowledge-db.js";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const body = (await readBody(event)) as { query?: string; topK?: number };
  const db = loadKnowledgeDb();
  const kb = db.knowledgeBases.find((k) => k.id === id);
  if (!kb) {
    setResponseStatus(event, 404);
    return { error: "Knowledge base not found" };
  }

  const query = (body.query ?? "").trim().toLowerCase();
  const topK = Math.min(20, Math.max(1, body.topK ?? 5));
  if (!query) return { results: [] };

  const terms = query.split(/\s+/).filter(Boolean);
  const docsById = new Map(kb.documents.map((d) => [d.id, d]));

  const scored = kb.chunks
    .filter((c) => c.enabled)
    .map((c) => {
      const lower = c.content.toLowerCase();
      let hits = 0;
      for (const term of terms) {
        let pos = 0;
        while ((pos = lower.indexOf(term, pos)) !== -1) {
          hits++;
          pos += term.length;
        }
      }
      const exactBonus = lower.includes(query) ? 2 : 0;
      const score = Math.min(0.99, (hits + exactBonus) / (terms.length * 3));
      return {
        chunk: c,
        documentName: docsById.get(c.documentId)?.filename ?? "Unknown",
        score,
      };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  return { results: scored };
});
