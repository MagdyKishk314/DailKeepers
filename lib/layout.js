// The page shell for server-rendered pages (the blog). It matches the static pages in public/:
// if you change the header, footer or tracking there, change it here too.
import { esc } from "./http.js";

export const SITE = "https://www.dialkeepers.pro";
const OG_IMAGE = `${SITE}/assets/img/og-image.png`;

const SERVICES = [
  ["/", "Managing Your Dialer", "Keepers run your dialer for you."],
  ["/ai-automation", "AI Automation", "AI automations built around your process."],
  ["/build-your-crm", "Build Your CRM", "An automated Google Sheet or a custom CRM."],
];

const TRACKING = `<script>window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments)};</script><script defer src="/_vercel/insights/script.js"></script>
<!-- Meta Pixel Code --><script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','2337230370408550');fbq('track','PageView');</script><!-- End Meta Pixel Code -->`;

const PIXEL_NOSCRIPT = `<noscript><img height="1" width="1" style="display:none" alt="" src="https://www.facebook.com/tr?id=2337230370408550&amp;ev=PageView&amp;noscript=1"></noscript>`;

const SPRITE = `<svg class="sprite" width="0" height="0" aria-hidden="true" focusable="false">
  <symbol id="logo" viewBox="0 0 72 64">
    <path class="logo-d" d="M8 0H32A32 32 0 0 1 32 64H8A8 8 0 0 1 0 56V8A8 8 0 0 1 8 0Z"/>
    <path class="logo-k" d="M28 20a7 7 0 0 1 3.4 13.1L35 47H21l3.6-13.9A7 7 0 0 1 28 20Z"/>
    <circle cx="64" cy="8" r="7" fill="#12A36B"/>
  </symbol>
</svg>`;

const CHEVRON = '<svg class="chev" viewBox="0 0 12 8" aria-hidden="true" focusable="false"><path d="M1 1.5l5 5 5-5"/></svg>';
const BRAND = '<a class="brand" href="/" aria-label="Dialkeepers home"><svg viewBox="0 0 72 64" aria-hidden="true"><use href="#logo"/></svg><span>Dialkeepers</span></a>';

function header(current) {
  const items = SERVICES.map(([h, n, d]) => `<li><a href="${h}"><b>${n}</b><span>${d}</span></a></li>`).join("");
  const cur = (p) => (current === p ? ' aria-current="page"' : "");
  return `<header class="site-header topbar on-navy" id="topbar">
  <div class="topbar-inner">
    ${BRAND}
    <nav aria-label="Main">
      <ul class="nav-links">
        <li class="has-menu"><button class="menu-btn" type="button" aria-expanded="false" aria-controls="services-menu">Services${CHEVRON}</button><ul class="menu" id="services-menu">${items}</ul></li><li><a href="/about">About</a></li><li><a href="/blog"${cur("/blog")}>Blog</a></li>
      </ul>
    </nav>
    <a class="btn btn-small" href="/#book">Free audit</a>
  </div>
</header>`;
}

function footer() {
  const links = SERVICES.map(([h, n]) => `<li><a href="${h}">${n}</a></li>`).join("");
  return `<footer class="on-light site-footer">
  <div class="wrap">
    ${BRAND}
    <nav aria-label="Site"><ul class="footer-links">${links}<li><a href="/about">About</a></li><li><a href="/blog">Blog</a></li></ul></nav>
    <p>Stop wasting money on your dialer. &copy; Dialkeepers</p>
  </div>
</footer>`;
}

// Safe inside <script type="application/ld+json">: no "</script>" can break out.
const ldJson = (data) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;

export function page({ title, description, path, body, current = "/blog", type = "website", image, imageAlt, meta = [], jsonLd = [], noindex = false }) {
  const url = SITE + path;
  const img = image || OG_IMAGE;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="${noindex ? "noindex" : "index, follow, max-image-preview:large"}">
${noindex ? "" : `<link rel="canonical" href="${esc(url)}">\n`}<meta name="theme-color" content="#0A1826">
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="Dialkeepers">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(img)}">
${imageAlt ? `<meta property="og:image:alt" content="${esc(imageAlt)}">\n` : ""}${meta.map(([p, c]) => `<meta property="${esc(p)}" content="${esc(c)}">\n`).join("")}<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${esc(img)}">
<link rel="icon" href="/assets/img/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/assets/fonts/bricolage-grotesque-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/manrope-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/css/styles.css">
${jsonLd.map(ldJson).join("")}
${TRACKING}
</head>
<body>
${PIXEL_NOSCRIPT}
${SPRITE}
<a class="skip" href="#main">Skip to content</a>

${header(current)}

<main id="main" tabindex="-1">
${body}
</main>

${footer()}
<script src="/assets/js/main.js" defer></script>
<script src="/assets/js/track.js" defer></script>
</body>
</html>
`;
}
