// Site analytics, stored in MongoDB.
// POST /api/collect receives events from /assets/js/track.js. The admin reads them through
// /api/admin?action=analytics. IP addresses are never stored.
//
// Visitors: with consent (or outside the EU/EEA/UK/CH, where no banner is needed) the browser
// keeps a random visitor id, so returning visitors are recognised. Without consent, visitors
// are counted with a one-way daily hash, which cannot follow anyone across days.
import crypto from "node:crypto";
import { db } from "./db.js";
import { isAdmin } from "./auth.js";
import { sendJson } from "./http.js";

const RETENTION_DAYS = 396; // about 13 months
// Microsoft Clarity project (heatmaps and recordings). Public id; CLARITY_ID overrides it, "off" turns Clarity off.
const CLARITY_ID = process.env.CLARITY_ID === "off" ? null : process.env.CLARITY_ID || "zkqy7dj7s2";
// Meta Pixel (Facebook and Instagram ads). Set META_PIXEL_ID in Vercel to change it, "off" turns it off.
const PIXEL_SETTING = process.env.META_PIXEL_ID || process.env.FB_PIXEL_ID || process.env.FACEBOOK_PIXEL_ID || process.env.PIXEL_ID || "";
const PIXEL_ID = PIXEL_SETTING.trim() === "off" ? null : PIXEL_SETTING.trim() || "1152600700818411";
const CONSENT_REGION = new Set(
  ("AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE " + // EU
    "IS LI NO GB CH").split(" "), // EEA, UK, Switzerland
);
const TYPES = new Set(["pageview", "click", "leave", "form_open", "form_start", "lead", "booked", "consent"]);
const BOT_RE = /bot|crawl|spider|slurp|headless|lighthouse|pingdom|uptime|preview|facebookexternalhit|curl|wget|python|axios|node-fetch|vercel/i;
const UUID_RE = /^[a-f0-9-]{16,40}$/i;

let indexed;
async function collections() {
  const d = await db();
  const events = d.collection("events");
  const visitors = d.collection("visitors");
  indexed ??= Promise.all([
    events.createIndex({ t: 1 }, { expireAfterSeconds: RETENTION_DAYS * 86400 }),
    events.createIndex({ sid: 1, t: 1 }),
    visitors.createIndex({ last: 1 }, { expireAfterSeconds: RETENTION_DAYS * 86400 }),
  ]).catch((err) => {
    indexed = undefined;
    throw err;
  });
  await indexed;
  return { events, visitors };
}

// ---------- collecting ----------

const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function device(ua) {
  if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua)) return "Tablet";
  if (/Mobi|iPhone|iPod|Android/i.test(ua)) return "Mobile";
  return "Desktop";
}
function browser(ua) {
  if (/Edg\//.test(ua)) return "Edge";
  if (/OPR\/|Opera/.test(ua)) return "Opera";
  if (/SamsungBrowser/.test(ua)) return "Samsung Internet";
  if (/Firefox\//.test(ua)) return "Firefox";
  if (/Chrome\/|CriOS/.test(ua)) return "Chrome";
  if (/Safari\//.test(ua)) return "Safari";
  return "Other";
}
function os(ua) {
  if (/iPhone|iPad|iPod/.test(ua)) return "iOS";
  if (/Android/.test(ua)) return "Android";
  if (/Windows/.test(ua)) return "Windows";
  if (/Mac OS X|Macintosh/.test(ua)) return "macOS";
  if (/Linux|CrOS/.test(ua)) return "Linux";
  return "Other";
}

const SOURCES = [
  [/(^|\.)google\./, "Google"],
  [/(^|\.)bing\.com$/, "Bing"],
  [/duckduckgo\.com$/, "DuckDuckGo"],
  [/(^|\.)yahoo\./, "Yahoo"],
  [/chatgpt\.com$|openai\.com$/, "ChatGPT"],
  [/perplexity\.ai$/, "Perplexity"],
  [/claude\.ai$/, "Claude"],
  [/gemini\.google\.com$/, "Gemini"],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me)$|^l\.facebook\.com$|^lm\.facebook\.com$/, "Facebook"],
  [/instagram\.com$/, "Instagram"],
  [/linkedin\.com$|lnkd\.in$/, "LinkedIn"],
  [/^t\.co$|(^|\.)x\.com$|twitter\.com$/, "X (Twitter)"],
  [/youtube\.com$|youtu\.be$/, "YouTube"],
  [/reddit\.com$/, "Reddit"],
];
function sourceOf(refHost, utmSource) {
  if (utmSource) {
    const s = utmSource.toLowerCase();
    const known = { fb: "Facebook", facebook: "Facebook", ig: "Instagram", instagram: "Instagram", google: "Google", linkedin: "LinkedIn", chatgpt: "ChatGPT", "chatgpt.com": "ChatGPT" };
    return known[s] || utmSource;
  }
  if (!refHost) return "Direct";
  for (const [re, name] of SOURCES) if (re.test(refHost)) return name;
  return refHost.replace(/^www\./, "");
}

function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

async function readRaw(req, limit) {
  if (typeof req.body === "string") return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString("utf8");
  if (req.body && typeof req.body === "object") return JSON.stringify(req.body);
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new Error("Body too large");
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function handleCollect(req, res) {
  if (req.method !== "POST") return sendJson(res, 405, { ok: false });
  const ua = String(req.headers["user-agent"] || "");
  const country = String(req.headers["x-vercel-ip-country"] || "").toUpperCase().slice(0, 2) || null;
  const consentRequired = CONSENT_REGION.has(country);
  const reply = { consentRequired, clarityId: CLARITY_ID, pixelId: PIXEL_ID };

  let payload;
  try {
    payload = JSON.parse(await readRaw(req, 32_000));
  } catch {
    return sendJson(res, 400, { ok: false });
  }
  // Bots and the logged-in admin are not counted.
  if (BOT_RE.test(ua) || !ua || isAdmin(req)) return sendJson(res, 200, reply);

  const list = Array.isArray(payload?.events) ? payload.events.slice(0, 50) : [];
  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "").split(",")[0].trim();
  const now = new Date();
  const salt = process.env.ANALYTICS_SALT || process.env.ADMIN_PASSWORD || "dialkeepers";
  const dayHash = crypto.createHash("sha256").update(`${salt}|${now.toISOString().slice(0, 10)}|${ip}|${ua}`).digest("hex").slice(0, 20);
  const base = { country, device: device(ua), browser: browser(ua), os: os(ua) };

  const docs = [];
  for (const e of list) {
    if (!e || !TYPES.has(e.type)) continue;
    const sid = str(e.sid, 40);
    if (!UUID_RE.test(sid)) continue;
    const vidOk = UUID_RE.test(str(e.vid, 40)) && e.consent !== "denied" && (!consentRequired || e.consent === "granted");
    const doc = { t: now, type: e.type, path: str(e.path, 200) || "/", sid, vk: vidOk ? `v:${e.vid}` : `h:${dayHash}`, ...base };
    if (e.type === "pageview") {
      const ref = hostOf(str(e.ref, 500));
      const utm = { source: str(e.utm?.source, 80), medium: str(e.utm?.medium, 80), campaign: str(e.utm?.campaign, 120) };
      doc.title = str(e.title, 160);
      doc.ref = ref || null;
      doc.src = sourceOf(ref, utm.source);
      if (utm.source || utm.medium || utm.campaign) doc.utm = utm;
      doc.entry = e.entry === true;
    } else if (e.type === "click") {
      doc.label = str(e.label, 80);
      doc.href = str(e.href, 200);
      doc.section = str(e.section, 40);
    } else if (e.type === "leave") {
      doc.dur = Math.max(0, Math.min(2 * 3600 * 1000, Number(e.dur) || 0));
      doc.depth = Math.max(0, Math.min(100, Math.round(Number(e.depth) || 0)));
      doc.sections = Array.isArray(e.sections) ? e.sections.slice(0, 20).map((s) => str(s, 40)).filter(Boolean) : [];
    } else if (e.type === "consent") {
      doc.value = e.value === "granted" ? "granted" : "denied";
    }
    docs.push(doc);
  }

  if (docs.length) {
    try {
      const { events, visitors } = await collections();
      await events.insertMany(docs, { ordered: false });
      const keys = [...new Set(docs.filter((d) => d.type === "pageview").map((d) => d.vk))];
      await Promise.all(keys.map((k) => visitors.updateOne({ _id: k }, { $setOnInsert: { first: now }, $set: { last: now } }, { upsert: true })));
    } catch (err) {
      console.error("Analytics not saved:", err.message);
    }
  }
  sendJson(res, 200, reply);
}

// ---------- reporting (admin only) ----------

const RANGES = { today: 0, "7d": 7, "30d": 30, "90d": 90, "12m": 365 };
const MAX_EVENTS = 300_000;

function dayKey(date, tz) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function startOfToday(tz) {
  const now = new Date();
  const today = dayKey(now, tz);
  // Walk back to the first instant that is still "today" in the admin's time zone.
  let t = new Date(now);
  t.setUTCMinutes(0, 0, 0);
  while (dayKey(new Date(t - 3600_000), tz) === today) t = new Date(t - 3600_000);
  return t;
}

function period(range, tz) {
  const days = RANGES[range] ?? 30;
  const today = startOfToday(tz);
  const from = days === 0 ? today : new Date(today - (days - 1) * 86400_000);
  const to = new Date();
  const length = to - from;
  return { from, to, prevFrom: new Date(from - length), prevTo: from, days: Math.max(1, days) };
}

const top = (map, n = 10) =>
  [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([key, count]) => ({ key, count }));

const bump = (map, key, by = 1) => map.set(key, (map.get(key) || 0) + by);

function summarise(evts) {
  const sessions = new Map(); // sid -> { pages: [], first, last, dur, src, country, device, lead, booked, form, sawBook }
  const visitors = new Set();
  let pageviews = 0;
  let leads = 0;
  let booked = 0;
  for (const e of evts) {
    let s = sessions.get(e.sid);
    if (!s) {
      s = { sid: e.sid, pages: [], start: e.t, end: e.t, dur: 0, vk: e.vk, country: e.country, device: e.device, browser: e.browser, os: e.os };
      sessions.set(e.sid, s);
    }
    if (e.t < s.start) s.start = e.t;
    if (e.t > s.end) s.end = e.t;
    visitors.add(e.vk);
    if (e.type === "pageview") {
      pageviews++;
      s.pages.push({ path: e.path, t: e.t });
      if (!s.src) s.src = e.src || "Direct";
      if (e.utm?.campaign && !s.campaign) s.campaign = e.utm.campaign;
      if (e.utm?.source && !s.utmSource) s.utmSource = e.utm.source;
      if (e.utm?.medium && !s.utmMedium) s.utmMedium = e.utm.medium;
    } else if (e.type === "leave") {
      s.dur += e.dur || 0;
      if ((e.sections || []).includes("book")) s.sawBook = true;
    } else if (e.type === "form_open") s.sawBook = true; // opened the audit panel
    else if (e.type === "form_start") s.form = true;
    else if (e.type === "lead") {
      s.lead = true;
      leads++;
    } else if (e.type === "booked") {
      s.booked = true;
      booked++;
    } else if (e.type === "click" && /#book$/.test(e.href || "")) s.sawBook = true;
  }
  for (const s of sessions.values()) if (!s.src) s.src = "Direct";
  const real = [...sessions.values()].filter((s) => s.pages.length > 0);
  const bounces = real.filter((s) => s.pages.length === 1 && !s.form && !s.lead).length;
  const totalDur = real.reduce((a, s) => a + s.dur, 0);
  return {
    sessions: real,
    totals: {
      visitors: visitors.size,
      sessions: real.length,
      pageviews,
      pagesPerVisit: real.length ? pageviews / real.length : 0,
      avgVisit: real.length ? totalDur / real.length : 0,
      bounceRate: real.length ? bounces / real.length : 0,
      leads,
      booked,
      conversion: real.length ? real.filter((s) => s.lead).length / real.length : 0,
    },
  };
}

// ---------- filters ----------
// Every filter works on whole visits: a visit matches, and then all of its events count.

export const DURATIONS = [
  ["0-10s", "Under 10 seconds", 0, 10e3],
  ["10-30s", "10 to 30 seconds", 10e3, 30e3],
  ["30s-2m", "30 seconds to 2 minutes", 30e3, 120e3],
  ["2-10m", "2 to 10 minutes", 120e3, 600e3],
  ["10m+", "Over 10 minutes", 600e3, Infinity],
];
const OUTCOMES = { form: (s) => s.form || s.lead, lead: (s) => s.lead, booked: (s) => s.booked, none: (s) => !s.form && !s.lead };
const FILTER_KEYS = ["country", "source", "campaign", "utmSource", "device", "browser", "os", "entry", "page", "duration", "visitor", "outcome"];

const visitLength = (s) => Math.max(s.dur, s.end - s.start);

export function cleanFilters(q) {
  const f = {};
  for (const k of FILTER_KEYS) {
    const v = typeof q?.[k] === "string" ? q[k].trim().slice(0, 200) : "";
    if (v) f[k] = v;
  }
  return f;
}

function matches(s, f, returning) {
  if (f.country && (s.country || "Unknown") !== f.country) return false;
  if (f.source && s.src !== f.source) return false;
  if (f.campaign && (s.campaign || "(none)") !== f.campaign) return false;
  if (f.utmSource && (s.utmSource || "(none)") !== f.utmSource) return false;
  if (f.device && s.device !== f.device) return false;
  if (f.browser && s.browser !== f.browser) return false;
  if (f.os && s.os !== f.os) return false;
  if (f.entry && s.pages[0]?.path !== f.entry) return false;
  if (f.page && !s.pages.some((x) => x.path === f.page)) return false;
  if (f.duration) {
    const d = DURATIONS.find((x) => x[0] === f.duration);
    const len = visitLength(s);
    if (d && !(len >= d[2] && len < d[3])) return false;
  }
  if (f.visitor === "returning" && !returning.has(s.vk)) return false;
  if (f.visitor === "new" && returning.has(s.vk)) return false;
  if (f.outcome && OUTCOMES[f.outcome] && !OUTCOMES[f.outcome](s)) return false;
  return true;
}

// The choices for each dropdown, from all visits in the period (ignoring the filters).
function filterOptions(sessions) {
  const count = (fn) => {
    const m = new Map();
    for (const s of sessions) {
      const v = fn(s);
      if (v) bump(m, v);
    }
    return top(m, 50);
  };
  const pages = new Map();
  for (const s of sessions) for (const p of new Set(s.pages.map((x) => x.path))) bump(pages, p);
  return {
    country: count((s) => s.country || "Unknown"),
    source: count((s) => s.src),
    campaign: count((s) => s.campaign || "(none)"),
    utmSource: count((s) => s.utmSource || "(none)"),
    device: count((s) => s.device),
    browser: count((s) => s.browser),
    os: count((s) => s.os),
    entry: count((s) => s.pages[0]?.path),
    page: top(pages, 50),
    duration: DURATIONS.map(([key]) => ({ key, count: sessions.filter((s) => matches(s, { duration: key }, new Set())).length })),
  };
}

async function returningSet(visitors, keys, before) {
  if (!keys.length) return new Set();
  const docs = await visitors.find({ _id: { $in: keys }, first: { $lt: before } }, { projection: { _id: 1 } }).toArray();
  return new Set(docs.map((d) => d._id));
}

export async function analyticsReport({ range = "30d", tz = "UTC", filters = {} } = {}) {
  const { events, visitors } = await collections();
  const p = period(range, tz);
  const f = cleanFilters(filters);
  const filtered = Object.keys(f).length > 0;
  const fields = { _id: 0, t: 1, type: 1, path: 1, sid: 1, vk: 1, src: 1, utm: 1, country: 1, device: 1, browser: 1, os: 1, label: 1, href: 1, section: 1, dur: 1, depth: 1, sections: 1 };
  const prevFields = filtered ? fields : { _id: 0, t: 1, type: 1, sid: 1, vk: 1, dur: 1, sections: 1, href: 1, path: 1 };
  const [allCur, allPrev, liveSids] = await Promise.all([
    events.find({ t: { $gte: p.from, $lt: p.to } }, { projection: fields }).sort({ t: 1 }).limit(MAX_EVENTS).toArray(),
    events.find({ t: { $gte: p.prevFrom, $lt: p.prevTo } }, { projection: prevFields }).sort({ t: 1 }).limit(MAX_EVENTS).toArray(),
    events.distinct("sid", { t: { $gte: new Date(Date.now() - 5 * 60_000) } }),
  ]);

  // Returning visitors: first seen before this period (only visitors with a remembered id).
  const everyone = summarise(allCur);
  const returningNow = await returningSet(visitors, [...new Set(everyone.sessions.map((s) => s.vk))], p.from);
  const options = filterOptions(everyone.sessions);

  // Apply the filters to whole visits, in this period and the one before (for the comparison).
  let cur = allCur;
  let prev = allPrev;
  if (filtered) {
    const keepNow = new Set(everyone.sessions.filter((s) => matches(s, f, returningNow)).map((s) => s.sid));
    cur = allCur.filter((e) => keepNow.has(e.sid));
    const before = summarise(allPrev);
    const returningBefore = f.visitor ? await returningSet(visitors, [...new Set(before.sessions.map((s) => s.vk))], p.prevFrom) : new Set();
    const keepBefore = new Set(before.sessions.filter((s) => matches(s, f, returningBefore)).map((s) => s.sid));
    prev = allPrev.filter((e) => keepBefore.has(e.sid));
  }

  const now = filtered ? summarise(cur) : everyone;
  const before = summarise(prev);
  const returning = [...new Set(now.sessions.map((s) => s.vk))].filter((k) => returningNow.has(k)).length;

  // One point per day (one per hour for "today").
  const hourly = range === "today";
  const bucket = (d) => (hourly ? new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(d) + ":00" : dayKey(d, tz));
  const series = new Map();
  if (hourly) for (let h = 0; h < 24; h++) series.set(String(h).padStart(2, "0") + ":00", { pageviews: 0, visitors: new Set(), leads: 0 });
  else for (let i = 0; i < p.days; i++) series.set(dayKey(new Date(p.from.getTime() + i * 86400_000 + 3 * 3600_000), tz), { pageviews: 0, visitors: new Set(), leads: 0 });
  for (const e of cur) {
    const b = series.get(bucket(e.t));
    if (!b) continue;
    if (e.type === "pageview") {
      b.pageviews++;
      b.visitors.add(e.vk);
    } else if (e.type === "lead") b.leads++;
  }

  // Pages, entries, flows, clicks, sources, places, devices.
  const pages = new Map();
  const pageStats = new Map(); // path -> { dur, depth, n, visitors:Set }
  const entries = new Map();
  const exits = new Map();
  const flows = new Map();
  const clicks = new Map();
  const sources = new Map();
  const campaigns = new Map();
  const countries = new Map();
  const devices = new Map();
  const browsers = new Map();
  const systems = new Map();
  for (const e of cur) {
    if (e.type === "pageview") {
      bump(pages, e.path);
      const st = pageStats.get(e.path) || { dur: 0, depth: 0, n: 0, visitors: new Set() };
      st.visitors.add(e.vk);
      pageStats.set(e.path, st);
    } else if (e.type === "leave") {
      const st = pageStats.get(e.path) || { dur: 0, depth: 0, n: 0, visitors: new Set() };
      st.dur += e.dur || 0;
      st.depth += e.depth || 0;
      st.n++;
      pageStats.set(e.path, st);
    } else if (e.type === "click" && e.label) {
      bump(clicks, JSON.stringify([e.label, e.href || "", e.path]));
    }
  }
  for (const s of now.sessions) {
    bump(sources, s.src);
    if (s.campaign) bump(campaigns, s.campaign);
    bump(countries, s.country || "Unknown");
    bump(devices, s.device || "Other");
    bump(browsers, s.browser || "Other");
    bump(systems, s.os || "Other");
    bump(entries, s.pages[0].path);
    bump(exits, s.pages[s.pages.length - 1].path);
    for (let i = 1; i < s.pages.length; i++) {
      if (s.pages[i].path !== s.pages[i - 1].path) bump(flows, `${s.pages[i - 1].path}\u0000${s.pages[i].path}`);
    }
  }

  const sessionsN = now.sessions.length;
  const funnel = [
    { step: "Visited the site", count: sessionsN },
    { step: "Saw the audit form", count: now.sessions.filter((s) => s.sawBook || s.form || s.lead).length },
    { step: "Started the form", count: now.sessions.filter((s) => s.form || s.lead).length },
    { step: "Sent the form", count: now.sessions.filter((s) => s.lead).length },
    { step: "Booked a call", count: now.sessions.filter((s) => s.booked).length },
  ];

  const recent = [...now.sessions]
    .sort((a, b) => b.start - a.start)
    .slice(0, 25)
    .map((s) => ({
      start: s.start,
      dur: Math.max(s.dur, s.end - s.start),
      src: s.src,
      country: s.country,
      device: s.device,
      browser: s.browser,
      returning: false,
      pages: s.pages.map((x) => x.path),
      form: !!s.form,
      lead: !!s.lead,
      booked: !!s.booked,
      vk: s.vk,
    }));
  for (const r of recent) {
    r.returning = returningNow.has(r.vk);
    delete r.vk;
  }

  return {
    range,
    filters: f,
    options,
    from: p.from,
    to: p.to,
    hourly,
    live: liveSids.length,
    clarityId: CLARITY_ID,
    totals: { ...now.totals, returning, newVisitors: Math.max(0, now.totals.visitors - returning) },
    previous: before.totals,
    series: [...series.entries()].map(([key, b]) => ({ key, pageviews: b.pageviews, visitors: b.visitors.size, leads: b.leads })),
    pages: top(pages, 15).map(({ key, count }) => {
      const st = pageStats.get(key) || { dur: 0, depth: 0, n: 0, visitors: new Set() };
      return { path: key, views: count, visitors: st.visitors.size, avgTime: st.n ? st.dur / st.n : 0, avgDepth: st.n ? st.depth / st.n : 0 };
    }),
    entries: top(entries),
    exits: top(exits),
    flows: top(flows, 12).map(({ key, count }) => {
      const [from, to] = key.split("\u0000");
      return { from, to, count };
    }),
    clicks: top(clicks, 15).map(({ key, count }) => {
      const [label, href, path] = JSON.parse(key);
      return { label, href, path, count };
    }),
    sources: top(sources, 12),
    campaigns: top(campaigns, 8),
    countries: top(countries, 12),
    devices: top(devices),
    browsers: top(browsers, 6),
    systems: top(systems, 6),
    funnel,
    recent,
    truncated: cur.length >= MAX_EVENTS,
  };
}
