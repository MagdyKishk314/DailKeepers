// Admin login: a username and password (ADMIN_USERNAME, ADMIN_PASSWORD), kept in a signed,
// HTTP-only cookie for 7 days. Changing either one logs out every session.
import crypto from "node:crypto";

const COOKIE = "dk_admin";
const MAX_AGE = 7 * 24 * 60 * 60; // seconds
export const MIN_PASSWORD = 12;

const sha256 = (s) => crypto.createHash("sha256").update(s).digest();
const same = (a, b) => crypto.timingSafeEqual(sha256(String(a ?? "")), sha256(String(b)));

function credentials() {
  const username = (process.env.ADMIN_USERNAME || "").trim();
  const password = process.env.ADMIN_PASSWORD || "";
  return username && password.length >= MIN_PASSWORD ? { username, password } : null;
}

const sign = (value) => {
  const c = credentials();
  return crypto.createHmac("sha256", sha256(`dk-session:${c.username}:${c.password}`)).update(value).digest("hex");
};

export function credentialsAreSet() {
  return credentials() !== null;
}

export function checkLogin(username, password) {
  const c = credentials();
  if (!c) return false;
  // Check both, always, so the response time doesn't reveal which one was wrong.
  const userOk = same(String(username ?? "").trim(), c.username);
  const passOk = same(password, c.password);
  return userOk && passOk;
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
  if (!credentials()) return false;
  const cookie = (req.headers.cookie || "").split(/;\s*/).find((c) => c.startsWith(COOKIE + "="));
  if (!cookie) return false;
  const [expires, sig] = cookie.slice(COOKIE.length + 1).split(".");
  if (!expires || !sig || Number(expires) < Date.now()) return false;
  const expected = sign(expires);
  return sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}
