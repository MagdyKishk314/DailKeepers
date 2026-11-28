// Small helpers shared by every handler. They work on plain Node and on Vercel.

export const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

// Vercel fills req.query (including params from vercel.json rewrites). server.js does the same.
export function getQuery(req) {
  if (req.query && typeof req.query === "object") return req.query;
  return Object.fromEntries(new URL(req.url, "http://localhost").searchParams);
}

export async function readBody(req, limit = 20_000) {
  // Vercel has usually parsed the body already. Plain Node has not.
  let body = req.body;
  if (body === undefined) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > limit) throw new Error("Body too large");
      chunks.push(chunk);
    }
    body = Buffer.concat(chunks).toString("utf8");
  }
  if (Buffer.isBuffer(body)) body = body.toString("utf8");
  if (typeof body === "object" && body !== null) return body;
  if (typeof body !== "string" || body === "") return {};
  if ((req.headers["content-type"] || "").includes("application/json")) return JSON.parse(body);
  return Object.fromEntries(new URLSearchParams(body));
}

export function sendJson(res, status, data, headers = {}) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers });
  res.end(JSON.stringify(data));
}

export function sendHtml(res, status, html, headers = {}) {
  res.writeHead(status, { "Content-Type": "text/html; charset=utf-8", ...headers });
  res.end(html);
}

// Public pages: the CDN may keep a copy for a minute, so new posts show up within about a minute.
export const PUBLIC_CACHE = { "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300" };
