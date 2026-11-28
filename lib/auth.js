// Admin login: one password (ADMIN_PASSWORD), kept in a signed, HTTP-only cookie for 7 days.
// Changing ADMIN_PASSWORD logs out every session.
import crypto from "node:crypto";

const COOKIE = "dk_admin";
const MAX_AGE = 7 * 24 * 60 * 60; // seconds
export const MIN_PASSWORD = 12;

const sha256 = (s) => crypto.createHash("sha256").update(s).digest();

function password() {
  const p = process.env.ADMIN_PASSWORD || "";
  return p.length >= MIN_PASSWORD ? p : null;
}

const sign = (value) => crypto.createHmac("sha256", sha256("dk-session:" + password())).update(value).digest("hex");

export function passwordIsSet() {
  return password() !== null;
}

export function checkPassword(input) {
  if (!password()) return false;
  return crypto.timingSafeEqual(sha256(String(input ?? "")), sha256(password()));
}

const isHttps = (req) => req.headers["x-forwarded-proto"] === "https" || req.socket?.encrypted;

export function loginCookie(req) {
  const expires = String(Date.now() + MAX_AGE * 1000);
  const secure = isHttps(req) ? "; Secure" : "";
  return `${COOKIE}=${expires}.${sign(expires)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${MAX_AGE}${secure}`;
}

export function logoutCookie(req) {
  const secure = isHttps(req) ? "; Secure" : "";
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`;
}

export function isAdmin(req) {
  if (!password()) return false;
  const cookie = (req.headers.cookie || "").split(/;\s*/).find((c) => c.startsWith(COOKIE + "="));
  if (!cookie) return false;
  const [expires, sig] = cookie.slice(COOKIE.length + 1).split(".");
  if (!expires || !sig || Number(expires) < Date.now()) return false;
  const expected = sign(expires);
  return sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}
