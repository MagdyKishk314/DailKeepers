// Handles POST /api/lead: checks the audit form and emails it to you.
// Called by server.js for POST /api/lead.
import nodemailer from "nodemailer";
import { esc as escapeHtml, readBody } from "./http.js";

const FIELDS = {
  name: "Name",
  company: "Company",
  email: "Email",
  phone: "Phone / WhatsApp",
  platform: "Dialer",
  seats: "Seats",
  message: "Message",
  page: "Sent from",
};
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Digits plus the usual separators, and at least 7 digits.
const isPhone = (v) => /^[+\d\s().-]+$/.test(v) && v.replace(/\D/g, "").length >= 7;

async function sendEmail(lead) {
  const { SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_USER || !SMTP_PASS) throw new Error("SMTP_USER and SMTP_PASS are not set");
  const port = Number(process.env.SMTP_PORT || 465);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port,
    secure: port === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });

  const rows = Object.entries(FIELDS).filter(([key]) => lead[key]);
  await transport.sendMail({
    from: process.env.LEAD_EMAIL_FROM || SMTP_USER,
    to: process.env.LEAD_EMAIL_TO || SMTP_USER,
    ...(lead.email ? { replyTo: lead.email } : {}),
    subject: `New audit request: ${lead.company || lead.name}`.replace(/[\r\n]+/g, " ").slice(0, 120),
    text: rows.map(([key, label]) => `${label}: ${lead[key]}`).join("\n"),
    html:
      "<h2>New free-audit request</h2><table cellpadding=\"6\">" +
      rows
        .map(([key, label]) => `<tr><td><b>${label}</b></td><td>${escapeHtml(lead[key]).replace(/\n/g, "<br>")}</td></tr>`)
        .join("") +
      "</table>",
  });
}

export async function handleLead(req, res) {
  const wantsJson = (req.headers.accept || "").includes("application/json");
  const reply = (status, message) => {
    if (wantsJson) {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: status === 200, message }));
    } else if (status === 200) {
      res.writeHead(303, { Location: "/thanks" });
      res.end();
    } else {
      res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(`${message}\n\nGo back and try again.`);
    }
  };

  if (req.method !== "POST") return reply(405, "Method not allowed.");

  let body;
  try {
    body = await readBody(req);
  } catch {
    return reply(400, "Check the form and try again.");
  }

  // Hidden spam trap: bots fill it, people never see it. Pretend it worked.
  if (body.website) return reply(200);

  const lead = {};
  for (const key of Object.keys(FIELDS)) lead[key] = String(body[key] ?? "").trim().slice(0, 2000);
  lead.page = lead.page.slice(0, 200);

  // The short form has one "WhatsApp or email" field; it goes to email or phone by its shape.
  const contact = String(body.contact ?? "").trim().slice(0, 200);
  if (contact) {
    if (contact.includes("@")) lead.email ||= contact;
    else lead.phone ||= contact;
  }

  if (!lead.name || !lead.platform || (!lead.email && !lead.phone)) {
    return reply(400, "Fill in your name, your WhatsApp number or email, and your dialer.");
  }
  if (lead.email && !EMAIL_RE.test(lead.email)) return reply(400, "Enter a valid email.");
  if (lead.phone && !isPhone(lead.phone)) return reply(400, "Enter a valid WhatsApp or phone number, with the country code.");

  try {
    await sendEmail(lead);
  } catch (err) {
    console.error("Could not email lead:", err.message);
    return reply(500, "Something went wrong on our side. Try again in a minute.");
  }
  return reply(200);
}
