// Public blog: /blog, /blog/<slug>, /api/posts (for the slider), /img/<id> and /sitemap.xml.
import { Marked } from "marked";
import { esc, getQuery, sendHtml, sendJson, PUBLIC_CACHE } from "./http.js";
import { page, SITE } from "./layout.js";
import { listPublished, getPublished, listForSitemap } from "./posts.js";
import { getImage } from "./images.js";

const PER_PAGE = 12;

// Post bodies are Markdown written by the admin. The post title is the page's only h1,
// so "#" and "##" are both section headings (h2); "###" and smaller stay as they are.
const markdown = new Marked({
  gfm: true,
  renderer: {
    heading({ tokens, depth }) {
      const level = Math.max(depth, 2);
      return `<h${level}>${this.parser.parseInline(tokens)}</h${level}>\n`;
    },
    // Raw HTML in a post is shown as text, so a post can never run scripts on the site.
    html({ text }) {
      return esc(text);
    },
    image({ href, title, text }) {
      const t = title ? ` title="${esc(title)}"` : "";
      return `<img src="${esc(href)}" alt="${esc(text)}"${t} loading="lazy" decoding="async">`;
    },
  },
});
const stripTags = (html) =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
const anchor = (s) =>
  stripTags(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "") || "section";

// Section headings get ids, so Google and readers can link straight to a section (#what-is-a-power-dialer).
export function renderMarkdown(md) {
  const used = new Map();
  return markdown
    .parse(String(md || ""))
    // Tables scroll sideways on small screens instead of widening the page.
    .replace(/<table>/g, '<div class="table-scroll"><table>')
    .replace(/<\/table>/g, "</table></div>")
    .replace(/<h([23])>([\s\S]*?)<\/h\1>/g, (_, level, inner) => {
    let id = anchor(inner);
    const n = (used.get(id) || 0) + 1;
    used.set(id, n);
    if (n > 1) id += `-${n}`;
    return `<h${level} id="${id}">${inner}</h${level}>`;
  });
}

// A post's FAQ: a "## Frequently asked questions" (or "FAQ") section with each question as a "###" heading.
// It becomes FAQPage structured data, so search engines and AI answers can read the questions directly.
export function extractFaq(md) {
  const lines = String(md || "").split(/\r?\n/);
  const start = lines.findIndex((l) => /^#{1,2}\s+.*\b(faqs?|frequently asked|common questions)\b/i.test(l));
  if (start === -1) return [];
  const faq = [];
  let current = null;
  for (const line of lines.slice(start + 1)) {
    if (/^#{1,2}\s/.test(line)) break; // the next main section ends the FAQ
    const q = line.match(/^###\s+(.+)/);
    if (q) {
      current = { q: stripTags(markdown.parseInline(q[1])), a: [] };
      faq.push(current);
    } else if (current) {
      current.a.push(line);
    }
  }
  return faq
    .map(({ q, a }) => ({ q, a: stripTags(markdown.parse(a.join("\n"))) }))
    .filter(({ q, a }) => q && a);
}

const isoDate = (d) => new Date(d).toISOString();
const niceDate = (d) =>
  new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export function postCard(p, headingLevel = 3) {
  const media = p.cover
    ? `<img src="/img/${esc(p.cover)}" alt="" loading="lazy" decoding="async">`
    : `<svg viewBox="0 0 72 64" aria-hidden="true"><use href="#logo"/></svg>`;
  return `<li><article class="post-card">
  <div class="post-media${p.cover ? "" : " post-media-empty"}">${media}</div>
  <div class="post-text">
    <p class="post-date"><time datetime="${isoDate(p.publishedAt)}">${niceDate(p.publishedAt)}</time></p>
    <h${headingLevel}><a href="/blog/${esc(p.slug)}">${esc(p.title)}</a></h${headingLevel}>
    <p>${esc(p.summary)}</p>
  </div>
</article></li>`;
}

const CTA = `<section class="on-dark band cta-band" aria-labelledby="h-cta">
  <div class="wrap">
    <p class="eyebrow">Free audit</p>
    <h2 id="h-cta">Want us to look at your dialer?</h2>
    <p class="sub">Book a free call. We look at your numbers, data and dialing and tell you what we would change. No access needed.</p>
    <div class="actions">
      <a class="btn btn-amber" href="/#book">Get your free dialer audit</a>
    </div>
  </div>
</section>`;

const hero = (eyebrow, title, lede, tag = "section") => `<div class="frame">
  <${tag} class="panel panel-short on-navy" id="top"${tag === "section" ? ' aria-labelledby="h-hero"' : ""}>
    <div class="hero-bg" aria-hidden="true"></div>
    <div class="wrap hero">
      <div class="hero-copy hero-in">
        <p class="eyebrow">${eyebrow}</p>
        <h1 id="h-hero">${esc(title)}</h1>
        <p class="lede">${esc(lede)}</p>
      </div>
    </div>
  </${tag}>
</div>`;

const breadcrumbs = (items) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: items.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: SITE + path })),
});

function unavailable(res, err) {
  console.error("Blog unavailable:", err.message);
  sendHtml(
    res,
    503,
    page({
      title: "Blog | Dialkeepers",
      description: "The Dialkeepers blog.",
      path: "/blog",
      noindex: true,
      body: hero("Blog", "The blog is taking a short break.", "Please try again in a few minutes."),
    }),
    { "Cache-Control": "no-store" },
  );
}

function notFound(res) {
  sendHtml(
    res,
    404,
    page({
      title: "Post not found | Dialkeepers",
      description: "This post does not exist.",
      path: "/blog",
      noindex: true,
      body: `${hero("Blog", "We couldn’t find that post.", "It may have been moved or removed.")}
<section class="on-light band"><div class="wrap"><p><a class="btn" href="/blog">See all posts</a></p></div></section>`,
    }),
    PUBLIC_CACHE,
  );
}

async function blogIndex(req, res) {
  const n = Math.max(1, Math.min(1000, parseInt(getQuery(req).page, 10) || 1));
  const { items, total } = await listPublished({ limit: PER_PAGE, skip: (n - 1) * PER_PAGE });
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  if (n > pages) return notFound(res);
  const path = n === 1 ? "/blog" : `/blog?page=${n}`;

  const list = items.length
    ? `<ul class="post-grid">${items.map((p) => postCard(p, 2)).join("\n")}</ul>`
    : `<p class="empty">No posts yet. Check back soon.</p>`;
  const pager =
    pages > 1
      ? `<nav class="pager" aria-label="Blog pages">
  ${n > 1 ? `<a class="btn btn-quiet" href="${n === 2 ? "/blog" : `/blog?page=${n - 1}`}" rel="prev">Newer posts</a>` : "<span></span>"}
  <span>Page ${n} of ${pages}</span>
  ${n < pages ? `<a class="btn btn-quiet" href="/blog?page=${n + 1}" rel="next">Older posts</a>` : "<span></span>"}
</nav>`
      : "";

  const description = "Practical guides for small call center owners: phone numbers, lead data, dialing speed, AI and the tools around your dialer.";
  sendHtml(
    res,
    200,
    page({
      title: n === 1 ? "Dialer Guides & Blog for Call Center Owners | Dialkeepers" : `Blog, page ${n} | Dialkeepers`,
      description,
      path,
      jsonLd: [
        {
          "@context": "https://schema.org",
          "@type": "Blog",
          "@id": `${SITE}/blog#blog`,
          name: "Dialkeepers Blog",
          url: `${SITE}/blog`,
          description,
          publisher: { "@type": "Organization", "@id": `${SITE}/#org`, name: "Dialkeepers", url: `${SITE}/` },
        },
        breadcrumbs([["Dialkeepers", "/"], ["Blog", "/blog"]]),
      ],
      body: `${hero("Blog", "Guides for call center owners.", "Practical notes on running a dialer: numbers, data, dialing speed and the tools around them.")}

  <section class="on-light band" aria-labelledby="h-posts">
    <div class="wrap">
      <h2 class="sr-only" id="h-posts">Latest posts</h2>
      ${list}
      ${pager}
    </div>
  </section>

${CTA}`,
    }),
    PUBLIC_CACHE,
  );
}

async function blogPost(req, res, slug) {
  const post = await getPublished(slug);
  if (!post) return notFound(res);
  const path = `/blog/${post.slug}`;
  const image = post.cover ? `${SITE}/img/${post.cover}` : undefined;
  const coverAlt = post.coverAlt || "";
  const cover = post.cover
    ? `<img class="post-cover" src="/img/${esc(post.cover)}" alt="${esc(coverAlt)}" width="1600" height="900" decoding="async" fetchpriority="high">`
    : "";
  const published = isoDate(post.publishedAt);
  const modified = isoDate(post.updatedAt || post.publishedAt);
  const words = stripTags(markdown.parse(post.body || "")).split(" ").filter(Boolean).length;
  const faq = extractFaq(post.body);
  const org = { "@type": "Organization", "@id": `${SITE}/#org`, name: "Dialkeepers", url: `${SITE}/` };

  sendHtml(
    res,
    200,
    page({
      title: `${post.title} | Dialkeepers`,
      description: post.summary,
      path,
      type: "article",
      image,
      imageAlt: coverAlt,
      meta: [
        ["article:published_time", published],
        ["article:modified_time", modified],
      ],
      jsonLd: [
        {
          "@context": "https://schema.org",
          "@type": "BlogPosting",
          "@id": `${SITE}${path}#post`,
          headline: post.title,
          description: post.summary,
          url: SITE + path,
          mainEntityOfPage: SITE + path,
          inLanguage: "en",
          datePublished: published,
          dateModified: modified,
          wordCount: words,
          ...(image ? { image: { "@type": "ImageObject", url: image, ...(coverAlt ? { caption: coverAlt } : {}) } } : {}),
          author: org,
          publisher: org,
          isPartOf: { "@id": `${SITE}/blog#blog` },
        },
        ...(faq.length >= 2
          ? [
              {
                "@context": "https://schema.org",
                "@type": "FAQPage",
                "@id": `${SITE}${path}#faq`,
                mainEntity: faq.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
              },
            ]
          : []),
        breadcrumbs([["Dialkeepers", "/"], ["Blog", "/blog"], [post.title, path]]),
      ],
      body: `<article aria-labelledby="h-hero">
${hero(`<a href="/blog">Blog</a> <span aria-hidden="true">&middot;</span> <time datetime="${published}">${niceDate(post.publishedAt)}</time>`, post.title, post.summary, "header")}
  <div class="on-light band">
    <div class="wrap post-body">
      ${cover}
      <div class="prose">
${renderMarkdown(post.body)}
      </div>
      <p class="post-back"><a href="/blog"><span aria-hidden="true">&larr;</span> All posts</a></p>
    </div>
  </div>
</article>

${CTA}`,
    }),
    PUBLIC_CACHE,
  );
}

// GET /blog and /blog/<slug> (server.js passes the slug as ?slug=)
export async function handleBlog(req, res) {
  try {
    const { slug } = getQuery(req);
    if (slug) return await blogPost(req, res, String(slug));
    return await blogIndex(req, res);
  } catch (err) {
    return unavailable(res, err);
  }
}

// GET /api/posts?limit=6: the newest posts for the landing-page slider.
export async function handlePosts(req, res) {
  try {
    const limit = Math.max(1, Math.min(12, parseInt(getQuery(req).limit, 10) || 6));
    const { items } = await listPublished({ limit });
    sendJson(
      res,
      200,
      {
        posts: items.map((p) => ({
          title: p.title,
          url: `/blog/${p.slug}`,
          summary: p.summary,
          cover: p.cover ? `/img/${p.cover}` : null,
          date: isoDate(p.publishedAt),
          dateText: niceDate(p.publishedAt),
        })),
      },
      PUBLIC_CACHE,
    );
  } catch (err) {
    console.error("Posts unavailable:", err.message);
    sendJson(res, 503, { posts: [] });
  }
}

// GET /img/<id>: images never change once uploaded, so they can be cached for a year.
export async function handleImage(req, res) {
  try {
    const image = await getImage(String(getQuery(req).id || ""));
    if (!image) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Not found");
    }
    res.writeHead(200, {
      "Content-Type": image.type,
      "Content-Length": image.bytes.length,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(image.bytes);
  } catch (err) {
    console.error("Image unavailable:", err.message);
    res.writeHead(503, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Unavailable");
  }
}

// GET /sitemap.xml: the fixed pages plus every published post.
const STATIC_PAGES = [
  ["/", "weekly", "1.0"],
  ["/ai-automation", "monthly", "0.8"],
  ["/build-your-crm", "monthly", "0.8"],
  ["/about", "monthly", "0.6"],
  ["/blog", "weekly", "0.7"],
  ["/privacy", "yearly", "0.2"],
];
const PAGES_UPDATED = "2026-11-28";

export async function handleSitemap(req, res) {
  let posts = [];
  try {
    posts = await listForSitemap();
  } catch (err) {
    console.error("Sitemap without posts:", err.message);
  }
  const urls = [
    ...STATIC_PAGES.map(([p, freq, pri]) => `  <url><loc>${SITE}${p}</loc><lastmod>${PAGES_UPDATED}</lastmod><changefreq>${freq}</changefreq><priority>${pri}</priority></url>`),
    ...posts.map((p) => `  <url><loc>${SITE}/blog/${esc(p.slug)}</loc><lastmod>${isoDate(p.updatedAt).slice(0, 10)}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>`),
  ];
  res.writeHead(200, { "Content-Type": "application/xml; charset=utf-8", ...PUBLIC_CACHE });
  res.end(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`);
}
