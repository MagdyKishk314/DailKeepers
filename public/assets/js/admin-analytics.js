// Admin analytics view: fetches /api/admin?action=analytics and draws it.
// Charts are plain SVG: one series at a time in navy, hairline grid, hover tooltip, table view.
window.dkAnalytics = (function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var state = { range: "30d", metric: "visitors", report: null, api: null, loading: 0, filters: {} };

  // Filters, in the order they appear. Labels for the fixed choices.
  var FILTERS = [
    ["source", "Source"], ["campaign", "Campaign"], ["utmSource", "Ad source (utm)"], ["country", "Country"],
    ["device", "Device"], ["browser", "Browser"], ["os", "System"], ["entry", "Landing page"], ["page", "Viewed page"],
    ["duration", "Visit length"], ["visitor", "Visitor"], ["outcome", "Outcome"],
  ];
  var FIXED = {
    duration: [["0-10s", "Under 10 seconds"], ["10-30s", "10 to 30 seconds"], ["30s-2m", "30 s to 2 min"], ["2-10m", "2 to 10 min"], ["10m+", "Over 10 min"]],
    visitor: [["new", "New visitors"], ["returning", "Returning visitors"]],
    outcome: [["form", "Started the form"], ["lead", "Sent the form"], ["booked", "Booked a call"], ["none", "Did not use the form"]],
  };
  function filterLabel(key, value) {
    if (FIXED[key]) {
      var hit = FIXED[key].filter(function (o) { return o[0] === value; })[0];
      return hit ? hit[1] : value;
    }
    if (key === "country") return country(value);
    if (key === "entry" || key === "page") return pageName(value);
    return value;
  }
  var tz = (Intl.DateTimeFormat().resolvedOptions().timeZone) || "UTC";
  var regionNames = window.Intl && Intl.DisplayNames ? new Intl.DisplayNames(["en"], { type: "region" }) : null;

  // ---------- formatting ----------
  function num(n) { return Math.round(n).toLocaleString("en-US"); }
  function pct(n, digits) { return (n * 100).toFixed(digits == null ? 0 : digits) + "%"; }
  function dur(ms) {
    var s = Math.round(ms / 1000);
    if (s < 60) return s + "s";
    var m = Math.floor(s / 60);
    if (m < 60) return m + "m " + (s % 60) + "s";
    return Math.floor(m / 60) + "h " + (m % 60) + "m";
  }
  function ago(d) {
    var s = (Date.now() - new Date(d)) / 1000;
    if (s < 60) return "just now";
    if (s < 3600) return Math.floor(s / 60) + " min ago";
    if (s < 86400) return Math.floor(s / 3600) + " h ago";
    return new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric" }) + ", " +
      new Date(d).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  }
  var PAGE_NAMES = { "/": "Home", "/ai-automation": "AI Automation", "/build-your-crm": "Build Your CRM", "/about": "About", "/blog": "Blog", "/thanks": "Thanks (form sent)" };
  function pageName(p) {
    if (PAGE_NAMES[p]) return PAGE_NAMES[p];
    var m = p.match(/^\/blog\/(.+)$/);
    if (m) return "Blog: " + m[1].replace(/-/g, " ");
    return p;
  }
  function country(code) {
    if (!code || code === "Unknown") return "Unknown";
    try { return (regionNames && regionNames.of(code)) || code; } catch (e) { return code; }
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // ---------- KPI tiles ----------
  function delta(cur, prev, lowerIsBetter) {
    if (!prev) return '<span class="delta">no data before</span>';
    var change = (cur - prev) / prev;
    if (Math.abs(change) < 0.005) return '<span class="delta">same as before</span>';
    var up = change > 0;
    var good = lowerIsBetter ? !up : up;
    return '<span class="delta ' + (good ? "good" : "bad") + '"><span aria-hidden="true">' + (up ? "&#9650;" : "&#9660;") + "</span> " +
      Math.abs(Math.round(change * 100)) + '%<span class="sr-only"> ' + (up ? "up" : "down") + "</span> vs previous period</span>";
  }

  function kpis(r) {
    var t = r.totals, p = r.previous;
    var tiles = [
      ["Visitors", num(t.visitors), delta(t.visitors, p.visitors), t.visitors ? num(t.returning) + " returning" : ""],
      ["Page views", num(t.pageviews), delta(t.pageviews, p.pageviews), t.sessions ? t.pagesPerVisit.toFixed(1) + " pages per visit" : ""],
      ["Average visit", dur(t.avgVisit), delta(t.avgVisit, p.avgVisit), num(t.sessions) + " visits"],
      ["Bounce rate", pct(t.bounceRate), delta(t.bounceRate, p.bounceRate, true), "Left after one page"],
      ["Leads", num(t.leads), delta(t.leads, p.leads), pct(t.conversion, 1) + " of visits"],
      ["Calls booked", num(t.booked), delta(t.booked, p.booked), "Through Calendly"],
    ];
    $("a-kpis").innerHTML = tiles.map(function (k) {
      return '<li class="kpi"><p class="kpi-label">' + k[0] + '</p><p class="kpi-value">' + k[1] + "</p>" + k[2] +
        (k[3] ? '<p class="kpi-note">' + k[3] + "</p>" : "") + "</li>";
    }).join("");
  }

  // ---------- Line chart (one series) ----------
  // Round tick steps (1, 2 or 5 times a power of ten), so the axis reads 0 / 10 / 20 / 30.
  function scale(v) {
    if (v <= 4) return { max: 4, step: 1 };
    var raw = v / 4;
    var p = Math.pow(10, Math.floor(Math.log10(raw)));
    var step = [1, 2, 5, 10].map(function (m) { return m * p; }).filter(function (st) { return st >= raw; })[0];
    return { max: Math.ceil(v / step) * step, step: step };
  }
  function xLabel(key, hourly) {
    if (hourly) return key;
    var d = new Date(key + "T12:00:00");
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }

  function chart(r) {
    var box = $("a-chart");
    var data = r.series;
    var metric = state.metric;
    var labels = { visitors: "Visitors", pageviews: "Page views", leads: "Leads" };
    var W = box.clientWidth || 800, H = 260, L = 44, R = 16, T = 16, B = 30;
    var sc = scale(Math.max.apply(null, data.map(function (d) { return d[metric]; }).concat([0])));
    var max = sc.max;
    var n = data.length;
    var x = function (i) { return L + (n <= 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (n - 1)); };
    var y = function (v) { return T + (H - T - B) * (1 - v / max); };

    var grid = "";
    for (var v = 0; v <= max; v += sc.step) {
      grid += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/>' +
        '<text class="tick" x="' + (L - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + num(v) + "</text>";
    }
    // As many date labels as fit, at least ~80px apart.
    var every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor((W - L - R) / 80))));
    var xt = "";
    data.forEach(function (d, i) {
      if (i % every === 0 || i === n - 1) {
        if (i !== n - 1 && n - 1 - i < every / 2) return;
        xt += '<text class="tick" x="' + x(i) + '" y="' + (H - 8) + '" text-anchor="middle">' + xLabel(d.key, r.hourly) + "</text>";
      }
    });
    var pts = data.map(function (d, i) { return x(i) + "," + y(d[metric]); });
    var line = "M" + pts.join("L");
    var area = line + "L" + x(n - 1) + "," + y(0) + "L" + x(0) + "," + y(0) + "Z";
    var last = data[n - 1] || { key: "" };
    var total = data.reduce(function (a, d) { return a + d[metric]; }, 0);

    box.innerHTML =
      '<svg viewBox="0 0 ' + W + " " + H + '" width="100%" height="' + H + '" role="img" aria-label="' +
      esc(labels[metric] + ": " + num(total) + " in total, " + n + (r.hourly ? " hours" : " days") + ". The table below has every value.") + '">' +
      grid + xt +
      '<path class="area" d="' + area + '"/>' +
      '<path class="line" d="' + line + '"/>' +
      '<circle class="end" cx="' + x(n - 1) + '" cy="' + y(last[metric] || 0) + '" r="4"/>' +
      '<line class="cross" id="a-cross" y1="' + T + '" y2="' + (H - B) + '" hidden/>' +
      '<circle class="hover-dot" id="a-hdot" r="5" hidden/>' +
      '<rect class="hit" x="' + L + '" y="0" width="' + (W - L - R) + '" height="' + H + '"/>' +
      "</svg>" +
      '<div class="tip" id="a-tip" hidden></div>';

    var svg = box.querySelector("svg");
    var tip = $("a-tip"), cross = $("a-cross"), dot = $("a-hdot");
    function show(evt) {
      var rect = svg.getBoundingClientRect();
      var px = ((evt.clientX - rect.left) / rect.width) * W;
      var i = n <= 1 ? 0 : Math.round(((px - L) / (W - L - R)) * (n - 1));
      i = Math.max(0, Math.min(n - 1, i));
      var d = data[i];
      cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); cross.hidden = false;
      dot.setAttribute("cx", x(i)); dot.setAttribute("cy", y(d[metric])); dot.hidden = false;
      tip.innerHTML = "<b>" + num(d[metric]) + "</b> " + labels[metric].toLowerCase() + "<br><span>" + xLabel(d.key, r.hourly) + "</span>";
      tip.hidden = false;
      var left = (x(i) / W) * rect.width;
      tip.style.left = Math.min(rect.width - tip.offsetWidth - 4, Math.max(4, left - tip.offsetWidth / 2)) + "px";
      tip.style.top = Math.max(0, (y(d[metric]) / H) * rect.height - tip.offsetHeight - 12) + "px";
    }
    function hide() { tip.hidden = true; cross.hidden = true; dot.hidden = true; }
    var hit = svg.querySelector(".hit");
    hit.addEventListener("mousemove", show);
    hit.addEventListener("mouseleave", hide);

    $("a-chart-table").innerHTML = table(
      [r.hourly ? "Hour" : "Day", "Visitors", "Page views", "Leads"],
      data.map(function (d) { return [xLabel(d.key, r.hourly), num(d.visitors), num(d.pageviews), num(d.leads)]; }),
    );
  }

  // ---------- Tables and bar lists ----------
  function table(head, rows) {
    return '<table class="atable"><thead><tr>' + head.map(function (h, i) {
      return '<th scope="col"' + (i ? ' class="num"' : "") + ">" + h + "</th>";
    }).join("") + "</tr></thead><tbody>" + rows.map(function (r) {
      return "<tr>" + r.map(function (c, i) { return "<td" + (i ? ' class="num"' : "") + ">" + c + "</td>"; }).join("") + "</tr>";
    }).join("") + "</tbody></table>";
  }

  // A list where each row has a light bar showing its share of the largest row.
  function bars(items, label, value, colName, emptyText, filterKey) {
    if (!items.length) return '<p class="none">' + (emptyText || "No data yet.") + "</p>";
    var max = Math.max.apply(null, items.map(value)) || 1;
    return '<table class="atable bars"><thead><tr><th scope="col">' + colName + '</th><th scope="col" class="num">Visits</th></tr></thead><tbody>' +
      items.map(function (it) {
        var w = Math.max(2, (value(it) / max) * 100);
        // A row's name is a button that filters the whole page to those visits.
        var text = filterKey && state.filters[filterKey] !== it.key
          ? '<button type="button" class="bar-label pick" data-fk="' + filterKey + '" data-fv="' + esc(it.key) + '" title="Show only these visits">' + label(it) + "</button>"
          : '<span class="bar-label">' + label(it) + "</span>";
        return '<tr><td><div class="bar-cell"><span class="rowbar" style="width:' + w + '%"></span>' + text + '</div></td><td class="num">' + num(value(it)) + "</td></tr>";
      }).join("") + "</tbody></table>";
  }

  // ---------- Filters ----------
  function renderFilters(r) {
    var form = $("a-filters");
    form.innerHTML = FILTERS.map(function (f) {
      var key = f[0], cur = state.filters[key] || "";
      var opts = FIXED[key] && key !== "duration"
        ? FIXED[key].map(function (o) { return { key: o[0], label: o[1] }; })
        : (r.options[key] || []).map(function (o) {
            return { key: o.key, label: filterLabel(key, o.key) + " (" + num(o.count) + ")" };
          });
      if (cur && !opts.some(function (o) { return o.key === cur; })) opts.unshift({ key: cur, label: filterLabel(key, cur) + " (0)" });
      if (!opts.length) return "";
      return '<label class="filter' + (cur ? " on" : "") + '"><span>' + f[1] + '</span><select name="' + key + '"><option value="">All</option>' +
        opts.map(function (o) {
          return '<option value="' + esc(o.key) + '"' + (o.key === cur ? " selected" : "") + ">" + esc(o.label) + "</option>";
        }).join("") + "</select></label>";
    }).join("");
    $("a-filter-box").hidden = false;

    var active = FILTERS.filter(function (f) { return state.filters[f[0]]; });
    $("a-filter-count").textContent = active.length ? active.length + " on" : "";
    var chips = $("a-chips");
    chips.hidden = !active.length;
    chips.innerHTML = active.length
      ? '<span class="chips-label">Showing only visits where</span>' + active.map(function (f) {
          var text = f[1] + ": " + filterLabel(f[0], state.filters[f[0]]);
          return '<button type="button" class="chip" data-clear="' + f[0] + '" aria-label="Remove filter ' + esc(text) + '">' +
            esc(f[1]) + ": <b>" + esc(filterLabel(f[0], state.filters[f[0]])) + '</b> <span aria-hidden="true">&times;</span></button>';
        }).join("") + '<button type="button" class="chip-clear" data-clear="*">Clear all</button>'
      : "";
  }

  function setFilter(key, value) {
    if (key === "*") state.filters = {};
    else if (value) state.filters[key] = value;
    else delete state.filters[key];
    var q = new URLSearchParams(state.filters).toString();
    history.replaceState(null, "", "#/analytics" + (q ? "?" + q : ""));
    load();
  }

  function render(r) {
    renderFilters(r);
    kpis(r);
    chart(r);

    // Funnel: horizontal bars, value at the tip, share of the first step.
    var first = r.funnel[0].count || 1;
    $("a-funnel").innerHTML = '<ol class="funnel">' + r.funnel.map(function (s) {
      var w = (s.count / first) * 100;
      return '<li><span class="f-step">' + s.step + '</span><span class="f-track"><span class="f-bar" style="width:' + Math.max(w, s.count ? 1.5 : 0) + '%"></span></span>' +
        '<span class="f-val">' + num(s.count) + ' <small>' + (r.funnel[0].count ? pct(s.count / first) : "") + "</small></span></li>";
    }).join("") + "</ol>";

    $("a-sources").innerHTML = bars(r.sources, function (s) { return esc(s.key); }, function (s) { return s.count; }, "Source", null, "source") +
      (r.campaigns.length ? bars(r.campaigns, function (s) { return esc(s.key); }, function (s) { return s.count; }, "Campaign", null, "campaign") : "");

    $("a-pages").innerHTML = r.pages.length
      ? table(["Page", "Views", "Visitors", "Avg. time", "Scrolled"], r.pages.map(function (p) {
          var name = state.filters.page === p.path ? '<span class="page">' + esc(pageName(p.path)) + "</span>"
            : '<button type="button" class="page pick" data-fk="page" data-fv="' + esc(p.path) + '" title="Show only visits that viewed this page">' + esc(pageName(p.path)) + "</button>";
          return [name + ' <span class="path">' + esc(p.path) + "</span>", num(p.views), num(p.visitors), dur(p.avgTime), Math.round(p.avgDepth) + "%"];
        }))
      : '<p class="none">No data yet.</p>';

    var pageBars = function (list, key) { return bars(list, function (s) { return esc(pageName(s.key)); }, function (s) { return s.count; }, "Page", null, key); };
    $("a-entries").innerHTML = pageBars(r.entries, "entry");
    $("a-exits").innerHTML = pageBars(r.exits, "page");

    $("a-flows").innerHTML = r.flows.length
      ? table(["From → to", "Times"], r.flows.map(function (f) {
          return [esc(pageName(f.from)) + ' <span class="arrow" aria-label="then">&rarr;</span> ' + esc(pageName(f.to)), num(f.count)];
        }))
      : '<p class="none">No one has moved between pages yet.</p>';

    $("a-clicks").innerHTML = r.clicks.length
      ? table(["Clicked", "Where", "Clicks"], r.clicks.map(function (c) {
          return ["<b>" + esc(c.label) + "</b>" + (c.href ? ' <span class="path">' + esc(c.href) + "</span>" : ""), esc(pageName(c.path)), num(c.count)];
        }))
      : '<p class="none">No clicks yet.</p>';

    $("a-countries").innerHTML = bars(r.countries, function (s) { return esc(country(s.key)); }, function (s) { return s.count; }, "Country", null, "country");
    $("a-devices").innerHTML = bars(r.devices, function (s) { return esc(s.key); }, function (s) { return s.count; }, "Device", null, "device") +
      bars(r.browsers, function (s) { return esc(s.key); }, function (s) { return s.count; }, "Browser", null, "browser") +
      bars(r.systems, function (s) { return esc(s.key); }, function (s) { return s.count; }, "System", null, "os");

    $("a-recent").innerHTML = r.recent.length
      ? '<ol class="visits">' + r.recent.map(function (v) {
          var tags = [];
          if (v.returning) tags.push('<span class="tag">Returning</span>');
          if (v.booked) tags.push('<span class="tag tag-strong">Booked a call</span>');
          else if (v.lead) tags.push('<span class="tag tag-strong">Sent the form</span>');
          else if (v.form) tags.push('<span class="tag">Started the form</span>');
          return '<li><div class="v-meta"><b>' + esc(ago(v.start)) + "</b> · " + esc(v.src) + " · " + esc(country(v.country)) + " · " + esc(v.device) +
            " · " + esc(dur(v.dur)) + " " + tags.join(" ") + '</div><div class="v-path">' +
            v.pages.map(function (p) { return '<span class="crumb">' + esc(pageName(p)) + "</span>"; }).join('<span class="arrow" aria-label="then">&rarr;</span>') +
            "</div></li>";
        }).join("") + "</ol>"
      : '<p class="none">No visits yet.</p>';

    $("a-live").textContent = r.live === 1 ? "1 visitor on the site right now" : r.live + " visitors on the site right now";
    var clarity = $("a-clarity");
    clarity.hidden = !r.clarityId;
    if (r.clarityId) clarity.href = "https://clarity.microsoft.com/projects/view/" + encodeURIComponent(r.clarityId) + "/dashboard";
    $("a-msg").textContent = r.truncated ? "Showing the first 300,000 events of this period." : "";
  }

  function load() {
    var ticket = ++state.loading;
    $("a-msg").textContent = "Loading…";
    $("a-msg").className = "msg";
    var q = new URLSearchParams(state.filters);
    q.set("range", state.range);
    q.set("tz", tz);
    return state.api("analytics", null, q.toString())
      .then(function (data) {
        if (ticket !== state.loading) return;
        state.report = data.report;
        $("a-msg").textContent = "";
        $("a-body").hidden = false;
        render(data.report);
      })
      .catch(function (err) {
        if (ticket !== state.loading) return;
        $("a-msg").textContent = err.message;
        $("a-msg").className = "msg error";
      });
  }

  function seg(groupId, attr, onPick) {
    $(groupId).addEventListener("click", function (e) {
      var b = e.target.closest("button[" + attr + "]");
      if (!b) return;
      Array.prototype.forEach.call(this.querySelectorAll("button"), function (x) { x.setAttribute("aria-checked", String(x === b)); });
      onPick(b.getAttribute(attr));
    });
  }

  var wired = false;
  function show(api) {
    state.api = api;
    // Filters come from the address: #/analytics?source=Facebook&device=Mobile
    var qs = location.hash.split("?")[1] || "";
    state.filters = {};
    new URLSearchParams(qs).forEach(function (v, k) {
      if (v && FILTERS.some(function (f) { return f[0] === k; })) state.filters[k] = v;
    });
    if (!wired) {
      wired = true;
      $("a-filters").addEventListener("change", function (e) {
        if (e.target.name) setFilter(e.target.name, e.target.value);
      });
      $("a-filters").addEventListener("submit", function (e) { e.preventDefault(); });
      $("a-chips").addEventListener("click", function (e) {
        var b = e.target.closest("[data-clear]");
        if (b) setFilter(b.getAttribute("data-clear"), "");
      });
      $("a-body").addEventListener("click", function (e) {
        var b = e.target.closest(".pick[data-fk]");
        if (!b) return;
        setFilter(b.getAttribute("data-fk"), b.getAttribute("data-fv"));
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
      seg("a-range", "data-range", function (v) { state.range = v; load(); });
      seg("a-metric", "data-metric", function (v) { state.metric = v; if (state.report) chart(state.report); });
      var t;
      window.addEventListener("resize", function () {
        clearTimeout(t);
        t = setTimeout(function () { if (state.report && !$("view-analytics").hidden) chart(state.report); }, 150);
      });
    }
    document.title = "Analytics | Admin";
    return load();
  }

  return { show: show };
})();
