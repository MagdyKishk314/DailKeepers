# Dialkeepers website: improvement plan

Ideas for improving dialkeepers.pro, in rough priority order. Tick items off as they ship and add new ideas to the backlog at the end.

The Miro board shows the landing page 1:1 with the reasons behind each design choice: the Website frame (https://miro.com/app/board/uXjVEKf4fGM=/?moveToWidget=3458764691856243052).

## Done

- [x] Pages: Home (Managing Your Dialer), AI Automation, Build Your CRM, About
- [x] Audit form emails leads, then opens Calendly to book
- [x] Structured data (Organization, Service, FAQ, Breadcrumbs), sitemap, robots.txt, llms.txt, social share image
- [x] Accessible, semantic HTML
- [x] Meta Pixel on all pages, with a "Lead" event on form submit
- [x] Vercel Web Analytics on all pages
- [x] Blog (/blog) with a "From the blog" slider on the service pages, stored in MongoDB; the sitemap lists posts automatically
- [x] Admin panel (/admin): username and password, write, edit, delete and publish posts, with image uploads
- [x] SEO pass: www URLs everywhere, keyword-first titles (dialer management, dialer admin), descriptions under 160 characters, dialer admin FAQ, brand name variants in structured data, PNG logo
- [x] First post: Predictive vs. Power Dialer (SEO-optimised, FAQ structured data)

## 0. Admin panel next steps

- [x] MongoDB Atlas and the admin login set up in Vercel (2026-11-28). Next: write more posts.
- [x] **Analytics page in the admin** (built 2026-11-28): visitors, sources, pages, journeys, clicks, scroll, form funnel, countries, devices; Microsoft Clarity for heatmaps and recordings.
- [ ] Clean up images that were uploaded but never saved into a post.
- [ ] Optional: schedule posts for a future date, and post categories or tags once there are 10+ posts.

## 1. Capture and measure every lead (now)

- [x] Microsoft Clarity connected (project zkqy7dj7s2).
- [x] Meta Pixel waits for cookie consent in the EU/EEA/UK/CH.
- [x] Privacy policy page (/privacy), linked from the footer and the cookie banner.
- [ ] Set up the privacy@dialkeepers.pro mailbox (or change the address in public/privacy.html).
- [ ] Have the privacy policy reviewed by a lawyer before running ads in the EU/UK.

- [ ] Send a test audit request on the live site. Confirm it reaches Gmail and that "Lead" shows in Meta Test Events. This also confirms the SMTP env vars are set in Vercel.
- [ ] Turn Web Analytics on in the Vercel dashboard and check that visits appear.
- [x] Fire a Meta "Schedule" event when someone books in Calendly.
- [x] Cookie consent banner for EU/EEA/UK/CH visitors.

## 2. Show proof

- [ ] One or two client results with real numbers, e.g. "cut DIDs from 120 to 45, saved $X a month". Anonymised is fine.
- [ ] A sample weekly report on the home page.
- [ ] Demos on the service pages: an Agent Coach training plan (AI Automation) and a Sheet CRM template (Build Your CRM).
- [ ] A "who you'll work with" section on About, with real names and photos of the Keepers.

## 3. Make booking easier

- [ ] Make phone and seats optional, or move them into Calendly's questions. Compare lead numbers over 2–3 weeks.
- [ ] Test showing a "from $X/month" price.

## 4. SEO

### Setup

- [ ] Add the site to Google Search Console (the www.dialkeepers.pro property) and submit https://www.dialkeepers.pro/sitemap.xml.
- [ ] Search Console: request indexing for the home page and /blog/predictive-vs-power-dialer.
- [ ] Add the site to Bing Webmaster Tools. Bing also feeds ChatGPT search and Copilot.
- [ ] Make sure dialkeepers.pro and www.dialkeepers.pro end up on the same address (Vercel domain settings).
- [ ] After 2–3 weeks, use the Search Console "Queries" report to pick the next pages to write.

### Content

One solid page a week beats ten thin ones. Pages that differ only by the dialer name can hurt the whole site.

- [ ] **Dialer pages:** "[dialer] management / support / admin", each covering that dialer's common problems, how we fix them, an FAQ and the audit form.
  - Start with the 3 dialers clients use most, out of: ReadyMode, Convoso, VICIdial, CallTools, GoHighLevel, Enzo.
- [ ] **Problem guides:** each answers one question and links to the free audit.
  - "Why are my numbers flagged as spam?"
  - "Best dial ratio for a predictive dialer"
  - "How often to recycle leads"
  - "How many DIDs per agent?"
  - "Low contact rate: causes and fixes"
- [ ] **Pages for the other services:** e.g. "AI call scoring for call centers" and "Google Sheets CRM for call centers".

### Trust signals

- [ ] Set up a Google Business Profile named "Dialkeepers" and ask clients for reviews.
- [ ] Create a LinkedIn company page "Dialkeepers" and add it (and any other profiles) to the Organization `sameAs` list on the home page. This is the strongest signal for brand searches like "Dial Keepers".
- [ ] Get listed on Clutch or G2, and in the partner directories some dialer companies run.
- [ ] Link a founder LinkedIn profile from the About page, with a real name and photo.
- [ ] Add results and reviews to the pages once we have them.

### AI answers (ChatGPT, Perplexity, Google AI Overviews)

- [ ] Start each guide with a short, direct answer, then explain.
- [ ] Use specific numbers and facts ("rest a flagged DID for 30 days"), which AI answers quote more often.
- [ ] Keep llms.txt updated as pages are added.

## 5. Housekeeping

- [ ] Once the site passes about 10 pages, add a small build step so the header, footer and sitemap are generated in one place, and guides can be written in Markdown.
- [ ] Run Lighthouse and fix what it flags.
- [x] Fonts are hosted on the site.

## What we need from the business

- Client results with numbers (for proof and case studies)
- A real weekly report example (anonymised)
- Team names and photos
- Which dialers clients use most, and the common problems on each
- A decision on showing a starting price

## Backlog

Add new ideas here.

- Hide Calendly's cookie banner (`hide_gdpr_banner=1`) if it clashes with our own consent banner.
