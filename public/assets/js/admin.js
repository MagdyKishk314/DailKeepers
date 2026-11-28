// Dialkeepers admin panel: log in, list, write, edit and delete blog posts.
// Pages: #/posts, #/new, #/edit/<id>
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var state = { id: null, cover: null, dirty: false, slugTouched: false };

  // ---------- API ----------
  function api(action, data, query) {
    var opts = { headers: { Accept: "application/json" }, credentials: "same-origin" };
    if (data) {
      opts.method = "POST";
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(data);
    }
    var url = "/api/admin?action=" + action + (query ? "&" + query : "");
    return fetch(url, opts).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (json) {
        if (res.status === 401 && action !== "login") {
          showLogin();
          throw new Error(json.message || "Please log in again.");
        }
        if (!res.ok || json.ok === false) throw new Error(json.message || "Something went wrong. Try again.");
        return json;
      });
    }, function () {
      throw new Error("Could not reach the server. Check your connection.");
    });
  }

  function say(el, text, kind) {
    el.textContent = text || "";
    el.className = "msg" + (kind ? " " + kind : "");
  }

  function niceDate(d) {
    return d ? new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "";
  }

  // ---------- Login ----------
  function showLogin() {
    $("shell").hidden = true;
    $("login").hidden = false;
    $($("username").value ? "password" : "username").focus();
  }

  $("login-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var btn = e.target.querySelector("button");
    btn.disabled = true;
    say($("login-msg"), "");
    api("login", { username: $("username").value, password: $("password").value })
      .then(function () {
        $("password").value = "";
        $("login").hidden = true;
        route();
      })
      .catch(function (err) {
        say($("login-msg"), err.message, "error");
        $("password").select();
      })
      .then(function () { btn.disabled = false; });
  });

  $("logout").addEventListener("click", function () {
    if (!confirmLeave()) return;
    state.dirty = false;
    api("logout", {}).then(showLogin, showLogin);
  });

  // ---------- Routing ----------
  function route() {
    var hash = location.hash || "#/analytics";
    $("shell").hidden = false;
    $("view-analytics").hidden = true;
    $("view-posts").hidden = true;
    $("view-edit").hidden = true;
    var m = hash.match(/^#\/edit\/([a-f0-9]{24})$/);
    var isAnalytics = hash.indexOf("#/analytics") === 0; // filters ride along: #/analytics?country=US
    var section = isAnalytics ? "analytics" : "posts";
    Array.prototype.forEach.call(document.querySelectorAll("[data-nav]"), function (a) {
      if (a.getAttribute("data-nav") === section) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    if (isAnalytics) {
      $("view-analytics").hidden = false;
      window.dkAnalytics.show(api);
    } else if (hash === "#/new") openEditor(null);
    else if (m) openEditor(m[1]);
    else showPosts();
  }

  var lastHash = location.hash;
  window.addEventListener("hashchange", function () {
    if (!confirmLeave()) {
      history.replaceState(null, "", lastHash || "#/posts");
      return;
    }
    state.dirty = false;
    lastHash = location.hash;
    route();
  });

  function confirmLeave() {
    return !state.dirty || window.confirm("You have unsaved changes. Leave without saving?");
  }
  window.addEventListener("beforeunload", function (e) {
    if (state.dirty) {
      e.preventDefault();
      e.returnValue = "";
    }
  });

  // ---------- Post list ----------
  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === "text") node.textContent = attrs[k];
      else node.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { node.appendChild(c); });
    return node;
  }

  function showPosts() {
    $("view-posts").hidden = false;
    document.title = "Blog posts | Admin";
    say($("posts-msg"), "Loading…");
    api("posts")
      .then(function (data) {
        say($("posts-msg"), "");
        var body = $("posts-body");
        body.textContent = "";
        $("posts-empty").hidden = data.posts.length > 0;
        body.closest("table").hidden = data.posts.length === 0;
        data.posts.forEach(function (p) {
          var actions = el("td", { class: "row-actions" }, [
            el("a", { href: "#/edit/" + p.id, text: "Edit" }),
          ]);
          if (p.status === "published") {
            actions.appendChild(el("a", { href: "/blog/" + p.slug, target: "_blank", rel: "noopener", text: "View" }));
          }
          var del = el("button", { type: "button", class: "link danger", text: "Delete" });
          del.addEventListener("click", function () { removePost(p); });
          actions.appendChild(del);
          body.appendChild(el("tr", {}, [
            el("td", {}, [el("a", { href: "#/edit/" + p.id, class: "title", text: p.title })]),
            el("td", {}, [el("span", { class: "badge " + p.status, text: p.status === "published" ? "Published" : "Draft" })]),
            el("td", { text: niceDate(p.updatedAt) }),
            actions,
          ]));
        });
      })
      .catch(function (err) { say($("posts-msg"), err.message, "error"); });
  }

  function removePost(p) {
    if (!window.confirm('Delete "' + p.title + '"? This also deletes its images and cannot be undone.')) return false;
    return api("delete", { id: p.id }).then(
      function () {
        state.dirty = false;
        if (location.hash === "#/posts") showPosts();
        else location.hash = "#/posts";
        return true;
      },
      function (err) {
        window.alert(err.message);
        return false;
      },
    );
  }

  // ---------- Editor ----------
  var form = $("editor");
  var f = { title: $("f-title"), slug: $("f-slug"), summary: $("f-summary"), body: $("f-body"), coverAlt: $("f-cover-alt") };

  function slugify(s) {
    return s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80).replace(/-+$/, "");
  }

  function setStatus(status) {
    form.querySelector('input[name="status"][value="' + status + '"]').checked = true;
  }
  function getStatus() {
    return form.querySelector('input[name="status"]:checked').value;
  }

  function setCover(id) {
    state.cover = id;
    $("cover-img").hidden = !id;
    $("cover-empty").hidden = !!id;
    $("cover-remove").hidden = !id;
    if (id) $("cover-img").src = "/img/" + id;
    else $("cover-img").removeAttribute("src");
  }

  function fill(p) {
    state.id = p ? p.id : null;
    state.slugTouched = !!p;
    f.title.value = p ? p.title : "";
    f.slug.value = p ? p.slug : "";
    f.summary.value = p ? p.summary : "";
    f.body.value = p ? p.body : "";
    f.coverAlt.value = p ? p.coverAlt || "" : "";
    setStatus(p ? p.status : "draft");
    setCover(p ? p.cover : null);
    updateCount();
    $("h-edit").textContent = p ? "Edit post" : "New post";
    document.title = (p ? "Edit post" : "New post") + " | Admin";
    $("delete").hidden = !p;
    updateViewLink(p);
    showWrite();
    state.dirty = false;
  }

  function updateViewLink(p) {
    var live = p && p.status === "published";
    $("view-link").hidden = !live;
    if (live) $("view-link").href = "/blog/" + p.slug;
  }

  function openEditor(id) {
    $("view-edit").hidden = false;
    say($("edit-msg"), "");
    if (!id) {
      fill(null);
      f.title.focus();
      return;
    }
    fill(null);
    say($("edit-msg"), "Loading…");
    form.inert = true;
    api("post", null, "id=" + id)
      .then(function (data) {
        fill(data.post);
        say($("edit-msg"), "");
      })
      .catch(function (err) { say($("edit-msg"), err.message, "error"); })
      .then(function () { form.inert = false; });
  }

  function updateCount() {
    $("summary-count").textContent = f.summary.value.length;
  }

  form.addEventListener("input", function (e) {
    state.dirty = true;
    if (e.target === f.title && !state.slugTouched) f.slug.value = slugify(f.title.value);
    if (e.target === f.slug) state.slugTouched = true;
    if (e.target === f.summary) updateCount();
  });

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var btn = $("save");
    btn.disabled = true;
    say($("edit-msg"), "Saving…");
    api("save", {
      id: state.id,
      title: f.title.value,
      slug: f.slug.value,
      summary: f.summary.value,
      body: f.body.value,
      cover: state.cover,
      coverAlt: f.coverAlt.value,
      status: getStatus(),
    })
      .then(function (data) {
        var isNew = !state.id;
        state.id = data.post.id;
        state.slugTouched = true;
        f.slug.value = data.post.slug;
        state.dirty = false;
        $("delete").hidden = false;
        $("h-edit").textContent = "Edit post";
        updateViewLink(data.post);
        say($("edit-msg"), data.post.status === "published" ? "Saved and published." : "Saved as a draft.", "ok");
        if (isNew) {
          lastHash = "#/edit/" + data.post.id;
          history.replaceState(null, "", lastHash);
        }
      })
      .catch(function (err) { say($("edit-msg"), err.message, "error"); })
      .then(function () { btn.disabled = false; });
  });

  $("delete").addEventListener("click", function () {
    removePost({ id: state.id, title: f.title.value || "this post" });
  });

  // ---------- Write / Preview tabs ----------
  function showWrite() {
    $("tab-write").setAttribute("aria-selected", "true");
    $("tab-preview").setAttribute("aria-selected", "false");
    f.body.hidden = false;
    $("toolbar").hidden = false;
    $("preview").hidden = true;
  }
  $("tab-write").addEventListener("click", function () {
    showWrite();
    f.body.focus();
  });
  $("tab-preview").addEventListener("click", function () {
    $("tab-write").setAttribute("aria-selected", "false");
    $("tab-preview").setAttribute("aria-selected", "true");
    f.body.hidden = true;
    $("toolbar").hidden = true;
    var preview = $("preview");
    preview.hidden = false;
    preview.textContent = "Loading preview…";
    api("preview", { body: f.body.value })
      .then(function (data) {
        // The HTML comes from our own Markdown renderer, same as the public post page.
        preview.innerHTML = data.html || "<p>Nothing to preview yet.</p>";
      })
      .catch(function (err) { preview.textContent = err.message; });
  });

  // ---------- Markdown toolbar ----------
  function insert(before, after, placeholder) {
    var ta = f.body;
    var start = ta.selectionStart;
    var end = ta.selectionEnd;
    var selected = ta.value.slice(start, end) || placeholder || "";
    ta.focus();
    ta.setRangeText(before + selected + (after || ""), start, end, "end");
    // Select the placeholder text so it can be typed over.
    ta.setSelectionRange(start + before.length, start + before.length + selected.length);
    state.dirty = true;
  }

  function lineStart() {
    var ta = f.body;
    var s = ta.selectionStart;
    return s === 0 || ta.value[s - 1] === "\n" ? "" : "\n";
  }

  $("toolbar").addEventListener("click", function (e) {
    var btn = e.target.closest("button[data-md]");
    if (!btn) return;
    var kind = btn.getAttribute("data-md");
    if (kind === "heading") insert(lineStart() + "## ", "", "Heading");
    else if (kind === "bold") insert("**", "**", "bold text");
    else if (kind === "link") insert("[", "](https://)", "link text");
    else if (kind === "list") insert(lineStart() + "- ", "", "List item");
    else if (kind === "image") $("body-file").click();
  });

  // ---------- Images ----------
  // Shrinks big photos in the browser (max 1600px wide, WebP or JPEG) before uploading.
  function prepareImage(file) {
    return new Promise(function (resolve, reject) {
      if (!/^image\/(jpeg|png|webp|gif|avif)$/.test(file.type)) {
        return reject(new Error("Use a JPG, PNG, WebP, GIF or AVIF image."));
      }
      // GIFs keep their animation, so they are uploaded as they are.
      if (file.type === "image/gif") return resolve(file);
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var scale = Math.min(1, 1600 / img.naturalWidth);
        if (scale === 1 && file.size < 400 * 1024) return resolve(file);
        var canvas = document.createElement("canvas");
        canvas.width = Math.round(img.naturalWidth * scale);
        canvas.height = Math.round(img.naturalHeight * scale);
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(function (blob) {
          if (blob && blob.type === "image/webp") return resolve(blob);
          canvas.toBlob(function (jpg) {
            if (jpg) resolve(jpg);
            else reject(new Error("Could not read this image."));
          }, "image/jpeg", 0.85);
        }, "image/webp", 0.85);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("Could not read this image."));
      };
      img.src = url;
    });
  }

  function upload(file) {
    return prepareImage(file).then(function (blob) {
      if (blob.size > 3 * 1024 * 1024) throw new Error("The image is too large (3 MB max).");
      return new Promise(function (resolve, reject) {
        var reader = new FileReader();
        reader.onload = function () { resolve(String(reader.result).split(",")[1]); };
        reader.onerror = function () { reject(new Error("Could not read this image.")); };
        reader.readAsDataURL(blob);
      }).then(function (data) {
        return api("upload", { type: blob.type, data: data });
      });
    });
  }

  $("cover-file").addEventListener("change", function (e) {
    var file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    say($("edit-msg"), "Uploading the cover image…");
    upload(file)
      .then(function (data) {
        setCover(data.id);
        state.dirty = true;
        say($("edit-msg"), "Cover image uploaded. Save to keep it.", "ok");
      })
      .catch(function (err) { say($("edit-msg"), err.message, "error"); });
  });

  $("cover-remove").addEventListener("click", function () {
    setCover(null);
    state.dirty = true;
  });

  $("body-file").addEventListener("change", function (e) {
    var file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    say($("edit-msg"), "Uploading the image…");
    upload(file)
      .then(function (data) {
        insert(lineStart() + "![", "](" + data.url + ")\n", "Describe the image");
        say($("edit-msg"), "Image added. Replace “Describe the image” with a short description.", "ok");
      })
      .catch(function (err) { say($("edit-msg"), err.message, "error"); });
  });

  // ---------- Start ----------
  api("me").then(
    function (data) {
      if (data.admin) route();
      else {
        showLogin();
        if (!data.configured) say($("login-msg"), "The admin login is not set up yet. Set ADMIN_USERNAME and ADMIN_PASSWORD (at least 12 characters).", "error");
      }
    },
    function (err) {
      showLogin();
      say($("login-msg"), err.message, "error");
    },
  );
})();
