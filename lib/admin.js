// Admin API: /api/admin?action=...
// Everything except "login" and "me" needs the admin cookie. Changes must be JSON POSTs,
// which (with the SameSite=Strict cookie) stops other sites from sending them for you.
import { getQuery, readBody, sendJson } from "./http.js";
import { checkLogin, isAdmin, loginCookie, logoutCookie, credentialsAreSet, MIN_PASSWORD } from "./auth.js";
import { listAll, getById, savePost, deletePost } from "./posts.js";
import { saveImage } from "./images.js";
import { renderMarkdown } from "./blog.js";
import { analyticsReport } from "./analytics.js";

const BODY_LIMIT = 4_500_000; // Vercel's request limit; images are shrunk in the browser first

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const postJson = (p) => ({
  id: String(p._id),
  title: p.title,
  slug: p.slug,
  summary: p.summary,
  body: p.body,
  cover: p.cover,
  coverAlt: p.coverAlt || "",
  status: p.status,
  publishedAt: p.publishedAt,
  updatedAt: p.updatedAt,
});

const ACTIONS = {
  async me(req, res) {
    sendJson(res, 200, { ok: true, admin: isAdmin(req), configured: credentialsAreSet() });
  },

  async login(req, res, body) {
    if (!credentialsAreSet()) {
      return sendJson(res, 503, {
        ok: false,
        message: `Set ADMIN_USERNAME and ADMIN_PASSWORD (at least ${MIN_PASSWORD} characters) first.`,
      });
    }
    if (!checkLogin(body.username, body.password)) {
      await wait(1000); // slow down password guessing
      return sendJson(res, 401, { ok: false, message: "Wrong username or password." });
    }
    sendJson(res, 200, { ok: true }, { "Set-Cookie": loginCookie(req) });
  },

  async logout(req, res) {
    sendJson(res, 200, { ok: true }, { "Set-Cookie": logoutCookie(req) });
  },

  async posts(req, res) {
    sendJson(res, 200, { ok: true, posts: (await listAll()).map(postJson) });
  },

  async post(req, res) {
    const post = await getById(String(getQuery(req).id || ""));
    if (!post) return sendJson(res, 404, { ok: false, message: "Post not found." });
    sendJson(res, 200, { ok: true, post: postJson(post) });
  },

  async save(req, res, body) {
    const { post, error } = await savePost(body);
    if (error) return sendJson(res, 400, { ok: false, message: error });
    sendJson(res, 200, { ok: true, post: postJson(post) });
  },

  async delete(req, res, body) {
    if (!(await deletePost(String(body.id || "")))) return sendJson(res, 404, { ok: false, message: "Post not found." });
    sendJson(res, 200, { ok: true });
  },

  async upload(req, res, body) {
    const { id, error } = await saveImage(body);
    if (error) return sendJson(res, 400, { ok: false, message: error });
    sendJson(res, 200, { ok: true, id, url: `/img/${id}` });
  },

  async analytics(req, res) {
    const q = getQuery(req);
    const report = await analyticsReport({ range: String(q.range || "30d"), tz: String(q.tz || "UTC").slice(0, 60), filters: q });
    sendJson(res, 200, { ok: true, report });
  },

  async preview(req, res, body) {
    sendJson(res, 200, { ok: true, html: renderMarkdown(body.body) });
  },
};

const PUBLIC = new Set(["me", "login"]);
const READS = new Set(["me", "posts", "post", "analytics"]);

export async function handleAdmin(req, res) {
  const action = String(getQuery(req).action || "");
  const run = Object.hasOwn(ACTIONS, action) ? ACTIONS[action] : null;
  if (!run) return sendJson(res, 404, { ok: false, message: "Unknown action." });

  const isRead = READS.has(action);
  if (req.method !== (isRead ? "GET" : "POST")) return sendJson(res, 405, { ok: false, message: "Method not allowed." });
  if (!isRead && !(req.headers["content-type"] || "").includes("application/json")) {
    return sendJson(res, 415, { ok: false, message: "Send JSON." });
  }
  if (!PUBLIC.has(action) && !isAdmin(req)) return sendJson(res, 401, { ok: false, message: "Please log in again." });

  try {
    const body = isRead ? {} : await readBody(req, BODY_LIMIT);
    await run(req, res, body);
  } catch (err) {
    console.error(`Admin ${action} failed:`, err.message);
    sendJson(res, 500, { ok: false, message: "Something went wrong. Try again." });
  }
}
