/* Dialkeepers analytics. Sends page views, clicks, scroll depth, time on page and the
   audit-form steps to /api/collect (stored in our own database, shown in /admin).
   - Visitors in the EU/EEA/UK/Switzerland see a consent banner. Until they accept, nothing is
     stored in their browser beyond this tab's session, and Microsoft Clarity and the Meta Pixel
     are not loaded.
   - Everyone else is remembered with a random visitor id, so returning visitors are recognised.
   Other scripts can record an event with window.dkTrack("lead"). */
(function () {
  "use strict";
  if (navigator.webdriver) return;

  var ENDPOINT = "/api/collect";
  var SESSION_IDLE = 30 * 60 * 1000;

  function get(store, key) {
    try { return window[store].getItem(key); } catch (e) { return null; }
  }
  function set(store, key, value) {
    try { window[store].setItem(key, value); } catch (e) {}
  }
  function id() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      return (c === "x" ? r : (r & 3) | 8).toString(16);
    });
  }

  // A session lasts until the tab closes or 30 minutes without activity.
  var now = Date.now();
  var sid = get("sessionStorage", "dk_sid");
  var lastSeen = Number(get("sessionStorage", "dk_seen") || 0);
  var isNewSession = !sid || now - lastSeen > SESSION_IDLE;
  if (isNewSession) sid = id();
  set("sessionStorage", "dk_sid", sid);
  set("sessionStorage", "dk_seen", String(now));

  var consent = get("localStorage", "dk_consent"); // "granted", "denied", "implied" or null
  var vid = consent === "granted" || consent === "implied" ? get("localStorage", "dk_vid") : null;
  // No choice yet: an id kept in memory only, until we know it may be stored.
  // Turned off: no id at all, so the visit is counted anonymously.
  if (!vid && consent !== "denied") vid = id();

  var queue = [];
  var started = now;
  var maxDepth = 0;
  var seen = {};
  var left = false;

  function event(type, data) {
    var e = { type: type, path: location.pathname, sid: sid, vid: vid, consent: consent };
    for (var k in data) e[k] = data[k];
    return e;
  }

  function send(events, withReply) {
    var body = JSON.stringify({ events: events });
    if (withReply && window.fetch) {
      return fetch(ENDPOINT, { method: "POST", body: body, keepalive: true, headers: { "Content-Type": "text/plain" } })
        .then(function (r) { return r.json(); });
    }
    if (navigator.sendBeacon && navigator.sendBeacon(ENDPOINT, new Blob([body], { type: "text/plain" }))) return null;
    if (window.fetch) fetch(ENDPOINT, { method: "POST", body: body, keepalive: true, headers: { "Content-Type": "text/plain" } }).catch(function () {});
    return null;
  }

  function flush() {
    if (!queue.length) return;
    var batch = queue.splice(0, 50);
    send(batch);
    set("sessionStorage", "dk_seen", String(Date.now()));
  }

  window.dkTrack = function (type, data) {
    queue.push(event(type, data || {}));
    flush();
  };

  // ---------- Page view, then consent and Clarity ----------
  var params = new URLSearchParams(location.search);
  var ref = document.referrer;
  try { if (ref && new URL(ref).host === location.host) ref = ""; } catch (e) { ref = ""; }

  var reply = send(
    [event("pageview", {
      title: document.title,
      ref: ref,
      entry: isNewSession,
      utm: { source: params.get("utm_source") || "", medium: params.get("utm_medium") || "", campaign: params.get("utm_campaign") || "" },
    })],
    true,
  );
  if (reply) {
    reply.then(function (r) {
      if (!r) return;
      if (r.pixelId) pixelId = r.pixelId;
      if (!r.consentRequired) {
        if (!consent) {
          consent = "implied";
          set("localStorage", "dk_consent", consent);
        }
        if (consent !== "denied") {
          remember();
          loadClarity(r.clarityId);
          loadPixel(r.pixelId);
        }
      } else if (consent === "granted") {
        loadClarity(r.clarityId);
        loadPixel(r.pixelId);
      } else if (!consent || consent === "implied") {
        showBanner(r.clarityId, r.pixelId);
      }
    }).catch(function () {});
  }

  function remember() {
    if (vid) set("localStorage", "dk_vid", vid);
  }

  function loadClarity(clarityId) {
    if (!clarityId || window.clarity) return;
    (function (c, l, a, r, i, t, y) {
      c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); };
      t = l.createElement(r); t.async = 1; t.src = "https://www.clarity.ms/tag/" + i;
      y = l.getElementsByTagName(r)[0]; y.parentNode.insertBefore(t, y);
    })(window, document, "clarity", "script", clarityId);
    window.clarity("consentv2", { ad_Storage: "denied", analytics_Storage: "granted" });
  }

  // Meta Pixel (ad measurement). main.js sends "Lead" and "Schedule" through it when it is loaded.
  // The pixel id comes from the server (META_PIXEL_ID in Vercel), so it can change without a code edit.
  var pixelId = null;
  function loadPixel(id) {
    if (id) pixelId = id;
    if (!pixelId || window.fbq) return;
    !function (f, b, e, v, n, t, s) {
      if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
      if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = "2.0"; n.queue = []; t = b.createElement(e); t.async = !0;
      t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s);
    }(window, document, "script", "https://connect.facebook.net/en_US/fbevents.js");
    window.fbq("init", pixelId);
    window.fbq("track", "PageView");
  }

  // The privacy page's buttons call this to change the choice.
  window.dkConsent = function (value) {
    consent = value === "granted" ? "granted" : "denied";
    set("localStorage", "dk_consent", consent);
    if (consent === "denied") {
      try { localStorage.removeItem("dk_vid"); } catch (e) {}
      vid = null;
    } else {
      if (!vid) vid = id();
      remember();
      loadPixel();
    }
    window.dkTrack("consent", { value: consent });
  };

  function showBanner(clarityId, bannerPixelId) {
    if (bannerPixelId) pixelId = bannerPixelId;
    if (document.getElementById("consent")) return;
    var box = document.createElement("section");
    box.id = "consent";
    box.className = "consent on-navy";
    box.setAttribute("aria-label", "Cookie choice");
    box.innerHTML =
      '<p>We use cookies to see how visitors use this site and to measure our ads, so we can improve both. <a href="/privacy">Privacy policy</a></p>' +
      '<div class="consent-actions"><button class="btn btn-small btn-amber" type="button" data-choice="granted">Accept</button>' +
      '<button class="btn btn-small btn-quiet" type="button" data-choice="denied">Decline</button></div>';
    box.addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-choice]");
      if (!btn) return;
      consent = btn.getAttribute("data-choice");
      set("localStorage", "dk_consent", consent);
      if (consent === "granted") {
        remember();
        loadClarity(clarityId);
        loadPixel();
      }
      window.dkTrack("consent", { value: consent });
      box.remove();
    });
    document.body.appendChild(box);
  }

  // ---------- Clicks on links and buttons ----------
  document.addEventListener("click", function (e) {
    var el = e.target.closest && e.target.closest("a, button, summary, [data-track]");
    if (!el || el.closest("#consent")) return;
    var label = (el.getAttribute("data-track") || el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 80);
    var href = el.getAttribute("href") || "";
    if (/^https?:/i.test(href)) {
      try { var u = new URL(href); href = u.host === location.host ? u.pathname + u.hash : u.host + u.pathname; } catch (err) {}
    }
    var section = el.closest("section[id], header, footer, nav");
    queue.push(event("click", {
      label: label,
      href: href,
      section: section ? section.id || section.tagName.toLowerCase() : "",
    }));
    // A link that leaves the page: send now, before the page unloads.
    if (el.tagName === "A" && href && href.charAt(0) !== "#") flush();
  }, true);

  // ---------- The audit form ----------
  var formStarted = false;
  document.addEventListener("focusin", function (e) {
    if (formStarted || !e.target.closest || !e.target.closest("form[data-lead-form]")) return;
    formStarted = true;
    window.dkTrack("form_start");
  });

  // ---------- Scroll depth and the sections people reach ----------
  function depth() {
    var doc = document.documentElement;
    var h = doc.scrollHeight - window.innerHeight;
    var d = h > 0 ? (window.scrollY / h) * 100 : 100;
    if (d > maxDepth) maxDepth = Math.min(100, d);
  }
  window.addEventListener("scroll", depth, { passive: true });
  depth();

  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting && en.target.id) seen[en.target.id] = 1;
      });
    }, { threshold: 0.4 });
    document.querySelectorAll("main section[id]").forEach(function (s) { io.observe(s); });
  }

  // ---------- Leaving the page ----------
  function leave() {
    if (left) return;
    left = true;
    queue.push(event("leave", { dur: Date.now() - started, depth: Math.round(maxDepth), sections: Object.keys(seen) }));
    flush();
  }
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") leave();
    else if (left) {
      // Back on the tab: keep timing this page.
      left = false;
      started = Date.now();
    }
  });
  window.addEventListener("pagehide", leave);
  setInterval(flush, 15000);
})();
