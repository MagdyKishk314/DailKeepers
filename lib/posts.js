// Blog posts in MongoDB: { title, slug, summary, body (Markdown), cover (image id), status, dates }.
import { ObjectId } from "mongodb";
import { db } from "./db.js";
import { deleteImages } from "./images.js";

const posts = async () => (await db()).collection("posts");

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const IMAGE_ID_RE = /\/img\/([a-f0-9]{24})/g;

export const slugify = (s) =>
  String(s)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");

const CARD_FIELDS = { title: 1, slug: 1, summary: 1, cover: 1, publishedAt: 1, updatedAt: 1 };
const text = (v, max) => String(v ?? "").trim().slice(0, max);

export async function listPublished({ limit = 12, skip = 0 } = {}) {
  const c = await posts();
  const filter = { status: "published" };
  const [items, total] = await Promise.all([
    c.find(filter, { projection: CARD_FIELDS }).sort({ publishedAt: -1 }).skip(skip).limit(limit).toArray(),
    c.countDocuments(filter),
  ]);
  return { items, total };
}

export async function getPublished(slug) {
  if (!SLUG_RE.test(slug || "")) return null;
  return (await posts()).findOne({ slug, status: "published" });
}

export async function listForSitemap() {
  return (await posts()).find({ status: "published" }, { projection: { slug: 1, updatedAt: 1 } }).toArray();
}

export async function listAll() {
  return (await posts()).find({}, { projection: { body: 0 } }).sort({ updatedAt: -1 }).toArray();
}

export async function getById(id) {
  if (!ObjectId.isValid(id)) return null;
  return (await posts()).findOne({ _id: new ObjectId(id) });
}

// Creates or updates a post. Returns { post } or { error }.
export async function savePost(input) {
  const status = input.status === "published" ? "published" : "draft";
  const data = {
    title: text(input.title, 200),
    slug: text(input.slug, 80) || slugify(input.title),
    summary: text(input.summary, 300),
    body: String(input.body ?? "").slice(0, 100_000),
    cover: ObjectId.isValid(input.cover) ? String(input.cover) : null,
    coverAlt: text(input.coverAlt, 200),
    status,
  };
  if (!data.title) return { error: "Add a title." };
  if (!SLUG_RE.test(data.slug)) return { error: "The URL can only use lowercase letters, numbers and dashes." };
  if (status === "published" && (!data.summary || !data.body.trim())) {
    return { error: "Add a summary and some content before publishing." };
  }

  const c = await posts();
  const now = new Date();
  try {
    if (input.id) {
      const existing = await getById(input.id);
      if (!existing) return { error: "This post no longer exists." };
      // The publish date is set the first time a post goes live and kept after that.
      data.publishedAt = existing.publishedAt || (status === "published" ? now : null);
      data.updatedAt = now;
      await c.updateOne({ _id: existing._id }, { $set: data });
      return { post: { ...existing, ...data } };
    }
    const post = { ...data, publishedAt: status === "published" ? now : null, createdAt: now, updatedAt: now };
    const { insertedId } = await c.insertOne(post);
    return { post: { ...post, _id: insertedId } };
  } catch (err) {
    if (err.code === 11000) return { error: "Another post already uses this URL." };
    throw err;
  }
}

// Deletes the post and any images that no other post uses.
export async function deletePost(id) {
  const post = await getById(id);
  if (!post) return false;
  const c = await posts();
  await c.deleteOne({ _id: post._id });
  const ids = new Set([post.cover, ...[...(post.body || "").matchAll(IMAGE_ID_RE)].map((m) => m[1])].filter(Boolean));
  const unused = [];
  for (const imageId of ids) {
    const usedElsewhere = await c.countDocuments({ $or: [{ cover: imageId }, { body: { $regex: imageId } }] });
    if (!usedElsewhere) unused.push(imageId);
  }
  await deleteImages(unused);
  return true;
}
