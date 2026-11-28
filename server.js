// A small Node server that works like Vercel does: files from public/, functions from api/,
// and the rewrites from vercel.json. Run with `npm start`, then open http://localhost:3000
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

// Load .env if there is one.
try {
  process.loadEnvFile(".env");
} catch {}

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.resolve("public");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

// "/blog/:slug" -> /^\/blog\/(?<slug>[^/]+)$/
const REWRITES = (JSON.parse(readFileSync("vercel.json", "utf8")).rewrites || []).map((r) => ({
  match: new RegExp("^" + r.source.replace(/:(\w+)/g, "(?<$1>[^/]+)") + "$"),
  destination: r.destination,
}));

async function callFunction(name, url, req, res) {
  const file = path.resolve("api", name + ".js");
  if (!/^[a-z-]+$/.test(name) || !existsSync(file)) return false;
  const { default: handler } = await import(new URL("file:///" + file.replace(/\\/g, "/")).href);
  req.query = Object.fromEntries(url.searchParams);
  await handler(req, res);
  return true;
}

async function findFile(pathname) {
  // "/" -> index.html, "/about" -> about.html, everything else as is.
  let file = pathname === "/" ? "/index.html" : decodeURIComponent(pathname);
  if (!path.extname(file)) file += ".html";
  const filePath = path.join(PUBLIC_DIR, file);
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) return null;
  try {
    return (await stat(filePath)).isFile() ? filePath : null;
  } catch {
    return null;
  }
}

async function serveFile(res, filePath, status = 200) {
  const data = await readFile(filePath);
  res.writeHead(status, { "Content-Type": TYPES[path.extname(filePath)] || "application/octet-stream" });
  res.end(data);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");

    // Like Vercel: functions, then files, then rewrites, then the 404 page.
    if (url.pathname.startsWith("/api/") && (await callFunction(url.pathname.slice(5), url, req, res))) return;

    const file = await findFile(url.pathname);
    if (file) return await serveFile(res, file);

    for (const { match, destination } of REWRITES) {
      const m = url.pathname.match(match);
      if (!m) continue;
      const target = new URL(destination.replace(/:(\w+)/g, (_, k) => encodeURIComponent(decodeURIComponent(m.groups[k]))), "http://localhost");
      for (const [k, v] of url.searchParams) if (!target.searchParams.has(k)) target.searchParams.set(k, v);
      if (await callFunction(target.pathname.slice(5), target, req, res)) return;
    }

    await serveFile(res, path.join(PUBLIC_DIR, "404.html"), 404);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Server error");
  }
});

server.listen(PORT, () => console.log(`Dialkeepers running at http://localhost:${PORT}`));
