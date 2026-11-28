// Uploaded images live in MongoDB and are served from /img/<id>.
// The admin page shrinks images in the browser before uploading, so they stay small.
import { ObjectId } from "mongodb";
import { db } from "./db.js";

const images = async () => (await db()).collection("images");

// No SVG: an SVG can carry scripts.
const TYPES = new Set(["image/webp", "image/jpeg", "image/png", "image/gif", "image/avif"]);
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

export async function saveImage({ type, data }) {
  if (!TYPES.has(type)) return { error: "Use a JPG, PNG, WebP, GIF or AVIF image." };
  const bytes = Buffer.from(String(data || ""), "base64");
  if (!bytes.length) return { error: "The image is empty." };
  if (bytes.length > MAX_IMAGE_BYTES) return { error: "The image is too large (3 MB max)." };
  const { insertedId } = await (await images()).insertOne({ type, data: bytes, size: bytes.length, createdAt: new Date() });
  return { id: String(insertedId) };
}

export async function getImage(id) {
  if (!ObjectId.isValid(id)) return null;
  const doc = await (await images()).findOne({ _id: new ObjectId(id) });
  if (!doc) return null;
  return { type: doc.type, bytes: Buffer.from(doc.data.buffer.subarray(0, doc.data.position)) };
}

export async function deleteImages(ids) {
  const valid = ids.filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id));
  if (valid.length) await (await images()).deleteMany({ _id: { $in: valid } });
}
