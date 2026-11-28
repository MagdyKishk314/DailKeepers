/* Dialkeepers landing page. No dependencies.
   Everything on the page is in the HTML already, so crawlers, screen readers and no-JS
   visitors see all of it. This script adds a little motion on top:
   - animates the hero signal (jagged when unmanaged, steady once managed)
   - fades sections in once, as they arrive
   - firms up the top bar once the page has scrolled
   - sends the form without a page reload, then shows the Calendly calendar */
(function () {
  "use strict";

  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var hasIO = "IntersectionObserver" in window;

  /* ---------- Top bar: firmer glass once the page has scrolled ---------- */
  var topbar = document.getElementById("topbar");
  if (topbar) {
    var ticking = false;
    var syncTopbar = function () {
      topbar.classList.toggle("is-stuck", window.scrollY > 24);
      ticking = false;
    };
    window.addEventListener(
      "scroll",
      function () {
        if (!ticking) {
          ticking = true;
          window.requestAnimationFrame(syncTopbar);
        }
      },
      { passive: true }
    );
    syncTopbar();
  }

  if (hasIO && !reduce) {
    /* ---------- Fade sections in, once ---------- */
    var targets = [].slice.call(
      document.querySelectorAll(
        "main .head, .problem, .timeline li, .tile, .tier, .note, .faq details, " +
          "#book .split > div:first-child, .form-card"
      )
    );
    var revealIO = new IntersectionObserver(
      function (items) {
        items.forEach(function (item) {
          if (!item.isIntersecting) return;
          item.target.classList.add("in");
          revealIO.unobserve(item.target);
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -6% 0px" }
    );
    targets.forEach(function (el) {
      var siblings = el.parentElement ? [].slice.call(el.parentElement.children) : [el];
      var delay = Math.min(siblings.indexOf(el), 5) * 70;
      el.style.setProperty("--d", delay + "ms");
      el.classList.add("reveal");
      revealIO.observe(el);
    });
  }

  /* ---------- Products dropdown: click or tap to open, Esc or a click outside to close ---------- */
  var menuItem = document.querySelector(".has-menu");
  var menuBtn = menuItem && menuItem.querySelector(".menu-btn");
  if (menuBtn) {
    var setMenu = function (open) {
      menuItem.classList.toggle("open", open);
      menuBtn.setAttribute("aria-expanded", String(open));
    };
    menuBtn.addEventListener("click", function () {
      setMenu(!menuItem.classList.contains("open"));
    });
    document.addEventListener("click", function (ev) {
      if (!menuItem.contains(ev.target)) setMenu(false);
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && menuItem.classList.contains("open")) {
        setMenu(false);
        menuBtn.focus();
      }
    });
    // Close when keyboard focus moves out of the menu.
    menuItem.addEventListener("focusout", function (ev) {
      if (!menuItem.contains(ev.relatedTarget)) setMenu(false);
    });
  }

  /* ---------- Logo row: keyboard-reachable pause button ---------- */
  var logos = document.querySelector(".logos");
  var toggle = logos && logos.querySelector(".marquee-toggle");
  if (toggle) {
    toggle.addEventListener("click", function () {
      var paused = logos.classList.toggle("is-paused");
      toggle.setAttribute("aria-pressed", String(paused));
      toggle.textContent = paused ? "Play logo animation" : "Pause logo animation";
    });
  }

  /* ---------- Endless animations wait until the page has loaded and the browser is idle ---------- */
  // Moving things during load kept phones busy for over a second. CSS animations (the logo row,
  // the dot's pulse) start when <html> gets .is-idle.
  var onIdle = function (fn) {
    var later = function () {
      if (window.requestIdleCallback) window.requestIdleCallback(fn, { timeout: 2500 });
      else setTimeout(fn, 1200);
    };
    if (document.readyState === "complete") later();
    else window.addEventListener("load", later);
  };
  onIdle(function () {
    document.documentElement.classList.add("is-idle");
  });

  /* ---------- Hero signal: jagged on the left, steady on the right ---------- */
  var signal = document.querySelector(".signal");
  if (signal) {
    var paths = signal.querySelectorAll(".sig");
    var dot = signal.querySelector(".sig-dot");
    var W = 1000;
    var MID = 100;
    // Points along the line: fewer on phones, where every frame costs more.
    var STEP = window.innerWidth < 700 ? 20 : 8;

    // 0 on the left (unmanaged), easing to 1 on the right (managed).
    var calmAt = function (u) {
      var k = Math.min(1, Math.max(0, (u - 0.38) / 0.24));
      return k * k * (3 - 2 * k);
    };
    var yAt = function (u, t) {
      var calm = calmAt(u);
      var chaos =
        (0.55 * Math.sin(u * 38 + t * 2.3) +
          0.35 * Math.sin(u * 71 - t * 3.1 + 1.3) +
          0.25 * Math.sin(u * 113 + t * 4.7 + 2.1)) *
        (0.6 + 0.4 * Math.sin(u * 9 + t * 1.7));
      var steady = Math.sin(u * 16 - t * 1.4);
      return MID + (1 - calm) * 70 * chaos + calm * 24 * steady;
    };
    var draw = function (t) {
      for (var i = 0; i < paths.length; i++) {
        // The two echoes are fainter copies a little behind in time and smaller.
        var lag = (paths.length - 1 - i) * 0.6;
        var scale = 1 - (paths.length - 1 - i) * 0.25;
        var d = "M0 " + yAt(0, t - lag).toFixed(1);
        for (var x = STEP; x <= W; x += STEP) {
          var y = MID + (yAt(x / W, t - lag) - MID) * scale;
          d += "L" + x + " " + y.toFixed(1);
        }
        paths[i].setAttribute("d", d);
      }
      if (dot) dot.style.top = (yAt(0.5, t) / 2).toFixed(2) + "%";
    };

    // A still frame right away; the motion starts only once the page has loaded and the
    // browser is idle, so it never slows down the first view.
    draw(0);
    // Phones get the still line: redrawing it every frame kept a phone's processor busy for
    // about 1.5 seconds while the page loads. Larger screens keep the motion.
    var animate = !reduce && window.matchMedia("(min-width: 701px)").matches;
    if (animate) {
      // Only animate while the hero is on screen, at 30 frames a second.
      var running = false;
      var last = 0;
      var loop = function (now) {
        if (!running) return;
        if (now - last >= 33) {
          last = now;
          draw(now / 1000);
        }
        requestAnimationFrame(loop);
      };
      var start = function (on) {
        if (on && !running) {
          running = true;
          requestAnimationFrame(loop);
        } else if (!on) {
          running = false;
        }
      };
      var begin = function () {
        if (hasIO) {
          new IntersectionObserver(function (items) {
            start(items[0].isIntersecting);
          }).observe(signal);
        } else {
          start(true);
        }
      };
      onIdle(begin);
    }
  }

  /* ---------- Booking: after the form is sent, swap it for the Calendly calendar ---------- */
  var CALENDLY_URL = "https://calendly.com/magdy314-work/free-audit?background_color=f7f5f0&primary_color=f2a33a";
  // ---------- Blog slider on the landing pages ----------
  // The section stays hidden until there are published posts to show.
  var strip = document.querySelector("[data-blog-strip]");
  if (strip && window.fetch) {
    fetch("/api/posts?limit=8", { headers: { Accept: "application/json" } })
      .then(function (res) {
        return res.ok ? res.json() : { posts: [] };
      })
      .then(function (data) {
        var posts = (data && data.posts) || [];
        if (!posts.length) return;
        var track = strip.querySelector(".strip-track");
        posts.forEach(function (p) {
          track.appendChild(blogCard(p));
        });
        strip.hidden = false;

        var buttons = strip.querySelectorAll(".strip-btn");
        var update = function () {
          var max = track.scrollWidth - track.clientWidth;
          buttons[0].disabled = track.scrollLeft <= 1;
          buttons[1].disabled = track.scrollLeft >= max - 1;
          buttons[0].hidden = buttons[1].hidden = max <= 1;
        };
        Array.prototype.forEach.call(buttons, function (btn) {
          btn.addEventListener("click", function () {
            var step = track.firstElementChild ? track.firstElementChild.offsetWidth + 24 : track.clientWidth;
            track.scrollBy({ left: step * Number(btn.getAttribute("data-dir")) });
          });
        });
        track.addEventListener("scroll", update, { passive: true });
        window.addEventListener("resize", update);
        update();
      })
      .catch(function () {});
  }

  function blogCard(p) {
    var make = function (tag, cls, text) {
      var n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text) n.textContent = text;
      return n;
    };
    var li = make("li");
    var card = make("article", "post-card");
    var media = make("div", "post-media" + (p.cover ? "" : " post-media-empty"));
    if (p.cover) {
      var img = make("img");
      img.src = p.cover;
      img.alt = "";
      img.loading = "lazy";
      img.decoding = "async";
      media.appendChild(img);
    } else {
      media.innerHTML = '<svg viewBox="0 0 72 64" aria-hidden="true"><use href="#logo"/></svg>';
    }
    var text = make("div", "post-text");
    var date = make("p", "post-date");
    var time = make("time", "", p.dateText);
    time.setAttribute("datetime", p.date);
    date.appendChild(time);
    var h3 = make("h3");
    var link = make("a", "", p.title);
    link.href = p.url;
    h3.appendChild(link);
    text.appendChild(date);
    text.appendChild(h3);
    text.appendChild(make("p", "", p.summary));
    card.appendChild(media);
    card.appendChild(text);
    li.appendChild(card);
    return li;
  }

  /* ---------- The audit form: send it, then book a call in Calendly ---------- */
  var CALENDLY_JS = "https://assets.calendly.com/assets/external/widget.js";

  // Calendly tells the page when a call is booked: record it in our analytics and for Meta ads.
  window.addEventListener("message", function (e) {
    if (e.origin !== "https://calendly.com" || !e.data || e.data.event !== "calendly.event_scheduled") return;
    if (window.dkTrack) window.dkTrack("booked");
    if (window.fbq) window.fbq("track", "Schedule");
  });

  function loadCalendly(frame, lead) {
    // Pre-fill the visitor's name, and their email if they gave one.
    var contact = lead.contact || lead.email || "";
    var url = CALENDLY_URL + "&name=" + encodeURIComponent(lead.name || "") +
      (contact.indexOf("@") > 0 ? "&email=" + encodeURIComponent(contact) : "");
    var init = function () {
      frame.textContent = "";
      window.Calendly.initInlineWidget({ url: url, parentElement: frame });
    };
    if (window.Calendly) return init();
    var script = document.createElement("script");
    script.src = CALENDLY_JS;
    script.async = true;
    script.onload = init;
    document.head.appendChild(script);
  }

  // Sends a lead form without a page reload. On success: count the lead, then onDone(payload).
  function wireLeadForm(form, msg, onDone) {
    if (!form || !msg || !window.fetch) return;
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      if (!form.checkValidity()) {
        form.reportValidity();
        return;
      }
      var button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      msg.textContent = "Sending.";
      var payload = { page: location.pathname };
      new FormData(form).forEach(function (value, key) {
        payload[key] = value;
      });
      fetch("/api/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
      })
        .then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (data) {
            if (res.ok && data.ok) {
              msg.textContent = "";
              if (window.fbq) window.fbq("track", "Lead");
              if (window.dkTrack) window.dkTrack("lead");
              onDone(payload);
            } else {
              msg.textContent = data.message || "Something went wrong. Try again in a minute.";
            }
          });
        })
        .catch(function () {
          msg.textContent = "Could not reach the server. Check your connection and try again.";
        })
        .then(function () {
          button.disabled = false;
        });
    });
  }

  // The full form at the bottom of the home page.
  var bookForm = document.getElementById("book-form");
  wireLeadForm(bookForm, document.getElementById("form-msg"), function (lead) {
    var booking = document.getElementById("booking");
    bookForm.hidden = true;
    booking.hidden = false;
    document.getElementById("booking-h").focus();
    loadCalendly(document.getElementById("booking-frame"), lead);
  });

  /* ---------- Audit panel: every "free audit" link opens the short form right where you are ---------- */
  var DIALERS = ["ReadyMode", "Convoso", "GoHighLevel", "CallTools", "VICIdial", "Enzo Dialer"];
  var panel = null;

  function buildPanel() {
    var d = document.createElement("dialog");
    d.className = "audit-dialog";
    d.id = "audit";
    d.setAttribute("aria-labelledby", "audit-h");
    d.innerHTML =
      '<div class="audit-sheet on-dark">' +
      '<button class="audit-close" type="button" aria-label="Close">&times;</button>' +
      '<div class="audit-step" id="audit-step">' +
      '<p class="eyebrow">Free audit</p>' +
      '<h2 id="audit-h">Get your free dialer audit.</h2>' +
      '<p class="audit-sub">Takes 20 seconds. Free, no access needed, no commitment.</p>' +
      '<form class="audit-form" id="audit-form" action="/api/lead" method="post" data-lead-form novalidate>' +
      '<div class="field"><label for="a-name">Name</label><input id="a-name" name="name" autocomplete="name" maxlength="120" required></div>' +
      '<div class="field"><label for="a-phone">WhatsApp number</label><input id="a-phone" name="phone" type="tel" autocomplete="tel" maxlength="40" placeholder="+1 555 123 4567" required></div>' +
      '<div class="field"><label for="a-email">Email <span class="opt">(optional)</span></label><input id="a-email" name="email" type="email" autocomplete="email" maxlength="200" placeholder="you@company.com"></div>' +
      '<div class="field"><label for="a-platform">Your dialer</label><input id="a-platform" name="platform" list="a-dialers" maxlength="80" placeholder="Pick one or type yours" required>' +
      '<datalist id="a-dialers">' + DIALERS.map(function (x) { return '<option value="' + x + '"></option>'; }).join("") + "</datalist></div>" +
      '<div class="hp" aria-hidden="true"><label for="a-web">Leave this empty</label><input id="a-web" name="website" tabindex="-1" autocomplete="off"></div>' +
      '<button class="btn btn-amber audit-submit" type="submit">Get my free audit</button>' +
      '<p class="form-msg" id="audit-msg" role="status" aria-live="polite"></p>' +
      "</form></div>" +
      '<div class="booking" id="audit-booking" hidden>' +
      '<h2 id="audit-done" tabindex="-1">Thanks. Now pick a time for your call.</h2>' +
      "<p>Your details are in. Choose a slot below and it goes straight into our calendar.</p>" +
      '<div class="booking-frame" id="audit-frame"></div>' +
      '<p class="booking-alt">Calendar not loading? <a href="https://calendly.com/magdy314-work/free-audit" target="_blank" rel="noopener">Open it in a new tab</a>.</p>' +
      "</div></div>";
    document.body.appendChild(d);

    d.querySelector(".audit-close").addEventListener("click", function () { d.close(); });
    // A click on the dimmed area around the panel closes it.
    d.addEventListener("click", function (e) { if (e.target === d) d.close(); });
    d.addEventListener("close", function () {
      document.documentElement.classList.remove("audit-open");
      syncBar();
    });
    wireLeadForm(d.querySelector("#audit-form"), d.querySelector("#audit-msg"), function (lead) {
      d.querySelector("#audit-step").hidden = true;
      d.querySelector("#audit-booking").hidden = false;
      d.querySelector("#audit-done").focus();
      loadCalendly(d.querySelector("#audit-frame"), lead);
    });
    return d;
  }

  function openPanel() {
    panel = panel || buildPanel();
    if (panel.open) return;
    document.documentElement.classList.add("audit-open");
    panel.showModal();
    syncBar();
    if (window.dkTrack) window.dkTrack("form_open");
    var first = panel.querySelector("#audit-step:not([hidden]) input");
    if (first) first.focus();
  }

  var canPanel = typeof HTMLDialogElement === "function" && "showModal" in HTMLDialogElement.prototype;
  if (canPanel) {
    document.addEventListener("click", function (e) {
      var a = e.target.closest && e.target.closest('a[href="#book"], a[href="/#book"]');
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      openPanel();
    });
  }

  /* ---------- Phones: a "free audit" bar fixed to the bottom of the screen ---------- */
  var bar = document.createElement("div");
  bar.className = "audit-bar";
  bar.hidden = true;
  bar.innerHTML = '<a class="btn btn-amber" href="/#book">Get your free dialer audit</a>';
  document.body.appendChild(bar);

  var bookVisible = false;
  var bookSection = document.getElementById("book");
  if (bookSection && "IntersectionObserver" in window) {
    new IntersectionObserver(function (items) {
      bookVisible = items[0].isIntersecting;
      syncBar();
    }).observe(bookSection);
  }
  // Shown once the visitor scrolls past most of the first screen; hidden while the form itself,
  // the panel or the cookie banner is on screen.
  function syncBar() {
    var show = window.scrollY > window.innerHeight * 0.6 && !bookVisible &&
      !(panel && panel.open) && !document.getElementById("consent");
    bar.hidden = !show;
    document.documentElement.classList.toggle("has-audit-bar", show);
  }
  window.addEventListener("scroll", syncBar, { passive: true });
  window.addEventListener("resize", syncBar);
  syncBar();
})();
