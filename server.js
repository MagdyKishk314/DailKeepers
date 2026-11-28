// The site's Node server. Vercel runs this file as the app, and `npm start` runs it locally
// (http://localhost:3000). It serves public/, the audit form, the blog and the admin API.
// Keep the handlers as static imports: Vercel only bundles files it can see imported.
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { handleLead } from "./lib/lead.js";
import { handleBlog, handlePosts, handleImage, handleSitemap } from "./lib/blog.js";
import { handleAdmin } from "./lib/admin.js";
import { handleCollect } from "./lib/analytics.js";
import { credentialsAreSet } from "./lib/auth.js";
import { db } from "./lib/db.js";

// Load .env if there is one (locally; Vercel sets env vars itself).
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

const API = {
  "/api/lead": handleLead,
  "/api/posts": handlePosts,
  "/api/admin": handleAdmin,
  "/api/collect": handleCollect,
};

// Page routes. Each returns [handler, extra query params].
const ROUTES = [
  [/^\/blog\/?$/, () => [handleBlog, {}]],
  [/^\/blog\/([^/]+)\/?$/, (m) => [handleBlog, { slug: decodeURIComponent(m[1]) }]],
  [/^\/img\/([^/]+)$/, (m) => [handleImage, { id: m[1] }]],
  [/^\/sitemap\.xml$/, () => [handleSitemap, {}]],
];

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

// Pages: Vercel's edge keeps a copy for an hour (each deploy starts a fresh cache), so visitors
// don't wait for the server. Fonts never change; images rarely do.
function cacheFor(filePath, status) {
  if (status !== 200) return "no-store";
  const ext = path.extname(filePath);
  if (ext === ".html") return "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400";
  if (ext === ".woff2") return "public, max-age=31536000, immutable";
  if ([".png", ".webp", ".svg"].includes(ext)) return "public, max-age=2592000";
  return "public, max-age=0, must-revalidate";
}

async function serveFile(res, filePath, status = 200) {
  const data = await readFile(filePath);
  res.writeHead(status, {
    "Content-Type": TYPES[path.extname(filePath)] || "application/octet-stream",
    "Cache-Control": cacheFor(filePath, status),
  });
  res.end(data);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    req.query = Object.fromEntries(url.searchParams);

    const api = API[url.pathname];
    if (api) return await api(req, res);

    for (const [pattern, route] of ROUTES) {
      const m = url.pathname.match(pattern);
      if (!m) continue;
      const [handler, params] = route(m);
      Object.assign(req.query, params);
      return await handler(req, res);
    }

    const file = await findFile(url.pathname);
    if (file) return await serveFile(res, file);

    await serveFile(res, path.join(PUBLIC_DIR, "404.html"), 404);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Server error");
  }
});

server.listen(PORT, () => {
  console.log(`Dialkeepers running at http://localhost:${PORT}`);
  checkSetup();
});

// Prints whether MongoDB and the admin login are ready, so problems show up at startup.
async function checkSetup() {
  console.log(
    credentialsAreSet()
      ? "Admin login: ready (/admin)"
      : "Admin login: not set up. Set ADMIN_USERNAME and ADMIN_PASSWORD (12+ characters) in .env",
  );
  if (!process.env.MONGODB_URI) {
    console.log("MongoDB: not configured. Set MONGODB_URI in .env (the blog is off until then)");
    return;
  }
  try {
    const database = await db();
    await database.command({ ping: 1 });
    const posts = await database.collection("posts").countDocuments();
    const published = await database.collection("posts").countDocuments({ status: "published" });
    console.log(`MongoDB: connected to "${database.databaseName}" (${posts} posts, ${published} published)`);
  } catch (err) {
    // Never print the connection string: it can contain the password.
    const reason = String(err.message).replace(/mongodb(\+srv)?:\/\/\S+/g, "<MONGODB_URI>");
    console.log(`MongoDB: NOT connected. ${reason}`);
    if (/auth/i.test(reason)) console.log("  Check MONGODB_USER and MONGODB_PASS.");
    else if (/ENOTFOUND|querySrv|ECONNREFUSED|timed out|Server selection/i.test(reason)) {
      console.log("  Check the cluster address in MONGODB_URI, and that your IP is allowed in Atlas > Network Access.");
    }
  }
}
