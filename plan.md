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

## Conversion and retention plan (top priority)

Goal: more visitors stay, reach the audit form and book a call. Also on the Miro board, in the Improvement Plans box inside the Website frame.

What the first 30 days of analytics say (46 visits, so a direction, not proof):

- 80% of visits come from Facebook and 85% are on phones.
- 91% leave after one page; the average visit is 17 seconds.
- The home page is scrolled only 16%: just 3 of 46 visits reached the audit form.
- 1 lead, 0 booked calls. Most visits come from Egypt, which is not our market.

Targets (now → goal): bounce rate 91% → under 60% · average visit 17 s → over 1 min · saw the audit form 7% → 1 in 3 · visits that become leads 2% → 4% · leads that book a call 0 of 1 → half · returning visitors 0 → 1 in 10 within 3 months.

### 1. Measure the right people

- [ ] Target Facebook ads at call center owners in the US, UK and Canada.
- [ ] Tag every ad link with `utm_campaign` so each ad shows in the analytics filters.
- [ ] Keep our own visits out: log in to the admin before testing the site.
- [ ] One landing page per ad, saying the same thing as the ad.

### 2. Win the first 5 seconds on phones

- [x] Sticky "Free audit" bar at the bottom of the screen on phones (2026-11-28).
- [ ] Shorter phone hero: headline, one line and the button, without scrolling.
- [ ] Show the 3 problems as tappable cards right under the hero.
- [ ] Check load speed inside the Facebook app browser; aim for under 2 seconds.

### 3. Make asking easy

- [x] Short first step: name, WhatsApp number and dialer; email, company, seats and message are optional (2026-11-28).
- [x] Every free-audit button opens the short form in a panel, wherever the visitor is (2026-11-28). Opening it counts as "saw the audit form" in analytics.
- [ ] WhatsApp chat button for phone visitors.
- [x] A "Get your free audit" button after Problems, How it works and Promises (home), and after How it works (AI Automation, Build Your CRM) (2026-11-28).
- [ ] Confirmation email: what happens next, plus the booking link.

### 4. Show proof

- [ ] 1 or 2 client results with numbers (DIDs cut, money saved).
- [ ] A picture of a sample weekly report.
- [ ] Keeper faces and names on the home page.
- [ ] A no-risk line by every button: free, no access needed, no contract.

### 5. Catch people who are not ready yet (retention)

- [ ] Free DID calculator: "How many numbers do you really need?"
- [ ] Dialer health checklist in exchange for an email.
- [ ] Retarget visitors and form starters with Meta ads.
- [ ] One guide a week, shared on LinkedIn, Facebook and Telegram.

### 7. Page speed (target: page shows in under 0.5 s)

Measured with Lighthouse (phone test = slow 4G and a mid-range phone). Before → after, median of 4 runs: blocking time 5.2 s → 2.4 s, speed index 5.9 s → 4.2 s. Desktop: first paint 0.3 s, main content 0.6 s.

- [x] Hero shows instantly (its fade-in kept phones busy ~1.4 s).
- [x] Endless animations start after the page loads; the moving line is still on phones.
- [x] Cheaper effects: dot pulse via transform/opacity, logo-row edge fade via overlays, solid top bar on phones.
- [x] Home page cached at Vercel's edge (fresh on every deploy); fonts cached 1 year, images 30 days.
- [ ] Inline the CSS in the home page and trim the fonts, to cut first paint on slow 4G phones (now ~1.6 s, set by the network).
- [ ] Facebook ads link to https://www.dialkeepers.pro directly (the non-www address adds a redirect).

### 6. Test one change at a time

- [ ] 2 weeks per change, compared in Admin > Analytics.
- [ ] Filter Facebook + Mobile to see the real audience.
- [ ] Watch bounce, saw the form, leads and booked calls.
- [ ] Keep what wins, undo what does not.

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
