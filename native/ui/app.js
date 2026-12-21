"use strict";
/* ============================================================================
   KomaDesk Native UI — zero-dependency vanilla JS client
   Talks to the embedded Rust/axum API on the same origin.
   ========================================================================== */

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "html") el.innerHTML = v;
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else if (k === "checked") el.checked = !!v;
    else if (k === "disabled") el.disabled = !!v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false || c === true) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}

const ICONS = {
  compass: '<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>',
  library: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 1v4m0 14v4M4.2 4.2l2.8 2.8m10 10 2.8 2.8M1 12h4m14 0h4M4.2 19.8l2.8-2.8m10-10 2.8-2.8"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3" fill="currentColor" stroke="none"/>',
  bookmark: '<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
  bookmarkCheck: '<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/><path d="m9 10 2 2 4-4" stroke="#0b0d10"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  chevL: '<path d="m15 18-6-6 6-6"/>',
  chevR: '<path d="m9 18 6-6-6-6"/>',
  back: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" fill="currentColor" stroke="none"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  checkAll: '<path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/>',
  sort: '<path d="m3 16 4 4 4-4"/><path d="M7 20V4"/><path d="m21 8-4-4-4 4"/><path d="M17 4v16"/>',
  eyeOff: '<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.5 13.5 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><path d="m2 2 20 20"/>',
  shuffle: '<path d="M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.8-1.1 2-1.7 3.3-1.7H22"/><path d="m18 2 4 4-4 4"/><path d="M2 6h1.9c1.5 0 2.9.9 3.6 2.2"/><path d="M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8"/><path d="m18 14 4 4-4 4"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="2" y1="14" x2="6" y2="14"/><line x1="10" y1="8" x2="14" y2="8"/><line x1="18" y1="16" x2="22" y2="16"/>',
  pin: '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1z"/>',
  maximize: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>',
  minimize: '<path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M21 8h-3a2 2 0 0 1-2-2V3"/><path d="M3 16h3a2 2 0 0 1 2 2v3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/>',
  keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h0M10 10h0M14 10h0M18 10h0M6 14h0M18 14h0M9 14h6"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  activity: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m11 11 9-9"/><path d="m15 5 3 3"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  book: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
  columns: '<rect x="3" y="3" width="7.5" height="18" rx="1"/><rect x="13.5" y="3" width="7.5" height="18" rx="1"/>',
  page: '<rect x="6" y="3" width="12" height="18" rx="2"/>',
  strip: '<rect x="5" y="2" width="14" height="5" rx="1"/><rect x="5" y="9.5" width="14" height="5" rx="1"/><rect x="5" y="17" width="14" height="5" rx="1"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  sparkles: '<path d="M9.94 15.5a2 2 0 0 0-1.44-1.44L2 12l6.5-2.06A2 2 0 0 0 9.94 8.5L12 2l2.06 6.5a2 2 0 0 0 1.44 1.44L22 12l-6.5 2.06a2 2 0 0 0-1.44 1.44L12 22z"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
};

function icon(name, size = 16) {
  const span = document.createElement("span");
  span.className = "ic";
  span.style.cssText = `display:inline-flex;width:${size}px;height:${size}px;flex-shrink:0`;
  span.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ""}</svg>`;
  return span;
}

const SOURCE_META = {
  mangahub: { name: "MangaHub", alias: "mangahub.io", badge: "MH", color: "#ff5722" },
  mangageko: { name: "MangaGeko", alias: "mgeko.cc", badge: "MG", color: "#22c55e" },
  mangakatana: { name: "MangaKatana", alias: "mangakatana.com", badge: "MK", color: "#38bdf8" },
};
const SOURCE_IDS = Object.keys(SOURCE_META);
const STATUS_LABELS = { reading: "Reading", plan_to_read: "Plan to Read", completed: "Completed", on_hold: "On Hold", dropped: "Dropped" };

function prox(url, sourceId) {
  if (!url) return "/images/cover-kurogane.png";
  if (url.startsWith("/images/") || url.startsWith("/api/proxy/")) return url;
  return `/api/proxy/image?source=${encodeURIComponent(sourceId)}&url=${encodeURIComponent(url)}`;
}

function fmtRel(ms) {
  if (!ms) return "";
  const diff = Date.now() - Number(ms);
  const mins = Math.max(1, Math.floor(diff / 60000));
  if (mins < 60) return mins + "m ago";
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return hrs + "h ago";
  return Math.floor(hrs / 24) + "d ago";
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    method: opts.method || "GET",
    headers: opts.body ? { "Content-Type": "application/json" } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (!res.ok) {
    let msg = "HTTP " + res.status;
    try { msg = (await res.json()).error || msg; } catch (_) { /* ignore */ }
    throw new Error(msg);
  }
  return res.json();
}

function toast(message, opts = {}) {
  const root = $("#toasts");
  const el = h("div", { class: "toast " + (opts.variant || "info") },
    h("span", { class: "ti" }, icon(opts.variant === "success" ? "check" : opts.variant === "error" ? "alert" : "info", 15)),
    h("div", {}, h("div", {}, message), opts.detail ? h("div", { class: "td" }, opts.detail) : null),
  );
  root.append(el);
  setTimeout(() => el.remove(), 3600);
}

function srcBadge(sourceId, compact = true) {
  const meta = SOURCE_META[sourceId] || SOURCE_META.mangakatana;
  return h("span", { class: `badge-src badge-${sourceId}`, title: `${meta.name} (${meta.alias})` },
    h("span", { class: "dot" }), compact ? meta.badge : meta.name);
}

function coverImg(item, cls = "") {
  const img = h("img", {
    src: prox(item.coverUrl || item.cover_url, item.sourceId || item.source_id),
    alt: item.title || "",
    loading: "lazy",
    class: cls,
  });
  img.onerror = () => {
    if (!img.dataset.fb) {
      img.dataset.fb = "1";
      img.src = item.fallbackCover || item.fallback_cover || "/images/cover-kurogane.png";
    }
  };
  return img;
}

function skeletons(count, height) {
  return Array.from({ length: count }, () => h("div", { class: "skeleton", style: `height:${height || 240}px` }));
}

/* ============================ Shell ============================ */

const NAV = [
  { path: "/", label: "Discover", ic: "compass" },
  { path: "/library", label: "Library", ic: "library" },
  { path: "/browse", label: "Browse Sources", ic: "globe" },
  { path: "/updates", label: "Updates", ic: "bell" },
  { path: "/history", label: "History", ic: "clock" },
  { path: "/settings", label: "Sources & Settings", ic: "settings" },
];

const shell = { sources: [], totalUnread: 0, collapsed: localStorage.getItem("kd-sb") === "1" };

async function refreshShellMeta() {
  try {
    const [srcs, lib] = await Promise.all([api("/api/sources"), api("/api/library")]);
    shell.sources = srcs.sources || [];
    shell.totalUnread = lib.totalUnread || 0;
  } catch (_) { /* ignore */ }
  renderSidebar();
  renderTopbar();
}

function renderSidebar() {
  const sb = $("#sidebar");
  const collapsed = shell.collapsed;
  document.getElementById("app").classList.toggle("sb-collapsed", collapsed);
  sb.classList.toggle("collapsed", collapsed);
  sb.innerHTML = "";

  const route = currentRoute().path;
  const logoSvg = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none"><rect x="3" y="3" width="7.5" height="9" rx="1.2" fill="#0B0D10"/><rect x="13" y="3" width="8" height="5.5" rx="1.2" fill="#0B0D10"/><rect x="3" y="14.5" width="7.5" height="6.5" rx="1.2" fill="#0B0D10"/><path d="M13 11h8v10h-8z" fill="#0B0D10"/><path d="M10.5 21 21.5 2.5" stroke="#fff" stroke-width="2.1" stroke-linecap="round"/></svg>';

  sb.append(
    h("div", { class: "brand" },
      h("a", { href: "#/", class: "brand-mark", html: logoSvg }),
      collapsed ? null : h("div", {},
        h("div", { class: "brand-name", html: "Koma<b>Desk</b>" }),
        h("div", { class: "brand-sub" }, "Native Reader")),
    ),
  );

  const nav = h("nav", { class: "nav" });
  if (!collapsed) nav.append(h("div", { class: "nav-label" }, "Workspace"));
  for (const item of NAV) {
    const active = item.path === "/" ? route === "/" : route.startsWith(item.path);
    const a = h("a", {
      class: "nav-item" + (active ? " active" : ""),
      href: "#" + item.path,
      title: collapsed ? item.label : null,
    }, icon(item.ic, 17), collapsed ? null : item.label);
    if (!collapsed && item.path === "/library" && shell.totalUnread > 0) {
      a.append(h("span", { class: "cnt" }, String(shell.totalUnread)));
    }
    nav.append(a);
  }

  if (!collapsed) {
    nav.append(h("div", { class: "nav-label" }, "Active Sources"));
    for (const sid of SOURCE_IDS) {
      const meta = SOURCE_META[sid];
      const live = shell.sources.find((s) => s.id === sid);
      const status = live ? live.status : "";
      nav.append(h("a", { class: "nav-src", href: "#/browse?source=" + sid },
        h("span", { class: "left" },
          h("span", { class: "dot", style: `background:${meta.color}` }),
          meta.name),
        h("span", { class: "tag" + (status === "online" ? " live" : "") },
          status === "online" ? "LIVE" : status === "cached" ? "CACHE" : status === "degraded" ? "LIMIT" : "IDLE")));
    }
  }
  sb.append(nav);

  const foot = h("div", { class: "sb-foot" });
  const toggle = h("button", { class: "btn ghost sm", style: "width:100%", onclick: () => {
    shell.collapsed = !shell.collapsed;
    localStorage.setItem("kd-sb", shell.collapsed ? "1" : "0");
    renderSidebar();
  } }, icon(collapsed ? "chevR" : "chevL", 14), collapsed ? "" : "Collapse  Ctrl+B");
  foot.append(toggle);
  sb.append(foot);
}

function renderTopbar() {
  const tb = $("#topbar");
  tb.innerHTML = "";
  tb.append(
    h("button", { class: "search-pill", onclick: openPalette },
      icon("search", 15), h("span", { class: "muted", style: "flex:1;text-align:left;overflow:hidden;text-overflow:ellipsis" }, "Search MangaHub, MangaGeko, MangaKatana..."),
      h("kbd", {}, "Ctrl K")),
    h("div", { class: "topbar-right" },
      h("button", { class: "btn ghost sm", onclick: () => openPalette(true), title: "Open manga directly by URL" }, icon("link", 13), "Open URL"),
      h("a", { class: "src-dots", href: "#/settings", title: "Source connectivity" },
        SOURCE_IDS.map((sid) => {
          const s = shell.sources.find((x) => x.id === sid);
          return h("span", {},
            h("span", { class: "dot", style: `background:${s && s.status === "offline" ? "#f43f5e" : SOURCE_META[sid].color}` }),
            SOURCE_META[sid].badge);
        }))),
  );
}

/* ============================ Command palette ============================ */

let paletteState = null;

function openPalette(urlMode = false) {
  if (paletteState) return;
  paletteState = { query: "", source: "all", results: [], loading: false, active: 0, urlMode };
  const root = $("#palette-root");
  const overlay = h("div", { class: "overlay" });
  const card = h("div", { class: "palette" });
  overlay.append(card);
  overlay.addEventListener("mousedown", (e) => { if (e.target === overlay) closePalette(); });
  root.append(overlay);

  const input = h("input", { placeholder: urlMode ? "Paste a mangakatana.com, mgeko.cc, or mangahub.io URL..." : "Search across MangaHub, MangaGeko & MangaKatana — or paste a URL..." });
  const body = h("div", { class: "pbody" });

  function parseDirectUrl(raw) {
    try {
      const u = new URL(raw.trim().startsWith("http") ? raw.trim() : "https://" + raw.trim());
      const host = u.hostname.toLowerCase();
      const parts = u.pathname.split("/").filter(Boolean);
      const idx = parts.indexOf("manga");
      if (idx === -1 || !parts[idx + 1]) return null;
      if (host.includes("mangakatana")) return { sourceId: "mangakatana", slug: parts[idx + 1] };
      if (host.includes("mgeko") || host.includes("mangageko")) return { sourceId: "mangageko", slug: parts[idx + 1] };
      if (host.includes("mangahub")) return { sourceId: "mangahub", slug: parts[idx + 1] };
    } catch (_) { /* ignore */ }
    return null;
  }

  let debounce = null;
  async function runSearch() {
    const q = paletteState.query.trim();
    if (q.length < 2 || parseDirectUrl(q)) { paletteState.results = []; renderBody(); return; }
    paletteState.loading = true; renderBody();
    try {
      const data = await api(`/api/browse?source=${paletteState.source}&q=${encodeURIComponent(q)}`);
      paletteState.results = (data.items || []).slice(0, 14);
    } catch (_) { paletteState.results = []; }
    paletteState.loading = false;
    paletteState.active = 0;
    renderBody();
  }

  function go(href) { closePalette(); location.hash = href; }

  function renderBody() {
    body.innerHTML = "";
    const q = paletteState.query.trim();
    const direct = q ? parseDirectUrl(q) : null;
    if (direct) {
      body.append(h("button", {
        class: "pal-item", style: "border:1px solid rgba(255,87,34,.4);background:rgba(255,87,34,.08)",
        onclick: () => go(`/manga/${direct.sourceId}/${encodeURIComponent(direct.slug)}`),
      },
        icon("link", 18),
        h("div", { style: "flex:1;min-width:0" },
          h("div", { class: "t" }, "Open Direct Manga URL ", srcBadge(direct.sourceId)),
          h("div", { class: "s mono" }, "slug: " + direct.slug))));
      return;
    }
    if (q.length >= 2) {
      if (paletteState.loading) {
        body.append(h("div", { class: "empty", style: "border:none;padding:36px" }, h("span", { class: "spin", style: "color:var(--accent)" }, icon("refresh", 20)), h("p", {}, "Querying sources live...")));
        return;
      }
      if (!paletteState.results.length) {
        body.append(h("div", { class: "empty", style: "border:none;padding:36px" }, h("h3", {}, `No matches for "${q}"`), h("p", {}, "Try another title or paste a direct series URL.")));
        return;
      }
      paletteState.results.forEach((item, i) => {
        body.append(h("button", {
          class: "pal-item" + (i === paletteState.active ? " active" : ""),
          onclick: () => go(`/manga/${item.sourceId}/${encodeURIComponent(item.externalSlug)}`),
        },
          coverImg(item),
          h("div", { style: "flex:1;min-width:0" },
            h("div", { class: "t" }, item.title),
            h("div", { class: "s" }, srcBadge(item.sourceId), h("span", { class: "mono" }, item.latestChapterText || ""), item.format || "")))));
      });
      return;
    }
    const routes = [
      ["/", "compass", "Discover", "Unified spotlight & trending across all sources"],
      ["/library", "library", "My Library", "Saved manga, reading status & unread tracker"],
      ["/browse", "globe", "Browse Sources", "Explore all three live providers"],
      ["/browse?source=mangahub", "globe", "Browse MangaHub", "mangahub.io catalog & archive"],
      ["/browse?source=mangageko", "globe", "Browse MangaGeko", "Live mgeko.cc feed"],
      ["/browse?source=mangakatana", "globe", "Browse MangaKatana", "Live mangakatana.com feed"],
      ["/updates", "bell", "Chapter Updates", "Latest synced chapters from your library"],
      ["/history", "clock", "Reading History", "Resume recently read chapters"],
      ["/settings", "settings", "Sources & Settings", "Latency checks, tokens, reader defaults"],
    ];
    routes.forEach(([href, ic, label, desc], i) => {
      body.append(h("button", { class: "pal-item" + (i === paletteState.active ? " active" : ""), onclick: () => go(href) },
        icon(ic, 16), h("div", { style: "flex:1" }, h("div", { class: "t" }, label), h("div", { class: "s" }, desc))));
    });
  }

  const pills = h("div", { class: "row wrap", style: "padding:8px 12px;border-bottom:1px solid #1d2129;background:#0d1014;gap:5px" });
  const mkPill = (id, label) => h("button", {
    class: "chip" + (paletteState.source === id ? " active" : ""),
    onclick: () => { paletteState.source = id; renderPills(); runSearch(); },
  }, label);
  function renderPills() {
    pills.innerHTML = "";
    pills.append(mkPill("all", "All Sources"), ...SOURCE_IDS.map((sid) => mkPill(sid, SOURCE_META[sid].name)));
  }
  renderPills();

  input.addEventListener("input", () => {
    paletteState.query = input.value;
    clearTimeout(debounce);
    debounce = setTimeout(runSearch, 280);
    renderBody();
  });
  input.addEventListener("keydown", (e) => {
    const list = paletteState.query.trim().length >= 2 && !parseDirectUrl(paletteState.query) ? paletteState.results : $$(".pal-item", body);
    if (e.key === "Escape") { e.preventDefault(); closePalette(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); paletteState.active = (paletteState.active + 1) % Math.max(1, list.length); renderBody(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); paletteState.active = (paletteState.active - 1 + Math.max(1, list.length)) % Math.max(1, list.length); renderBody(); }
    else if (e.key === "Enter") {
      e.preventDefault();
      const direct = parseDirectUrl(paletteState.query);
      if (direct) return go(`/manga/${direct.sourceId}/${encodeURIComponent(direct.slug)}`);
      if (paletteState.query.trim().length >= 2) {
        const item = paletteState.results[paletteState.active];
        if (item) return go(`/manga/${item.sourceId}/${encodeURIComponent(item.externalSlug)}`);
        return go(`/browse?source=${paletteState.source}&q=${encodeURIComponent(paletteState.query.trim())}`);
      }
      const routesEls = $$(".pal-item", body);
      if (routesEls[paletteState.active]) routesEls[paletteState.active].click();
    }
  });

  card.append(
    h("div", { class: "prow" }, icon(urlMode ? "link" : "search", 17), input, h("kbd", {}, "ESC")),
    pills, body,
    h("div", { class: "pal-foot" },
      h("span", {}, h("kbd", {}, "↑↓"), " navigate  ", h("kbd", {}, "↵"), " open"),
      h("span", { class: "mono", style: "font-size:10px" }, "MH • MG • MK live aggregator")),
  );
  setTimeout(() => input.focus(), 20);
}

function closePalette() {
  if (!paletteState) return;
  paletteState = null;
  $("#palette-root").innerHTML = "";
}

/* ============================ Router ============================ */

function currentRoute() {
  const raw = location.hash.replace(/^#/, "") || "/";
  const [pathPart, queryPart] = raw.split("?");
  const params = new URLSearchParams(queryPart || "");
  const segs = pathPart.split("/").filter(Boolean).map(decodeURIComponent);
  return { path: pathPart, segs, params };
}

let readerCleanup = null;

function navigate() {
  if (readerCleanup) { readerCleanup(); readerCleanup = null; }
  const { segs, params } = currentRoute();
  const view = $("#view");
  document.getElementById("app").classList.remove("reading");
  view.className = "";
  window.scrollTo(0, 0);
  renderSidebar();

  if (segs[0] === "read" && segs.length >= 4) {
    view.className = "full";
    document.getElementById("app").classList.add("reading");
    ReaderView(view, segs[1], segs[2], segs[3]);
  } else if (segs[0] === "manga" && segs.length >= 3) {
    DetailView(view, segs[1], segs[2]);
  } else if (segs[0] === "library") {
    LibraryView(view);
  } else if (segs[0] === "browse") {
    BrowseView(view, params);
  } else if (segs[0] === "updates") {
    UpdatesView(view);
  } else if (segs[0] === "history") {
    HistoryView(view);
  } else if (segs[0] === "settings") {
    SettingsView(view);
  } else {
    DiscoverView(view);
  }
}

/* ============================ Shared components ============================ */

function mangaCard(item, showSource = true) {
  const inLib = !!item.inLibrary;
  const card = h("a", { class: "mcard", href: `#/manga/${item.sourceId}/${encodeURIComponent(item.externalSlug)}` });
  const poster = h("div", { class: "poster" }, coverImg(item), h("div", { class: "top-grad" }));
  if (showSource) poster.append(h("span", { style: "position:absolute;top:8px;left:8px" }, srcBadge(item.sourceId)));
  if (inLib && item.unreadCount > 0) {
    poster.append(h("span", { class: "unread", title: item.unreadCount + " unread chapters" }, String(item.unreadCount)));
  } else {
    poster.append(h("button", {
      class: "quick-add" + (inLib ? " in-lib" : ""),
      title: inLib ? "In Library (click to remove)" : "Add to Library",
      onclick: async (e) => {
        e.preventDefault(); e.stopPropagation();
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
          if (inLib) {
            await api(`/api/library?source=${encodeURIComponent(item.sourceId)}&slug=${encodeURIComponent(item.externalSlug)}`, { method: "DELETE" });
            item.inLibrary = false;
            toast("Removed from library", { detail: item.title });
          } else {
            await api("/api/library", { method: "POST", body: {
              sourceId: item.sourceId, externalSlug: item.externalSlug, readingStatus: "reading",
              category: (item.format === "Manhwa" || item.format === "Manhua") ? "Manhwa / Manhua" : "Default",
              title: item.title, coverUrl: item.coverUrl, sourceUrl: item.sourceUrl, author: item.author,
              status: item.status, format: item.format, genres: item.genres,
              latestChapterText: item.latestChapterText, latestChapterNum: item.latestChapterNum,
            } });
            item.inLibrary = true;
            toast("Added to library", { detail: item.title, variant: "success" });
          }
          btn.classList.toggle("in-lib", item.inLibrary);
          btn.title = item.inLibrary ? "In Library (click to remove)" : "Add to Library";
          btn.innerHTML = "";
          btn.append(icon(item.inLibrary ? "check" : "bookmark", 14));
        } catch (err) { toast(String(err.message || err), { variant: "error" }); }
        btn.disabled = false;
        refreshShellMeta();
      },
    }, icon(inLib ? "check" : "bookmark", 14)));
  }
  card.append(poster,
    h("div", {}, h("div", { class: "mtitle" }, item.title)),
    h("div", { class: "mmeta" },
      h("span", { class: "mono" }, item.latestChapterText || "Ongoing"),
      h("span", { class: "fmt" }, item.format || "Manga")));
  return card;
}

function sourceTabs(current, onSelect) {
  const tabs = h("div", { class: "tabs" });
  tabs.append(h("button", { class: current === "all" ? "active accent" : "", onclick: () => onSelect("all") }, "All Sources"));
  for (const sid of SOURCE_IDS) {
    tabs.append(h("button", {
      class: current === sid ? "active" : "", onclick: () => onSelect(sid),
    }, h("span", { class: "dot", style: `width:7px;height:7px;border-radius:50%;background:${SOURCE_META[sid].color}` }), SOURCE_META[sid].name));
  }
  return tabs;
}

/* ============================ Discover ============================ */

async function DiscoverView(view) {
  view.innerHTML = "";
  const SPOTLIGHTS = [
    { sourceId: "mangahub", slug: "kurogane-rain-protocol", title: "Kurogane: Rain Protocol",
      sub: "Offline-ready flagship Seinen • Built-in ink reader",
      desc: "In the drowned wards of Neo-Edo 2094, rogue shrine courier Kenji Kurogane carries the last vermilion-forged blade capable of severing neural contracts across perpetual monsoon skies.",
      cover: "/images/cover-kurogane.png", genres: ["Seinen", "Action", "Cyberpunk"], ch: "chapter-14", chLabel: "Ch. 14", rating: "4.9", fmt: "Manga" },
    { sourceId: "mangageko", slug: "magic-emperor-mg1", title: "Magic Emperor",
      sub: "Live on MangaGeko (mgeko.cc) • 940+ chapters streamed direct",
      desc: "Betrayed by seven emperors, demonic mastermind Zhuo Yifan awakens inside the body of a humble steward — wielding the ancient Book of Nine Secrets to claw back his throne.",
      cover: "https://imgsrv5.com/avatar/288x412/media/manga_covers/magic-emperor-mg1.webp", genres: ["Action", "Martial Arts", "Fantasy"], ch: "magic-emperor-mg1-chapter-945-eng-li", chLabel: "Ch. 945", rating: "4.8", fmt: "Manhua" },
    { sourceId: "mangakatana", slug: "the-witch-and-the-mercenary.27439", title: "The Witch and the Mercenary",
      sub: "Live on MangaKatana (mangakatana.com) • Auto-proxied pages",
      desc: "When the era of witch hunts draws to a close, veteran mercenary Zig accepts one final contract: escort the feared witch Shasha across the perilous sea to a continent where magic still breathes.",
      cover: "https://mangakatana.com/imgs/cover/09c/26/7f26f.jpg", genres: ["Fantasy", "Seinen", "Adventure"], ch: "c1", chLabel: "Ch. 1", rating: "4.85", fmt: "Manga" },
  ];

  let slideIdx = 0;
  const hero = h("section", { class: "hero fade-up" });
  function renderHero() {
    const s = SPOTLIGHTS[slideIdx];
    hero.innerHTML = "";
    hero.append(
      h("div", { class: "hero-bg" }, coverImg({ coverUrl: s.cover, sourceId: s.sourceId })),
      h("div", { class: "hero-inner" },
        h("div", { class: "hero-info" },
          h("div", { class: "row wrap" },
            h("span", { class: "pill accent" }, icon("sparkles", 11), " Featured Spotlight"),
            srcBadge(s.sourceId, false),
            h("span", { class: "mono small muted" }, "★ " + s.rating + " • " + s.fmt)),
          h("div", {}, h("h1", {}, s.title), h("div", { class: "sub", style: "margin-top:4px" }, s.sub)),
          h("p", { class: "desc" }, s.desc),
          h("div", { class: "genre-row" }, s.genres.map((g) => h("a", { class: "chip", href: "#/browse?genre=" + encodeURIComponent(g) }, g))),
          h("div", { class: "row wrap", style: "margin-top:6px" },
            h("a", { class: "btn primary", href: `#/read/${s.sourceId}/${encodeURIComponent(s.slug)}/${encodeURIComponent(s.ch)}` }, icon("play", 14), "Read " + s.chLabel),
            h("a", { class: "btn ghost", href: `#/manga/${s.sourceId}/${encodeURIComponent(s.slug)}` }, icon("info", 14), "Series Details"),
            h("div", { class: "hero-dots", style: "margin-left:auto" },
              SPOTLIGHTS.map((sp, i) => h("button", { class: i === slideIdx ? "active" : "", title: sp.title, onclick: () => { slideIdx = i; renderHero(); } }))))),
        h("a", { class: "hero-poster", href: `#/manga/${s.sourceId}/${encodeURIComponent(s.slug)}` }, coverImg({ coverUrl: s.cover, sourceId: s.sourceId }))));
  }
  renderHero();
  setInterval(() => { if (document.body.contains(hero) && currentRoute().segs.length === 0) { slideIdx = (slideIdx + 1) % SPOTLIGHTS.length; renderHero(); } }, 11000);
  view.append(hero);

  // Continue reading
  const contSection = h("section", {});
  view.append(contSection);
  try {
    const prog = await api("/api/progress?limit=8");
    if (prog.items && prog.items.length) {
      contSection.append(
        h("div", { class: "section-head" },
          h("h2", {}, icon("book", 17), "Continue Reading", h("span", { class: "pill" }, String(prog.items.length))),
          h("a", { class: "btn ghost sm", href: "#/history" }, "Full history", icon("chevR", 13))),
        h("div", { class: "continue-grid" }, prog.items.slice(0, 4).map((item) => {
          const pct = item.completed ? 100 : Math.min(98, Math.max(8, Math.round(((item.pageIndex + 1) / Math.max(1, item.totalPages)) * 100)));
          return h("a", { class: "continue-card", href: `#/read/${item.sourceId}/${encodeURIComponent(item.externalSlug)}/${encodeURIComponent(item.chapterExternalId)}` },
            coverImg({ coverUrl: item.coverUrl, fallbackCover: item.fallbackCover, sourceId: item.sourceId }),
            h("div", { style: "flex:1;min-width:0;display:flex;flex-direction:column;gap:7px" },
              h("div", { class: "row" }, srcBadge(item.sourceId), h("span", { class: "mono muted", style: "font-size:10px;margin-left:auto" }, fmtRel(item.updatedAt))),
              h("div", { class: "mtitle", style: "font-size:13.5px" }, item.title),
              h("div", {},
                h("div", { class: "row", style: "justify-content:space-between;font-size:11px" },
                  h("span", { class: "mono", style: "color:var(--accent-hover);font-weight:600" }, item.chapterLabel),
                  h("span", { class: "mono muted" }, item.completed ? "Done" : `p. ${item.pageIndex + 1}/${item.totalPages}`)),
                h("div", { class: "progress-bar", style: "margin-top:5px" }, h("i", { style: `width:${pct}%` }))))));
        })));
    }
  } catch (_) { /* ignore */ }

  // Unified feed
  const feedSection = h("section", {});
  view.append(feedSection);
  let source = "all", mode = "popular";
  const grid = h("div", { class: "grid" });
  const telemetry = h("div", { class: "row wrap", style: "gap:6px" });

  async function loadFeed() {
    grid.innerHTML = "";
    grid.append(...skeletons(12, 237));
    try {
      const data = await api(`/api/browse?source=${source}&mode=${mode}&page=1`);
      telemetry.innerHTML = "";
      for (const [sid, st] of Object.entries(data.sourceStatus || {})) {
        telemetry.append(h("span", { class: "pill", title: st.note || "" },
          h("span", { class: "dot", style: `width:6px;height:6px;border-radius:50%;background:${(SOURCE_META[sid] || {}).color || "#888"};display:inline-block;margin-right:4px` }),
          `${(SOURCE_META[sid] || {}).badge || sid} ${st.live ? `LIVE ${st.latencyMs}ms` : "CACHE"} (${st.count})`));
      }
      grid.innerHTML = "";
      const items = (data.items || []).slice(0, 28);
      if (!items.length) {
        grid.append(h("div", { class: "empty", style: "grid-column:1/-1" }, h("h3", {}, "No titles loaded"), h("p", {}, "Try refreshing or switching source.")));
      }
      for (const item of items) grid.append(mangaCard(item, source === "all"));
    } catch (e) {
      grid.innerHTML = "";
      grid.append(h("div", { class: "empty", style: "grid-column:1/-1" }, h("h3", {}, "Feed unavailable"), h("p", {}, String(e.message || e))));
    }
  }

  const head = h("div", { class: "section-head" });
  function renderHead() {
    head.innerHTML = "";
    head.append(
      h("div", { class: "row wrap" },
        h("h2", {}, mode === "popular" ? "Trending Catalog" : "Latest Updates"),
        sourceTabs(source, (s) => { source = s; renderHead(); loadFeed(); })),
      h("div", { class: "row wrap" },
        h("div", { class: "tabs" },
          h("button", { class: mode === "popular" ? "active" : "", onclick: () => { mode = "popular"; renderHead(); loadFeed(); } }, icon("flame", 13), "Popular"),
          h("button", { class: mode === "latest" ? "active" : "", onclick: () => { mode = "latest"; renderHead(); loadFeed(); } }, icon("clock", 13), "Latest")),
        h("button", { class: "btn ghost sm icon", title: "Refresh feeds", onclick: async () => { await api(`/api/browse?source=${source}&mode=${mode}&refresh=1`).catch(() => {}); loadFeed(); } }, icon("refresh", 14)),
        h("a", { class: "btn ghost sm", href: `#/browse?source=${source}&mode=${mode}` }, "Explore all", icon("chevR", 13))));
  }
  renderHead();
  feedSection.append(head, telemetry, grid);
  loadFeed();
}

/* ============================ Browse ============================ */

const GENRES = ["all", "Action", "Fantasy", "Seinen", "Adventure", "Romance", "Martial Arts", "Sci-Fi", "Drama", "Comedy", "Historical", "Mystery", "Thriller", "Slice of Life"];

function BrowseView(view, params) {
  view.innerHTML = "";
  let source = params.get("source") || "all";
  if (source === "mangakakatana") source = "mangakatana";
  if (source !== "all" && !SOURCE_IDS.includes(source)) source = "all";
  let mode = params.get("mode") === "latest" ? "latest" : "popular";
  let genre = params.get("genre") || "all";
  let query = params.get("q") || "";
  let page = 1;

  const grid = h("div", { class: "grid" });
  const telemetry = h("div", { class: "row wrap", style: "gap:6px" });
  const noticeWrap = h("div", {});
  const pager = h("div", { class: "row", style: "justify-content:center;gap:12px;padding-top:18px" });
  const searchInput = h("input", { class: "input", placeholder: "Search title or paste manga URL...", value: query, style: "max-width:340px" });

  async function load(force) {
    grid.innerHTML = "";
    grid.append(...skeletons(14, 237));
    pager.innerHTML = "";
    try {
      const qs = new URLSearchParams({ source, mode, page: String(page), genre, q: query });
      if (force) qs.set("refresh", "1");
      const data = await api("/api/browse?" + qs);
      telemetry.innerHTML = "";
      for (const [sid, st] of Object.entries(data.sourceStatus || {})) {
        telemetry.append(h("span", { class: "pill", title: st.note || "" },
          h("span", { class: "dot", style: `width:6px;height:6px;border-radius:50%;background:${(SOURCE_META[sid] || {}).color || "#888"};display:inline-block;margin-right:4px` }),
          `${(SOURCE_META[sid] || {}).badge || sid} ${st.live ? `LIVE ${st.latencyMs}ms` : "CACHED"} (${st.count})`));
      }
      noticeWrap.innerHTML = "";
      const mh = (data.sourceStatus || {}).mangahub;
      if ((source === "mangahub" || source === "all") && mh && !mh.live) {
        noticeWrap.append(h("div", { class: "notice", style: "margin-bottom:14px" },
          icon("info", 15),
          h("div", {}, h("strong", {}, "MangaHub indexed archive active: "),
            h("code", {}, "mangahub.io"),
            " requires an ", h("code", {}, "x-mhub-access"), " token due to Cloudflare gating. Add your token in ",
            h("a", { href: "#/settings", style: "color:var(--accent-hover);font-weight:600" }, "Sources"),
            " to query live GraphQL, or read the full built-in MangaHub archive below.")));
      }
      grid.innerHTML = "";
      const items = data.items || [];
      if (!items.length) {
        grid.append(h("div", { class: "empty", style: "grid-column:1/-1" },
          icon("search", 34), h("h3", {}, "No matching manga found"),
          h("p", {}, "Try switching to All Sources, broadening your search, or resetting the genre filter.")));
      }
      for (const item of items) grid.append(mangaCard(item, source === "all"));
      if (items.length && source !== "mangahub") {
        pager.append(
          h("button", { class: "btn ghost sm", disabled: page <= 1, onclick: () => { page--; load(); window.scrollTo(0, 0); } }, icon("chevL", 14), "Previous"),
          h("span", { class: "mono small muted" }, "Page " + page),
          h("button", { class: "btn ghost sm", onclick: () => { page++; load(); window.scrollTo(0, 0); } }, "Next", icon("chevR", 14)));
      }
    } catch (e) {
      grid.innerHTML = "";
      grid.append(h("div", { class: "empty", style: "grid-column:1/-1" }, h("h3", {}, "Failed to load"), h("p", {}, String(e.message || e))));
    }
  }

  const controls = h("div", { class: "row wrap", style: "gap:8px" });
  function renderControls() {
    controls.innerHTML = "";
    const genreRow = h("div", { class: "row wrap", style: "gap:6px;max-width:100%;overflow-x:auto" },
      GENRES.map((g) => h("button", { class: "chip" + (genre.toLowerCase() === g.toLowerCase() ? " active" : ""), onclick: () => { genre = g; page = 1; renderControls(); load(); } }, g === "all" ? "All Genres" : g)));
    controls.append(
      sourceTabs(source, (s) => { source = s; page = 1; renderControls(); load(); }),
      h("form", { class: "row", style: "gap:6px", onsubmit: (e) => {
        e.preventDefault();
        const val = searchInput.value.trim();
        try {
          const u = new URL(val.startsWith("http") ? val : "https://" + val);
          const parts = u.pathname.split("/").filter(Boolean);
          const idx = parts.indexOf("manga");
          if (idx !== -1 && parts[idx + 1]) {
            const host = u.hostname.toLowerCase();
            const sid = host.includes("mangakatana") ? "mangakatana" : host.includes("mgeko") || host.includes("mangageko") ? "mangageko" : host.includes("mangahub") ? "mangahub" : null;
            if (sid) { location.hash = `#/manga/${sid}/${encodeURIComponent(parts[idx + 1])}`; return; }
          }
        } catch (_) { /* not a url */ }
        query = val; page = 1; load();
      } }, searchInput, h("button", { class: "btn primary sm", type: "submit" }, "Go")),
      h("div", { class: "tabs" },
        h("button", { class: mode === "popular" ? "active" : "", onclick: () => { mode = "popular"; page = 1; renderControls(); load(); } }, icon("flame", 13), "Popular"),
        h("button", { class: mode === "latest" ? "active" : "", onclick: () => { mode = "latest"; page = 1; renderControls(); load(); } }, icon("clock", 13), "Latest")),
      h("button", { class: "btn ghost sm icon", title: "Force fresh live scrape", onclick: () => load(true) }, icon("refresh", 14)),
    );
    controls.append(h("div", { style: "width:100%" }, genreRow));
  }

  view.append(
    h("div", { class: "section-head" },
      h("div", {},
        h("h2", {}, icon("globe", 18), "Browse Sources"),
        h("div", { class: "sub", style: "margin-top:3px" }, "Live multi-provider search & catalog browser across MangaHub, MangaGeko (mgeko.cc), and MangaKatana (mangakatana.com).")),
      telemetry),
    controls,
    h("div", { style: "height:16px" }),
    noticeWrap,
    grid,
    pager);
  renderControls();
  load();
}

/* ============================ Detail ============================ */

async function DetailView(view, sourceId, slug) {
  view.innerHTML = "";
  view.append(h("div", { class: "skeleton", style: "height:320px" }), h("div", { style: "height:16px" }), h("div", { class: "skeleton", style: "height:420px" }));

  let detail;
  try {
    const data = await api(`/api/manga/${encodeURIComponent(sourceId)}/${encodeURIComponent(slug)}`);
    detail = data.detail;
  } catch (e) {
    view.innerHTML = "";
    view.append(h("div", { class: "empty", style: "max-width:520px;margin:60px auto" },
      icon("alert", 34), h("h3", {}, "Unable to load series"),
      h("p", {}, String(e.message || e)),
      h("div", { class: "row", style: "justify-content:center;margin-top:14px" },
        h("button", { class: "btn ghost", onclick: () => history.back() }, icon("back", 14), "Go Back"),
        h("button", { class: "btn primary", onclick: () => navigate() }, icon("refresh", 14), "Retry"))));
    return;
  }

  view.innerHTML = "";
  const state = { inLibrary: !!detail.inLibrary, status: detail.readingStatus || "reading" };

  const meta = SOURCE_META[detail.sourceId] || SOURCE_META.mangakatana;
  const chapters = detail.chapters || [];
  const readCount = chapters.filter((c) => c.isRead).length;

  const inProgress = chapters.find((c) => typeof c.pageIndex === "number" && !c.completed && !c.isRead);
  const asc = [...chapters].sort((a, b) => a.chapterNumber - b.chapterNumber);
  let resume = null, resumeLabel = "No Chapters";
  if (inProgress) { resume = inProgress; resumeLabel = `Continue ${inProgress.chapterLabel} (p. ${(inProgress.pageIndex || 0) + 1})`; }
  else if (chapters.some((c) => c.isRead)) {
    const nextUnread = asc.find((c) => !c.isRead);
    if (nextUnread) { resume = nextUnread; resumeLabel = "Read Next: " + nextUnread.chapterLabel; }
    else if (chapters[0]) { resume = chapters[0]; resumeLabel = "Re-read " + chapters[0].chapterLabel; }
  } else if (asc[0]) { resume = asc[0]; resumeLabel = "Start Reading " + asc[0].chapterLabel; }

  // Hero
  const hero = h("div", { class: "detail-hero" });
  hero.append(h("div", { class: "detail-bg" }, coverImg({ coverUrl: detail.coverUrl, fallbackCover: detail.fallbackCover, sourceId: detail.sourceId })));
  const infoCol = h("div", { class: "detail-info" });
  const posterCol = h("div", { class: "detail-poster" },
    h("div", { class: "frame" }, coverImg({ coverUrl: detail.coverUrl, fallbackCover: detail.fallbackCover, sourceId: detail.sourceId })),
    h("div", { class: "detail-stats" },
      h("div", {}, h("b", {}, String(chapters.length)), h("span", {}, "Chapters")),
      h("div", {}, h("b", { style: "color:var(--accent-hover)" }, String(readCount)), h("span", {}, "Read")),
      h("div", {}, h("b", { style: "color:#fbbf24" }, "★ " + (detail.rating || 0).toFixed(1)), h("span", {}, "Score"))));

  const libBtnWrap = h("span", {});
  function renderLibBtn() {
    libBtnWrap.innerHTML = "";
    if (state.inLibrary) {
      const sel = h("select", { class: "input", style: "height:38px;width:auto;font-weight:600", onchange: async (e) => {
        state.status = e.target.value;
        await api("/api/library", { method: "POST", body: { sourceId: detail.sourceId, externalSlug: detail.externalSlug, readingStatus: state.status } }).catch((err) => toast(String(err.message), { variant: "error" }));
        toast("Status: " + STATUS_LABELS[state.status], { variant: "success" });
      } }, Object.entries(STATUS_LABELS).map(([k, v]) => h("option", { value: k, selected: state.status === k ? "" : null }, v)));
      libBtnWrap.append(
        h("span", { class: "row", style: "gap:0;border:1px solid rgba(255,87,34,.4);background:rgba(255,87,34,.1);border-radius:10px;overflow:hidden" },
          h("span", { style: "padding:0 6px 0 11px;color:var(--accent-hover)" }, icon("check", 15)), sel,
          h("button", { class: "btn sm icon", title: "Remove from Library", style: "border:none;border-radius:0", onclick: async () => {
            await api(`/api/library?source=${encodeURIComponent(detail.sourceId)}&slug=${encodeURIComponent(detail.externalSlug)}`, { method: "DELETE" });
            state.inLibrary = false; renderLibBtn(); refreshShellMeta();
            toast("Removed from library", { detail: detail.title });
          } }, icon("trash", 14))));
    } else {
      libBtnWrap.append(h("button", { class: "btn ghost", onclick: async () => {
        await api("/api/library", { method: "POST", body: { sourceId: detail.sourceId, externalSlug: detail.externalSlug, readingStatus: "reading" } });
        state.inLibrary = true; state.status = "reading"; renderLibBtn(); refreshShellMeta();
        toast("Added to Library", { detail: detail.title, variant: "success" });
      } }, icon("bookmark", 15), "Add to Library"));
    }
  }
  renderLibBtn();

  infoCol.append(
    h("div", { class: "row wrap", style: "gap:7px" },
      srcBadge(detail.sourceId, false),
      h("span", { class: "pill " + (detail.status === "Completed" ? "live" : detail.status === "Hiatus" ? "warn" : "live") }, detail.status || "Ongoing"),
      h("span", { class: "pill" }, detail.format || "Manga"),
      h("span", { class: "pill " + (detail.liveFetchMode === "live" ? "live" : "warn") }, detail.liveFetchMode === "live" ? "LIVE SYNCED" : "INDEXED CACHE"),
      h("a", { class: "pill", href: detail.sourceUrl, target: "_blank", rel: "noopener" }, meta.alias, " ↗")),
    h("div", {}, h("h1", {}, detail.title), detail.altTitles ? h("div", { class: "alt" }, detail.altTitles) : null),
    h("div", { class: "small muted" }, "Author: ", h("b", { style: "color:var(--text-1)" }, detail.author || "Unknown"), detail.artist && detail.artist !== detail.author ? ` • Artist: ${detail.artist}` : ""),
    h("div", { class: "detail-actions" },
      resume ? h("a", { class: "btn primary", href: `#/read/${detail.sourceId}/${encodeURIComponent(detail.externalSlug)}/${encodeURIComponent(resume.externalId)}` }, icon("play", 14), resumeLabel)
        : h("button", { class: "btn", disabled: true }, "No Chapters Found"),
      libBtnWrap,
      h("button", { class: "btn ghost", title: "Find this title on the other providers", onclick: () => openAlternatives(detail) }, icon("shuffle", 14), "Switch Source"),
      h("button", { class: "btn ghost", title: "Sync latest chapters from live source", onclick: async (e) => {
        const btn = e.currentTarget; btn.disabled = true;
        try {
          const fresh = await api(`/api/manga/${encodeURIComponent(sourceId)}/${encodeURIComponent(slug)}?refresh=1`);
          detail = fresh.detail;
          toast("Chapters refreshed", { detail: `${detail.chapters.length} chapters (${detail.liveFetchMode})`, variant: "success" });
          DetailView(view, sourceId, slug);
        } catch (err) { toast(String(err.message), { variant: "error" }); btn.disabled = false; }
      } }, icon("refresh", 14), "Refresh")),
    h("p", { class: "desc" }, detail.description || "No synopsis provided by the source."),
    h("div", { class: "genre-row" }, (detail.genres || []).map((g) => h("a", { class: "chip", href: `#/browse?source=${detail.sourceId}&genre=${encodeURIComponent(g)}` }, g))));
  hero.append(h("div", { class: "detail-cols" }, posterCol, infoCol));

  // Chapters panel
  const chState = { q: "", sort: "desc", unreadOnly: false };
  const listWrap = h("div", { class: "chapter-list" });

  async function markChapters(payload) {
    await api("/api/chapters/mark", { method: "POST", body: { sourceId: detail.sourceId, externalSlug: detail.externalSlug, ...payload } });
    for (const c of detail.chapters) {
      if (payload.markAll) c.isRead = payload.isRead;
      else if (payload.upToChapterNumber !== undefined && c.chapterNumber <= payload.upToChapterNumber) c.isRead = payload.isRead;
      else if (payload.chapterExternalIds && payload.chapterExternalIds.includes(c.externalId)) c.isRead = payload.isRead;
    }
    renderList();
  }

  function renderList() {
    let list = [...detail.chapters];
    if (chState.unreadOnly) list = list.filter((c) => !c.isRead);
    if (chState.q) {
      const q = chState.q.toLowerCase();
      list = list.filter((c) => c.chapterLabel.toLowerCase().includes(q) || (c.title || "").toLowerCase().includes(q) || String(c.chapterNumber).includes(q));
    }
    list.sort((a, b) => chState.sort === "desc" ? b.chapterNumber - a.chapterNumber : a.chapterNumber - b.chapterNumber);
    listWrap.innerHTML = "";
    if (!list.length) {
      listWrap.append(h("div", { class: "empty", style: "border:none;padding:36px" }, h("p", {}, "No chapters match your filter.")));
      return;
    }
    for (const ch of list) {
      const inProg = typeof ch.pageIndex === "number" && ch.totalPages && !ch.isRead;
      const row = h("div", { class: "chapter-row" + (ch.isRead ? " read" : "") },
        h("button", {
          class: "chapter-check" + (ch.isRead ? " on" : ""), title: ch.isRead ? "Mark unread" : "Mark read",
          onclick: () => markChapters({ chapterExternalIds: [ch.externalId], isRead: !ch.isRead }),
        }, icon("check", 12)),
        h("a", { href: `#/read/${detail.sourceId}/${encodeURIComponent(detail.externalSlug)}/${encodeURIComponent(ch.externalId)}`, class: "row", style: "flex:1;min-width:0" },
          h("span", { class: "num" + (inProg ? " inprog" : "") }, ch.chapterLabel),
          h("span", { class: "ctitle" }, ch.title && ch.title !== ch.chapterLabel ? ch.title : "Chapter " + ch.chapterNumber),
          inProg ? h("span", { class: "pill accent" }, `p. ${(ch.pageIndex || 0) + 1}/${ch.totalPages}`) : null),
        h("span", { class: "meta" }, ch.publishedText || "—"),
        h("button", { class: "btn ghost sm icon", title: `Mark ${ch.chapterLabel} and previous as read`, onclick: () => markChapters({ upToChapterNumber: ch.chapterNumber, isRead: true }) }, icon("checkAll", 13)));
      listWrap.append(row);
    }
  }

  const filterInput = h("input", { class: "input", placeholder: "Filter ch. # or title...", style: "max-width:200px;height:30px;font-size:12px", oninput: (e) => { chState.q = e.target.value; renderList(); } });
  const panel = h("section", { class: "chapter-panel" },
    h("div", { class: "panel-head" },
      h("div", { class: "row" }, h("b", { style: "font-family:var(--display)" }, "Chapters"), h("span", { class: "pill", id: "ch-count" })),
      h("div", { class: "row wrap" },
        filterInput,
        h("button", { class: "btn ghost sm", id: "unread-toggle" }, icon("eyeOff", 13), "Unread"),
        h("button", { class: "btn ghost sm", onclick: (e) => { chState.sort = chState.sort === "desc" ? "asc" : "desc"; e.currentTarget.lastChild.textContent = chState.sort === "desc" ? "Newest" : "Oldest"; renderList(); } }, icon("sort", 13), "Newest"),
        h("button", { class: "btn ghost sm", onclick: () => {
          const allRead = detail.chapters.every((c) => c.isRead);
          markChapters({ markAll: true, isRead: !allRead });
          toast(allRead ? "Marked all unread" : "Marked all read", { variant: "success" });
        } }, icon("checkAll", 13), "Toggle All"))),
    listWrap);
  renderList();
  $("#ch-count", panel).textContent = `${detail.chapters.length} total`;
  $("#unread-toggle", panel).onclick = (e) => {
    chState.unreadOnly = !chState.unreadOnly;
    e.currentTarget.classList.toggle("on", chState.unreadOnly);
    e.currentTarget.style.borderColor = chState.unreadOnly ? "rgba(255,87,34,.5)" : "";
    e.currentTarget.style.color = chState.unreadOnly ? "var(--accent-hover)" : "";
    renderList();
  };

  view.append(hero, panel);
}

function openAlternatives(detail) {
  const root = $("#modal-root");
  const overlay = h("div", { class: "overlay" });
  const card = h("div", { class: "modal-card" });
  const body = h("div", { class: "mbody" }, h("div", { class: "empty", style: "border:none;padding:30px" }, h("span", { class: "spin", style: "color:var(--accent)" }, icon("refresh", 20)), h("p", {}, "Searching alternate sources live...")));
  overlay.append(card);
  overlay.addEventListener("mousedown", (e) => { if (e.target === overlay) overlay.remove(); });
  card.append(
    h("div", { class: "mhead" },
      h("div", {}, h("b", { style: "font-family:var(--display)" }, "Switch Source"), h("div", { class: "small muted" }, `Matching "${detail.title}" on the other providers`)),
      h("button", { class: "btn ghost sm icon", onclick: () => overlay.remove() }, icon("x", 14))),
    body);
  root.append(overlay);
  api(`/api/manga/${encodeURIComponent(detail.sourceId)}/${encodeURIComponent(detail.externalSlug)}?alternatives=1`)
    .then((data) => {
      body.innerHTML = "";
      const alts = (data.alternatives || []).filter((a) => a.sourceId !== detail.sourceId);
      if (!alts.length) {
        body.append(h("div", { class: "empty", style: "border:none;padding:30px" },
          h("p", {}, "No direct matches found on other sources."),
          h("a", { href: "#/browse?q=" + encodeURIComponent(detail.title), style: "color:var(--accent-hover);font-weight:600;font-size:12px", onclick: () => overlay.remove() }, "Open full cross-source search →")));
        return;
      }
      for (const alt of alts) {
        body.append(h("a", { class: "pal-item", href: `#/manga/${alt.sourceId}/${encodeURIComponent(alt.externalSlug)}`, onclick: () => overlay.remove() },
          coverImg(alt),
          h("div", { style: "flex:1;min-width:0" },
            h("div", { class: "t" }, alt.title),
            h("div", { class: "s" }, srcBadge(alt.sourceId), h("span", { class: "mono" }, alt.latestChapterText || ""), alt.format || ""))),
          h("span", { class: "small", style: "color:var(--accent-hover);font-weight:600" }, "Open →")));
      }
    })
    .catch(() => { body.innerHTML = ""; body.append(h("div", { class: "empty", style: "border:none;padding:30px" }, h("p", {}, "Cross-source search failed."))); });
}

/* ============================ Library ============================ */

async function LibraryView(view) {
  view.innerHTML = "";
  const state = { status: "all", source: "all", category: "all", sort: "last_read", q: "" };
  const grid = h("div", { class: "grid" });
  const counts = h("span", { class: "pill" });
  const tabsRow = h("div", { class: "row wrap", style: "gap:6px" });

  async function load() {
    grid.innerHTML = "";
    grid.append(...skeletons(8, 237));
    const qs = new URLSearchParams(state);
    const data = await api("/api/library?" + qs);
    counts.textContent = `${(data.statusCounts || {}).all || 0} series · ${data.totalUnread || 0} unread`;
    tabsRow.innerHTML = "";
    for (const st of ["all", "reading", "plan_to_read", "completed", "on_hold", "dropped"]) {
      const c = (data.statusCounts || {})[st] || 0;
      tabsRow.append(h("button", {
        class: "chip" + (state.status === st ? " active" : ""),
        onclick: () => { state.status = st; load(); },
      }, `${st === "all" ? "All" : STATUS_LABELS[st]} · ${c}`));
    }
    grid.innerHTML = "";
    if (!data.items.length) {
      grid.append(h("div", { class: "empty", style: "grid-column:1/-1" },
        icon("library", 34), h("h3", {}, "No series in this view"),
        h("p", {}, "Browse live catalogs from MangaHub, MangaGeko, and MangaKatana to bookmark titles."),
        h("a", { class: "btn primary", style: "margin-top:14px", href: "#/browse" }, icon("globe", 14), "Browse Sources")));
      return;
    }
    for (const entry of data.items) {
      const m = entry.manga;
      const detailHref = `#/manga/${m.sourceId}/${encodeURIComponent(m.externalSlug)}`;
      const resumeHref = entry.lastProgress
        ? `#/read/${m.sourceId}/${encodeURIComponent(m.externalSlug)}/${encodeURIComponent(entry.lastProgress.chapterExternalId)}`
        : detailHref;
      const card = h("div", { class: "mcard" });
      const poster = h("a", { class: "poster", href: detailHref }, coverImg(m), h("div", { class: "top-grad" }),
        h("span", { style: "position:absolute;top:8px;left:8px" }, srcBadge(m.sourceId)),
        entry.unreadCount > 0 ? h("span", { class: "unread" }, String(entry.unreadCount)) : null);
      const statusSel = h("select", { class: "input", style: "height:26px;font-size:11px;padding:0 6px;width:118px", onchange: async (e) => {
        await api(`/api/library/${entry.id}`, { method: "PATCH", body: { readingStatus: e.target.value } });
        toast("Moved to " + STATUS_LABELS[e.target.value], { detail: m.title, variant: "success" });
        load(); refreshShellMeta();
      } }, Object.entries(STATUS_LABELS).map(([k, v]) => h("option", { value: k, selected: entry.readingStatus === k ? "" : null }, v)));
      card.append(poster,
        h("div", {}, h("a", { class: "mtitle", href: detailHref, style: "display:block" }, m.title)),
        h("div", { class: "row", style: "gap:5px" },
          h("a", { class: "btn primary sm", style: "flex:1", href: resumeHref }, icon("play", 12), entry.lastProgress ? entry.lastProgress.chapterLabel : "Open"),
          h("button", { class: "btn ghost sm icon", title: entry.favorite ? "Unfavorite" : "Favorite", style: entry.favorite ? "color:#fb7185" : "", onclick: async () => {
            await api(`/api/library/${entry.id}`, { method: "PATCH", body: { favorite: !entry.favorite } });
            load();
          } }, icon("heart", 13)),
          h("button", { class: "btn ghost sm icon danger", title: "Remove", onclick: async () => {
            await api(`/api/library/${entry.id}`, { method: "DELETE" });
            toast("Removed from library", { detail: m.title });
            load(); refreshShellMeta();
          } }, icon("trash", 13))),
        h("div", { class: "row" }, statusSel,
          h("span", { class: "mono muted", style: "font-size:10px;margin-left:auto" },
            entry.totalChapters > 0 ? `${entry.totalChapters - entry.unreadCount}/${entry.totalChapters}` : m.latestChapterText)));
      grid.append(card);
    }
  }

  const searchInput = h("input", { class: "input", placeholder: "Filter library...", style: "max-width:220px", oninput: (e) => { state.q = e.target.value; load(); } });
  const sortSel = h("select", { class: "input", style: "width:auto", onchange: (e) => { state.sort = e.target.value; load(); } },
    [["last_read", "Last Read"], ["unread", "Most Unread"], ["added", "Recently Added"], ["title", "Title (A–Z)"]].map(([v, l]) => h("option", { value: v }, l)));
  const srcSel = h("select", { class: "input", style: "width:auto", onchange: (e) => { state.source = e.target.value; load(); } },
    [["all", "All Sources"], ...SOURCE_IDS.map((s) => [s, SOURCE_META[s].name])].map(([v, l]) => h("option", { value: v }, l)));

  view.append(
    h("div", { class: "section-head" },
      h("div", {},
        h("h2", {}, icon("library", 18), "My Library ", counts),
        h("div", { class: "sub", style: "margin-top:3px" }, "Unified bookshelf persisted in local SQLite across all three sources.")),
      h("div", { class: "row" },
        h("button", { class: "btn primary", onclick: async (e) => {
          const btn = e.currentTarget; btn.disabled = true;
          try {
            const r = await api("/api/library/refresh", { method: "POST" });
            toast(r.newChaptersTotal > 0 ? `Synced ${r.newChaptersTotal} new chapters` : "Library is up to date", { detail: `Checked ${r.checked} series`, variant: "success" });
            load(); refreshShellMeta();
          } catch (err) { toast(String(err.message), { variant: "error" }); }
          btn.disabled = false;
        } }, icon("refresh", 14), "Check Updates"),
        h("a", { class: "btn ghost", href: "#/browse" }, icon("globe", 14), "Add Series"))),
    h("div", { class: "row wrap", style: "margin-bottom:14px" }, tabsRow),
    h("div", { class: "row wrap", style: "margin-bottom:18px;gap:8px" }, searchInput, srcSel, sortSel),
    grid);
  load();
}

/* ============================ Updates / History ============================ */

async function UpdatesView(view) {
  view.innerHTML = "";
  let unreadOnly = false;
  const list = h("div", { class: "card", style: "padding:0;overflow:hidden" });

  async function load() {
    list.innerHTML = "";
    list.append(...skeletons(6, 66));
    const data = await api(`/api/updates?limit=80${unreadOnly ? "&unread=1" : ""}`);
    list.innerHTML = "";
    if (!data.items.length) {
      list.append(h("div", { class: "empty", style: "border:none" },
        icon("bell", 32), h("h3", {}, unreadOnly ? "All caught up!" : "No chapter updates yet"),
        h("p", {}, unreadOnly ? "Every tracked chapter has been read." : "Bookmark series and run Check Updates.")));
      return;
    }
    for (const u of data.items) {
      list.append(h("div", { class: "list-row" + (u.isRead ? " read" : "") },
        h("a", { href: `#/manga/${u.sourceId}/${encodeURIComponent(u.externalSlug)}` }, h("img", { class: "thumb", src: prox(u.coverUrl, u.sourceId), onerror: "this.src='/images/cover-kurogane.png'" })),
        h("div", { style: "flex:1;min-width:0" },
          h("div", { class: "row" },
            h("a", { href: `#/manga/${u.sourceId}/${encodeURIComponent(u.externalSlug)}`, style: "font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" }, u.title),
            srcBadge(u.sourceId)),
          h("div", { class: "small muted", style: "margin-top:3px" },
            h("span", { class: "mono", style: "color:var(--text-1);font-weight:600" }, u.chapterLabel),
            u.chapterTitle && u.chapterTitle !== u.chapterLabel ? " — " + u.chapterTitle : "",
            h("span", { class: "mono", style: "margin-left:8px;font-size:10px" }, u.publishedText || ""))),
        h("button", { class: "chapter-check" + (u.isRead ? " on" : ""), title: u.isRead ? "Mark unread" : "Mark read", onclick: async () => {
          await api("/api/chapters/mark", { method: "POST", body: { sourceId: u.sourceId, externalSlug: u.externalSlug, chapterExternalIds: [u.chapterExternalId], isRead: !u.isRead } });
          load();
        } }, icon("check", 12)),
        h("a", { class: "btn primary sm", href: `#/read/${u.sourceId}/${encodeURIComponent(u.externalSlug)}/${encodeURIComponent(u.chapterExternalId)}` }, icon("play", 12), "Read")));
    }
  }

  view.append(
    h("div", { class: "section-head" },
      h("div", {}, h("h2", {}, icon("bell", 18), "Chapter Updates"),
        h("div", { class: "sub", style: "margin-top:3px" }, "Latest releases tracked across your saved library.")),
      h("div", { class: "row" },
        h("button", { class: "btn ghost sm", id: "unread-btn", onclick: (e) => { unreadOnly = !unreadOnly; e.currentTarget.classList.toggle("on", unreadOnly); e.currentTarget.style.color = unreadOnly ? "var(--accent-hover)" : ""; load(); } }, icon("eyeOff", 13), "Unread Only"),
        h("button", { class: "btn primary", onclick: async (e) => {
          const btn = e.currentTarget; btn.disabled = true;
          try {
            const r = await api("/api/library/refresh", { method: "POST" });
            toast(r.newChaptersTotal > 0 ? `${r.newChaptersTotal} new chapters synced!` : "All series are up to date", { variant: "success" });
            load(); refreshShellMeta();
          } catch (err) { toast(String(err.message), { variant: "error" }); }
          btn.disabled = false;
        } }, icon("refresh", 14), "Check Updates"))),
    list);
  load();
}

async function HistoryView(view) {
  view.innerHTML = "";
  const list = h("div", {});
  async function load() {
    list.innerHTML = "";
    const data = await api("/api/history?limit=120");
    if (!data.items.length) {
      list.append(h("div", { class: "empty" }, icon("clock", 32), h("h3", {}, "No reading history yet"),
        h("p", {}, "Open any chapter to start tracking sessions automatically."),
        h("a", { class: "btn primary", style: "margin-top:14px", href: "#/" }, icon("compass", 14), "Discover Manga")));
      return;
    }
    const groups = new Map();
    for (const item of data.items) {
      const d = new Date(item.readAt);
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const day = new Date(d); day.setHours(0, 0, 0, 0);
      const diff = Math.round((today - day) / 86400000);
      const label = diff <= 0 ? "Today" : diff === 1 ? "Yesterday" : d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(item);
    }
    for (const [label, entries] of groups) {
      const cardEl = h("div", { class: "card", style: "padding:0;overflow:hidden" });
      for (const e of entries) {
        const pct = Math.min(100, Math.round(((e.pageIndex + 1) / Math.max(1, e.totalPages)) * 100));
        cardEl.append(h("div", { class: "list-row" },
          h("a", { href: `#/manga/${e.sourceId}/${encodeURIComponent(e.externalSlug)}` }, h("img", { class: "thumb", src: prox(e.coverUrl, e.sourceId), onerror: "this.src='/images/cover-kurogane.png'" })),
          h("div", { style: "flex:1;min-width:0" },
            h("div", { class: "row" },
              h("a", { href: `#/manga/${e.sourceId}/${encodeURIComponent(e.externalSlug)}`, style: "font-weight:600" }, e.title),
              srcBadge(e.sourceId),
              h("span", { class: "mono muted", style: "font-size:10px;margin-left:auto" }, new Date(e.readAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }))),
            h("div", { class: "small", style: "margin-top:4px" },
              h("span", { class: "mono", style: "color:var(--accent-hover);font-weight:600" }, e.chapterLabel),
              h("span", { class: "mono muted", style: "font-size:11px" }, `  Page ${e.pageIndex + 1} of ${e.totalPages} (${pct}%)`)),
            h("div", { class: "progress-bar", style: "max-width:300px;margin-top:6px" }, h("i", { style: `width:${pct}%` }))),
          h("a", { class: "btn primary sm", href: `#/read/${e.sourceId}/${encodeURIComponent(e.externalSlug)}/${encodeURIComponent(e.chapterExternalId)}` }, icon("play", 12), "Resume"),
          h("button", { class: "btn ghost sm icon danger", title: "Remove entry", onclick: async () => { await api(`/api/history?id=${e.id}`, { method: "DELETE" }); load(); } }, icon("trash", 13))));
      }
      list.append(h("div", { class: "mono muted", style: "font-size:10px;letter-spacing:.12em;text-transform:uppercase;margin:18px 2px 8px" }, label), cardEl);
    }
  }
  view.append(
    h("div", { class: "section-head" },
      h("div", {}, h("h2", {}, icon("clock", 18), "Reading History"),
        h("div", { class: "sub", style: "margin-top:3px" }, "Jump straight back to the exact page you left off.")),
      h("button", { class: "btn ghost danger", onclick: async (e) => {
        if (e.currentTarget.dataset.confirm) {
          await api("/api/history?clear=all", { method: "DELETE" });
          toast("Reading history cleared");
          load();
        } else {
          e.currentTarget.dataset.confirm = "1";
          e.currentTarget.textContent = "Confirm Clear All";
          setTimeout(() => { e.currentTarget.dataset.confirm = ""; e.currentTarget.innerHTML = ""; e.currentTarget.append(icon("trash", 14), "Clear History"); }, 2600);
        }
      } }, icon("trash", 14), "Clear History")),
    list);
  load();
}

/* ============================ Settings ============================ */

async function SettingsView(view) {
  view.innerHTML = "";
  const [srcData, setData] = await Promise.all([api("/api/sources"), api("/api/settings")]);
  const sources = srcData.sources || [];
  const settings = setData.settings || {};

  const wrap = h("div", { style: "display:flex;flex-direction:column;gap:26px;max-width:1050px" });
  wrap.append(h("div", { class: "section-head", style: "margin:0" },
    h("div", {}, h("h2", {}, icon("settings", 18), "Sources & Settings"),
      h("div", { class: "sub", style: "margin-top:3px" }, "Manage MangaHub, MangaGeko, and MangaKatana (MangaKakatana) connectors, tokens, and reader defaults.")),
    h("button", { class: "btn primary", onclick: async (e) => {
      const btn = e.currentTarget; btn.disabled = true;
      const r = await api("/api/sources?ping=true");
      toast("Live connectivity check finished", { detail: "Status & latency updated for all three sources", variant: "success" });
      SettingsView(view);
      refreshShellMeta();
      btn.disabled = false;
    } }, icon("activity", 14), "Test All Live Sources")));

  // Source cards
  for (const src of sources) {
    const meta = SOURCE_META[src.id] || {};
    const isOnline = src.status === "online";
    const inputs = {};
    function field(label, key, opts = {}) {
      const input = h("input", { class: "input mono", type: opts.type || "text", value: src[key] || "", placeholder: opts.placeholder || "", style: "font-size:11.5px" });
      inputs[key] = input;
      return h("div", { style: "flex:1;min-width:220px" },
        h("label", { class: "small muted", style: "display:block;margin-bottom:5px" }, label), input);
    }
    const card = h("div", { class: "card" },
      h("div", { class: "row wrap", style: "justify-content:space-between" },
        h("div", { class: "row" },
          h("span", { class: "badge-src", style: `background:${meta.color}20;color:${meta.color};border-color:${meta.color}55;font-size:11px;padding:6px 10px` }, src.badge_code),
          h("div", {},
            h("div", { class: "row" },
              h("b", { style: "font-family:var(--display);font-size:15px" }, src.name),
              h("span", { class: "pill " + (isOnline ? "live" : src.status === "cached" ? "warn" : "") }, src.status),
              src.last_latency_ms ? h("span", { class: "mono small muted" }, src.last_latency_ms + "ms") : null),
            h("div", { class: "small muted", style: "margin-top:3px;max-width:560px" }, src.description))),
        h("div", { class: "row" },
          h("label", { class: "small row", style: "gap:6px;cursor:pointer" },
            h("input", { type: "checkbox", class: "sw", checked: src.enabled }), "Enabled"),
          h("button", { class: "btn ghost sm", onclick: async (e) => {
            const btn = e.currentTarget; btn.disabled = true;
            try {
              const enabled = $("input[type=checkbox]", card).checked;
              await api("/api/sources", { method: "PATCH", body: {
                id: src.id, enabled,
                baseUrl: inputs.base_url.value, refererUrl: inputs.referer_url.value,
                apiUrl: inputs.api_url ? inputs.api_url.value || null : undefined,
                authToken: inputs.auth_token ? inputs.auth_token.value || null : undefined,
              } });
              toast(src.name + " configuration saved", { variant: "success" });
              SettingsView(view);
            } catch (err) { toast(String(err.message), { variant: "error" }); btn.disabled = false; }
          } }, icon("download", 13), "Save"))),
      h("div", { class: "small mono muted", style: "margin-top:8px" }, "Status: " + (src.status_note || "—")),
      h("div", { class: "row wrap", style: "margin-top:12px;gap:12px" },
        field("Base / Mirror URL", "base_url"),
        field("Image Proxy Referer Header", "referer_url"),
        src.id === "mangahub" ? field("GraphQL API Endpoint", "api_url") : null,
        src.id === "mangahub" ? field("Optional x-mhub-access Token", "auth_token", { type: "password", placeholder: "Paste session token from mangahub.io browser cookie..." }) : null));
    wrap.append(card);
  }

  // Reader defaults
  const readerCard = h("div", { class: "card" },
    h("div", { class: "row" }, icon("sliders", 15), h("b", { style: "font-family:var(--display)" }, "Default Cinema Reader Preferences"),
      h("span", { class: "mono", style: "font-size:10px;color:#4ade80;margin-left:auto" }, "Auto-saved to SQLite")));

  function selectRow(label, key, options) {
    const sel = h("select", { class: "input", onchange: async (e) => {
      await api("/api/settings", { method: "PATCH", body: { [key]: e.target.value } });
      toast("Reader preference saved", { variant: "success" });
    } }, options.map(([v, l]) => h("option", { value: v, selected: settings[key] === v ? "" : null }, l)));
    return h("div", { style: "flex:1;min-width:200px" }, h("label", { class: "small muted", style: "display:block;margin-bottom:5px" }, label), sel);
  }
  function sliderRow(label, key, min, max, step, fmt) {
    const val = h("span", { class: "mono small" }, fmt(settings[key]));
    const input = h("input", { type: "range", class: "slider", min, max, step, value: settings[key], oninput: (e) => { val.textContent = fmt(+e.target.value); }, onchange: async (e) => {
      await api("/api/settings", { method: "PATCH", body: { [key]: +e.target.value } });
    } });
    return h("div", { style: "flex:1;min-width:200px" },
      h("div", { class: "row", style: "justify-content:space-between;margin-bottom:5px" }, h("label", { class: "small muted" }, label), val), input);
  }
  function toggleRow(label, key) {
    return h("label", { class: "toggle-row" }, label,
      h("input", { type: "checkbox", class: "sw", checked: !!settings[key], onchange: async (e) => {
        await api("/api/settings", { method: "PATCH", body: { [key]: e.target.checked } });
      } }));
  }

  readerCard.append(
    h("div", { class: "row wrap", style: "margin-top:14px;gap:14px" },
      selectRow("Default Reading Mode", "readingMode", [["long_strip", "Long Strip (Vertical Webtoon)"], ["single_page", "Single Page"], ["double_page", "Double-Page Spread"]]),
      selectRow("Paged Reading Direction", "readingDirection", [["rtl", "Right to Left (Manga)"], ["ltr", "Left to Right"]]),
      selectRow("Default Image Scaling", "fitMode", [["fit_width", "Fit Width"], ["fit_height", "Fit Height"], ["original", "Original Size"]])),
    h("div", { class: "row wrap", style: "margin-top:14px;gap:14px" },
      sliderRow("Max Container Width", "maxWidthPx", 640, 1600, 40, (v) => v + "px"),
      sliderRow("Preload Pages Ahead", "preloadCount", 1, 10, 1, (v) => v + " pages"),
      sliderRow("Night Brightness", "brightness", 50, 120, 5, (v) => v + "%")),
    h("div", { class: "row wrap", style: "margin-top:10px;gap:14px" },
      h("div", { style: "flex:1;min-width:200px" }, toggleRow("Offset cover in spread", "doublePageOffset"), toggleRow("Warm paper tint", "warmTint")),
      h("div", { style: "flex:1;min-width:200px" }, toggleRow("Auto-hide floating HUD", "autoHideHud"), toggleRow("Corner page indicator", "showPageNumberBadge"))));
  wrap.append(readerCard);

  // Backup + shortcuts
  const backupCard = h("div", { class: "card", style: "flex:1" },
    h("b", { style: "font-family:var(--display)" }, "Library Backup"),
    h("p", { class: "small muted", style: "line-height:1.6" }, "Export your library, categories, read chapters, and reader preferences to portable JSON, or restore a backup."),
    h("a", { class: "btn ghost", href: "/api/backup", download: "" }, icon("download", 14), "Export KomaDesk Backup (.json)"),
    h("span", { style: "width:8px" }),
    h("button", { class: "btn ghost", onclick: () => {
      const inp = h("input", { type: "file", accept: "application/json" });
      inp.onchange = async () => {
        const f = inp.files[0];
        if (!f) return;
        try {
          const json = JSON.parse(await f.text());
          const r = await api("/api/backup", { method: "POST", body: json });
          toast(`Imported ${r.imported} series from backup`, { variant: "success" });
          refreshShellMeta();
        } catch (e2) { toast("Invalid backup file", { variant: "error" }); }
      };
      inp.click();
    } }, icon("upload", 14), "Import Backup (.json)"));

  const SHORTCUTS = [
    ["Ctrl + K", "Global live search & URL importer"],
    ["Ctrl + B", "Collapse / expand sidebar"],
    ["← / →  or  A / D", "Page turn (honors RTL/LTR)"],
    ["[  /  ]", "Previous / next chapter"],
    ["M", "Cycle Long Strip / Single / Spread"],
    ["R", "Toggle RTL ↔ LTR"],
    ["V", "Cycle Fit Width / Height / Original"],
    ["H", "Toggle floating HUD"],
    ["O", "Reader settings drawer"],
    ["F", "Fullscreen cinema mode"],
    ["?", "Shortcut overlay"],
    ["Esc", "Close panel / back to series"],
  ];
  const keysCard = h("div", { class: "card", style: "flex:1.4" },
    h("div", { class: "row" }, icon("keyboard", 15), h("b", { style: "font-family:var(--display)" }, "Desktop Keyboard Shortcuts")),
    h("div", { style: "margin-top:10px;display:grid;grid-template-columns:1fr 1fr;gap:2px 22px" },
      SHORTCUTS.map(([k, d]) => h("div", { class: "row", style: "justify-content:space-between;padding:5px 0;border-bottom:1px solid #1d2129;font-size:12px" },
        h("span", { class: "muted" }, d), h("kbd", { style: "color:var(--accent-hover)" }, k)))));
  wrap.append(h("div", { class: "row wrap", style: "align-items:stretch;gap:18px" }, backupCard, keysCard));

  view.innerHTML = "";
  view.append(wrap);
}

/* ============================ Cinema Reader ============================ */

async function ReaderView(view, sourceId, slug, chapterId) {
  view.innerHTML = "";
  view.append(h("div", { class: "empty", style: "max-width:420px;margin:18vh auto" },
    h("span", { class: "spin", style: "color:var(--accent)" }, icon("refresh", 26)),
    h("h3", {}, "Loading chapter pages..."),
    h("p", { class: "mono" }, sourceId.toUpperCase() + " · " + chapterId)));

  let data;
  try {
    data = await api(`/api/manga/${encodeURIComponent(sourceId)}/${encodeURIComponent(slug)}/chapters/${encodeURIComponent(chapterId)}`);
  } catch (e) {
    view.innerHTML = "";
    view.append(h("div", { class: "empty", style: "max-width:420px;margin:18vh auto" },
      icon("alert", 30), h("h3", {}, "Failed to load chapter"), h("p", {}, String(e.message || e)),
      h("div", { class: "row", style: "justify-content:center;margin-top:12px" },
        h("a", { class: "btn ghost", href: `#/manga/${sourceId}/${encodeURIComponent(slug)}` }, icon("back", 14), "Back to Series"))));
    return;
  }

  const pages = data.pages || [];
  const settings = Object.assign({
    readingMode: "long_strip", readingDirection: "rtl", fitMode: "fit_width",
    maxWidthPx: 980, zoomPercent: 100, pageGapPx: 6, doublePageOffset: true,
    preloadCount: 4, brightness: 100, warmTint: false, autoHideHud: true, showPageNumberBadge: true,
  }, data.settings || {});

  const R = {
    page: Math.min(Math.max(0, data.savedPageIndex || 0), Math.max(0, pages.length - 1)),
    hud: true, pinned: false, drawer: false, help: false,
    wide: {}, spreads: [], observer: null, saveTimer: null, hideTimer: null,
    restored: false, lastSaved: "",
  };
  const detailHref = `#/manga/${sourceId}/${encodeURIComponent(slug)}`;

  view.innerHTML = "";
  const root = h("div", { class: "reader-root" });
  view.append(root);

  const topHud = h("div", { class: "hud top" });
  const bottomHud = h("div", { class: "hud bottom" });
  const cornerPill = h("div", { class: "corner-pill", style: "display:none" });
  const drawer = h("aside", { class: "drawer" });
  const canvas = h("div", { class: "reader-canvas" });
  root.append(topHud, canvas, bottomHud, cornerPill, drawer);

  function applyFilter() {
    canvas.style.filter = `brightness(${settings.brightness}%)${settings.warmTint ? " sepia(0.14) saturate(0.95)" : ""}`;
  }
  applyFilter();

  async function saveSetting(key, value) {
    settings[key] = value;
    try { await api("/api/settings", { method: "PATCH", body: { [key]: value } }); } catch (_) { /* ignore */ }
  }

  function saveProgress(immediate) {
    clearTimeout(R.saveTimer);
    const doSave = async () => {
      const total = pages.length;
      if (!total) return;
      const ratio = total > 1 ? R.page / (total - 1) : 1;
      try {
        await api("/api/progress", { method: "POST", body: {
          sourceId, externalSlug: slug, chapterExternalId: chapterId,
          chapterLabel: data.chapter && data.chapter.chapterLabel,
          chapterTitle: data.chapter && data.chapter.title,
          pageIndex: R.page, totalPages: total,
          scrollRatio: settings.readingMode === "long_strip" ? Math.max(R.scrollRatio || 0, ratio) : ratio,
          completed: R.page >= total - 1,
        } });
        R.lastSaved = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        renderTopHud();
      } catch (_) { /* ignore */ }
    };
    if (immediate) doSave(); else R.saveTimer = setTimeout(doSave, 650);
  }

  function preloadAhead() {
    const n = settings.preloadCount || 4;
    for (let i = 1; i <= n; i++) {
      const p = pages[R.page + i];
      if (p) { const img = new Image(); img.src = p.url; }
    }
  }

  function buildSpreads() {
    const out = [];
    let i = 0;
    if (settings.doublePageOffset && pages.length) { out.push([pages[0]]); i = 1; }
    while (i < pages.length) {
      const a = pages[i], b = pages[i + 1];
      if (!b || R.wide[a.index] || R.wide[b.index]) { out.push([a]); i += 1; }
      else { out.push([a, b]); i += 2; }
    }
    R.spreads = out;
  }
  buildSpreads();

  function activeSpreadIdx() {
    const idx = R.spreads.findIndex((sp) => sp.some((p) => p.index === R.page));
    return idx >= 0 ? idx : 0;
  }

  function goChapter(ch) {
    if (!ch) return;
    location.hash = `#/read/${sourceId}/${encodeURIComponent(slug)}/${encodeURIComponent(ch.externalId)}`;
  }

  function setHud(visible) {
    R.hud = visible;
    topHud.classList.toggle("hidden-top", !visible && !R.pinned && !R.drawer);
    bottomHud.classList.toggle("hidden-bottom", !visible && !R.pinned && !R.drawer);
    cornerPill.style.display = (!visible && !R.pinned && settings.showPageNumberBadge) ? "" : "none";
    cornerPill.textContent = `${R.page + 1} / ${pages.length}`;
  }
  function bumpHud() {
    setHud(true);
    clearTimeout(R.hideTimer);
    if (settings.autoHideHud && !R.pinned && !R.drawer) {
      R.hideTimer = setTimeout(() => setHud(false), 2800);
    }
  }

  function pageImg(p, priority) {
    const wrap = h("div", { class: "reader-page", style: "position:relative" });
    const scale = settings.zoomPercent / 100;
    let style = "";
    if (settings.readingMode === "long_strip") {
      if (settings.fitMode === "fit_width") style = `width:min(100vw,${Math.round(settings.maxWidthPx * scale)}px);max-width:100%;height:auto`;
      else if (settings.fitMode === "fit_height") style = `height:${Math.round(92 * scale)}vh;width:auto;max-width:100%`;
      else style = scale === 1 ? "max-width:100%;height:auto" : `width:${Math.round(settings.maxWidthPx * scale)}px;max-width:100%;height:auto`;
    } else if (settings.readingMode === "double_page") {
      style = settings.fitMode === "fit_height" ? `max-height:${Math.round(94 * scale)}vh;width:auto;max-width:100%` : `max-height:94vh;width:100%;height:auto;object-fit:contain`;
    } else {
      if (settings.fitMode === "fit_height") style = `max-height:${Math.round(95 * scale)}vh;width:auto;max-width:98vw`;
      else if (settings.fitMode === "fit_width") style = `width:min(96vw,${Math.round(settings.maxWidthPx * scale)}px);height:auto`;
      else style = "width:auto;max-width:none;height:auto";
    }
    const skel = h("div", { class: "page-skeleton skeleton", style: `width:${settings.readingMode === "double_page" ? "42vw" : `min(92vw,${settings.maxWidthPx}px)`};height:${settings.readingMode === "long_strip" ? "720px" : "80vh"}` },
      h("span", { class: "mono small muted" }, "Page " + (p.index + 1)));
    const img = h("img", { src: p.url, alt: `Page ${p.index + 1}`, loading: priority ? "eager" : "lazy", draggable: "false", style: style + ";opacity:0;transition:opacity .2s" });
    let retries = 0;
    img.onload = () => {
      skel.remove();
      img.style.opacity = "1";
      if (img.naturalWidth > img.naturalHeight * 1.12 && !R.wide[p.index]) {
        R.wide[p.index] = true;
        if (settings.readingMode === "double_page") { buildSpreads(); renderCanvas(); }
      }
    };
    img.onerror = () => {
      skel.remove();
      if (retries < 1) { retries++; img.src = p.url + (p.url.includes("?") ? "&" : "?") + "retry=1"; return; }
      img.remove();
      wrap.append(h("div", { class: "page-fail" },
        icon("alert", 24), h("div", {}, h("b", {}, `Page ${p.index + 1} failed to load`), h("div", { class: "small muted" }, "Upstream CDN timed out or blocked the request.")),
        h("button", { class: "btn primary sm", onclick: (e) => { e.stopPropagation(); wrap.innerHTML = ""; wrap.append(pageImg(p, true)); } }, icon("refresh", 13), "Retry")));
    };
    wrap.append(skel, img);
    wrap.dataset.index = p.index;
    return wrap;
  }

  function renderCanvas() {
    canvas.innerHTML = "";
    canvas.className = "reader-canvas " + (settings.readingMode === "long_strip" ? "strip" : "paged");
    applyFilter();
    if (R.observer) { R.observer.disconnect(); R.observer = null; }

    if (settings.readingMode === "long_strip") {
      canvas.style.gap = settings.pageGapPx + "px";
      for (const p of pages) canvas.append(pageImg(p, Math.abs(p.index - R.page) <= 2));
      const obs = new IntersectionObserver((entries) => {
        for (const en of entries) {
          if (en.isIntersecting) {
            const idx = +en.target.dataset.index;
            if (idx !== R.page) { R.page = idx; renderBottomHud(); preloadAhead(); saveProgress(); }
          }
        }
      }, { root: root, rootMargin: "-40% 0px -55% 0px" });
      $$(".reader-page", canvas).forEach((el) => obs.observe(el));
      R.observer = obs;
      if (!R.restored && R.page > 0) {
        R.restored = true;
        setTimeout(() => {
          const el = $(`.reader-page[data-index="${R.page}"]`, canvas);
          if (el) el.scrollIntoView({ block: "start" });
        }, 150);
      } else { root.scrollTop = 0; }
    } else if (settings.readingMode === "single_page") {
      const p = pages[R.page];
      if (p) canvas.append(pageImg(p, true));
    } else {
      const sp = R.spreads[activeSpreadIdx()] || [];
      const ordered = settings.readingDirection === "rtl" && sp.length === 2 ? [sp[1], sp[0]] : sp;
      canvas.append(h("div", { class: "spread" }, ordered.map((p) => h("div", {}, pageImg(p, true)))));
    }

    // End-of-chapter card
    if (settings.readingMode === "long_strip" || R.page >= pages.length - 1) {
      const card = h("div", { class: "end-card" },
        h("div", { class: "mono muted", style: "font-size:10px;letter-spacing:.14em;text-transform:uppercase" }, "Finished Reading"),
        h("h3", { style: "font-family:var(--display);margin:8px 0 16px" }, (data.chapter && data.chapter.chapterLabel) || chapterId),
        h("div", { class: "row", style: "justify-content:center" },
          data.prevChapter ? h("button", { class: "btn ghost", onclick: () => goChapter(data.prevChapter) }, icon("chevL", 14), data.prevChapter.chapterLabel) : null,
          data.nextChapter
            ? h("button", { class: "btn primary", onclick: () => goChapter(data.nextChapter) }, "Next: " + data.nextChapter.chapterLabel, icon("chevR", 14))
            : h("a", { class: "btn primary", href: detailHref }, "Back to Series")));
      card.addEventListener("click", (e) => e.stopPropagation());
      canvas.append(card);
    }
    preloadAhead();
  }

  function jumpTo(idx) {
    const clamped = Math.min(Math.max(0, idx), pages.length - 1);
    R.page = clamped;
    if (settings.readingMode === "long_strip") {
      const el = $(`.reader-page[data-index="${clamped}"]`, canvas);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      renderCanvas();
      root.scrollTop = 0;
    }
    renderBottomHud(); renderTopHud(); saveProgress();
  }

  function stepPage(delta) {
    if (!pages.length) return;
    if (settings.readingMode === "double_page") {
      const nextSp = activeSpreadIdx() + delta;
      if (nextSp < 0) { if (data.prevChapter) goChapter(data.prevChapter); return; }
      if (nextSp >= R.spreads.length) { if (data.nextChapter) goChapter(data.nextChapter); else toast("End of chapter reached"); return; }
      R.page = R.spreads[nextSp][0].index;
      renderCanvas(); root.scrollTop = 0;
      renderBottomHud(); saveProgress();
      return;
    }
    const next = R.page + delta;
    if (next < 0) { if (data.prevChapter) goChapter(data.prevChapter); return; }
    if (next >= pages.length) { if (data.nextChapter) goChapter(data.nextChapter); else toast("You've reached the latest page"); return; }
    jumpTo(next);
  }

  function renderTopHud() {
    topHud.innerHTML = "";
    const chSel = h("select", { onchange: (e) => {
      const ch = (data.allChapters || []).find((c) => c.externalId === e.target.value);
      if (ch) goChapter(ch);
    } }, (data.allChapters || []).map((c) => h("option", { value: c.externalId, selected: c.externalId === chapterId ? "" : null },
      c.chapterLabel + (c.title && c.title !== c.chapterLabel ? " — " + c.title.slice(0, 26) : ""))));
    topHud.append(
      h("a", { class: "hud-btn", href: detailHref, title: "Back to Series (Esc)" }, icon("back", 15)),
      h("div", { style: "min-width:0" },
        h("div", { class: "row", style: "gap:7px" },
          h("a", { class: "title-link", href: detailHref }, (data.manga && data.manga.title) || slug),
          srcBadge(sourceId),
          h("span", { class: "pill " + (data.mode === "live" ? "live" : "warn"), style: "font-size:9px" }, data.mode)),
        h("div", { class: "mono", style: "font-size:10px;margin-top:2px" },
          ((data.chapter && data.chapter.chapterLabel) || chapterId) + (R.lastSaved ? `  ·  saved ${R.lastSaved}` : ""))),
      h("span", { class: "spacer" }),
      h("button", { class: "hud-btn", disabled: !data.prevChapter, title: "Previous Chapter ([)", onclick: () => goChapter(data.prevChapter) }, icon("chevL", 15)),
      chSel,
      h("button", { class: "hud-btn", disabled: !data.nextChapter, title: "Next Chapter (])", onclick: () => goChapter(data.nextChapter) }, icon("chevR", 15)),
      h("span", { class: "mono", style: "font-size:12px;font-weight:700;min-width:64px;text-align:center" }, `${String(R.page + 1).padStart(2, "0")} / ${String(pages.length).padStart(2, "0")}`),
      h("button", { class: "hud-btn" + (R.pinned ? " on" : ""), title: R.pinned ? "Unpin HUD" : "Pin HUD open", onclick: (e) => { R.pinned = !R.pinned; e.currentTarget.classList.toggle("on", R.pinned); bumpHud(); } }, icon("pin", 14)),
      h("button", { class: "hud-btn", title: "Keyboard shortcuts (?)", onclick: toggleHelp }, icon("keyboard", 14)),
      h("button", { class: "hud-btn", title: "Fullscreen (F)", onclick: () => {
        if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen();
      } }, icon("maximize", 14)),
      h("button", { class: "hud-btn" + (R.drawer ? " on" : ""), title: "Reader settings (O)", onclick: () => { R.drawer = !R.drawer; drawer.classList.toggle("open", R.drawer); setHud(true); } }, icon("settings", 14)));
  }

  function renderBottomHud() {
    bottomHud.innerHTML = "";
    const range = h("input", {
      type: "range", class: "slider" + (settings.readingDirection === "rtl" && settings.readingMode !== "long_strip" ? " flip" : ""),
      min: 0, max: Math.max(0, pages.length - 1), value: R.page,
      oninput: (e) => jumpTo(+e.target.value),
    });
    bottomHud.append(
      h("button", { class: "hud-btn", disabled: !data.prevChapter, onclick: () => goChapter(data.prevChapter) }, icon("chevL", 14), "Prev"),
      h("span", { class: "mono", style: "width:34px;text-align:right;font-size:12px" }, String(R.page + 1)),
      range,
      h("span", { class: "mono", style: "width:34px;font-size:12px" }, String(pages.length)),
      h("button", { class: "hud-btn", disabled: !data.nextChapter, onclick: () => goChapter(data.nextChapter) }, "Next", icon("chevR", 14)));
  }

  function renderDrawer() {
    drawer.innerHTML = "";
    const optRow = (label, options, get, set) => h("div", { class: "group" },
      h("label", { class: "gl" }, label),
      h("div", { class: "btn-row" }, options.map(([v, l]) => h("button", {
        class: "opt" + (get() === v ? " on" : ""), onclick: (e) => {
          set(v);
          $$(".opt", e.currentTarget.parentElement).forEach((b) => b.classList.remove("on"));
          e.currentTarget.classList.add("on");
        },
      }, l))));
    const sliderGroup = (label, key, min, max, step, fmt) => {
      const val = h("span", { class: "mono small" }, fmt(settings[key]));
      return h("div", { class: "group" },
        h("div", { class: "row", style: "justify-content:space-between" }, h("label", { class: "gl", style: "margin:0" }, label), val),
        h("input", { type: "range", class: "slider", min, max, step, value: settings[key], style: "margin-top:8px",
          oninput: (e) => { val.textContent = fmt(+e.target.value); settings[key] = +e.target.value; renderCanvas(); },
          onchange: (e) => saveSetting(key, +e.target.value) }));
    };
    drawer.append(
      h("div", { class: "row", style: "justify-content:space-between" },
        h("h3", {}, icon("settings", 14), "Reader Settings"),
        h("button", { class: "hud-btn", onclick: () => { R.drawer = false; drawer.classList.remove("open"); } }, icon("x", 14))),
      optRow("Reading Mode (M)", [["long_strip", "Strip"], ["single_page", "Single"], ["double_page", "Spread"]],
        () => settings.readingMode, (v) => { settings.readingMode = v; saveSetting("readingMode", v); renderCanvas(); }),
      settings.readingMode !== "long_strip" ? optRow("Direction (R)", [["rtl", "RTL (Manga)"], ["ltr", "LTR"]],
        () => settings.readingDirection, (v) => { settings.readingDirection = v; saveSetting("readingDirection", v); renderCanvas(); renderBottomHud(); }) : null,
      optRow("Page Scaling (V)", [["fit_width", "Width"], ["fit_height", "Height"], ["original", "Original"]],
        () => settings.fitMode, (v) => { settings.fitMode = v; saveSetting("fitMode", v); renderCanvas(); }),
      sliderGroup("Container Width", "maxWidthPx", 640, 1600, 40, (v) => v + "px"),
      sliderGroup("Zoom Scale", "zoomPercent", 60, 160, 5, (v) => v + "%"),
      settings.readingMode === "long_strip" ? sliderGroup("Page Gap", "pageGapPx", 0, 32, 2, (v) => (v === 0 ? "Seamless" : v + "px")) : null,
      sliderGroup("Brightness", "brightness", 50, 120, 5, (v) => v + "%"),
      sliderGroup("Preload Ahead", "preloadCount", 1, 10, 1, (v) => String(v)),
      h("div", { class: "group" },
        [["doublePageOffset", "Offset cover in spread"], ["warmTint", "Warm paper tint"], ["autoHideHud", "Auto-hide HUD"], ["showPageNumberBadge", "Corner page pill"]].map(([key, label]) =>
          h("label", { class: "toggle-row" }, label, h("input", { type: "checkbox", class: "sw", checked: !!settings[key], onchange: (e) => {
            settings[key] = e.target.checked; saveSetting(key, e.target.checked);
            if (key === "doublePageOffset") { buildSpreads(); renderCanvas(); }
            applyFilter();
          } })))),
      h("button", { class: "btn ghost", style: "width:100%;margin-top:18px", onclick: () => {
        location.hash = `#/read/${sourceId}/${encodeURIComponent(slug)}/${encodeURIComponent(chapterId)}?r=1`;
      } }, icon("refresh", 14), "Reload Chapter Images"));
  }

  function toggleHelp() {
    const existing = $("#modal-root .overlay");
    if (existing) { existing.remove(); return; }
    const overlay = h("div", { class: "overlay", style: "z-index:95" });
    overlay.addEventListener("mousedown", (e) => { if (e.target === overlay) overlay.remove(); });
    overlay.append(h("div", { class: "modal-card", style: "max-width:440px" },
      h("div", { class: "mhead" }, h("b", { style: "font-family:var(--display)" }, "Desktop Shortcuts"),
        h("button", { class: "btn ghost sm icon", onclick: () => overlay.remove() }, icon("x", 14))),
      h("div", { class: "mbody", style: "padding:6px 18px 14px" },
        [["← / →  or  A / D", "Previous / next page (honors RTL/LTR)"],
         ["Space / Shift+Space", "Scroll down / up or page turn"],
         ["[  /  ]", "Previous / next chapter"],
         ["M", "Cycle Long Strip / Single / Spread"],
         ["R", "Toggle RTL ↔ LTR"],
         ["V", "Cycle Fit Width / Height / Original"],
         ["H or center click", "Show / hide HUD"],
         ["O", "Reader settings drawer"],
         ["F", "Fullscreen cinema mode"],
         ["?", "This shortcut guide"],
         ["Esc", "Close panel / back to series"]].map(([k, d]) =>
          h("div", { class: "row", style: "justify-content:space-between;padding:7px 0;border-bottom:1px solid #1d2129;font-size:12px" },
            h("span", { class: "muted" }, d), h("kbd", { style: "color:var(--accent-hover)" }, k))))));
    $("#modal-root").append(overlay);
  }

  // Canvas click zones
  canvas.addEventListener("click", (e) => {
    if (R.drawer) { R.drawer = false; drawer.classList.remove("open"); return; }
    if (settings.readingMode === "long_strip") { setHud(!R.hud); return; }
    const x = e.clientX / window.innerWidth;
    const rtl = settings.readingDirection === "rtl";
    if (x < 0.3) stepPage(rtl ? 1 : -1);
    else if (x > 0.7) stepPage(rtl ? -1 : 1);
    else setHud(!R.hud);
  });

  // Keyboard engine
  function onKey(e) {
    const tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "select" || tag === "textarea") return;
    const rtl = settings.readingDirection === "rtl";
    const key = e.key;
    if (key === "Escape") { e.preventDefault(); location.hash = detailHref; return; }
    if (key === "?") { e.preventDefault(); toggleHelp(); return; }
    const k = key.toLowerCase();
    if (k === "o") { e.preventDefault(); R.drawer = !R.drawer; drawer.classList.toggle("open", R.drawer); setHud(true); return; }
    if (k === "h") { e.preventDefault(); setHud(!R.hud); return; }
    if (k === "f") { e.preventDefault(); document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); return; }
    if (key === "[") { e.preventDefault(); if (data.prevChapter) goChapter(data.prevChapter); return; }
    if (key === "]") { e.preventDefault(); if (data.nextChapter) goChapter(data.nextChapter); return; }
    if (k === "m") {
      e.preventDefault();
      const order = ["long_strip", "single_page", "double_page"];
      const next = order[(order.indexOf(settings.readingMode) + 1) % order.length];
      settings.readingMode = next; saveSetting("readingMode", next);
      toast("Mode: " + (next === "long_strip" ? "Long Strip" : next === "single_page" ? "Single Page" : "Double Spread"));
      renderCanvas(); renderDrawer(); return;
    }
    if (k === "r") {
      e.preventDefault();
      settings.readingDirection = rtl ? "ltr" : "rtl"; saveSetting("readingDirection", settings.readingDirection);
      toast("Direction: " + (rtl ? "Left → Right" : "Right → Left (Manga)"));
      renderCanvas(); renderBottomHud(); return;
    }
    if (k === "v") {
      e.preventDefault();
      const order = ["fit_width", "fit_height", "original"];
      const next = order[(order.indexOf(settings.fitMode) + 1) % order.length];
      settings.fitMode = next; saveSetting("fitMode", next);
      toast("Fit: " + (next === "fit_width" ? "Fit Width" : next === "fit_height" ? "Fit Height" : "Original"));
      renderCanvas(); return;
    }
    if (key === "ArrowRight" || k === "d") { e.preventDefault(); stepPage(settings.readingMode === "long_strip" ? 1 : rtl ? -1 : 1); return; }
    if (key === "ArrowLeft" || k === "a") { e.preventDefault(); stepPage(settings.readingMode === "long_strip" ? -1 : rtl ? 1 : -1); return; }
    if (key === " " && settings.readingMode !== "long_strip") { e.preventDefault(); stepPage(e.shiftKey ? -1 : 1); }
  }
  document.addEventListener("keydown", onKey);

  // Scroll tracking for strip mode
  function onScroll() {
    const max = Math.max(1, root.scrollHeight - root.clientHeight);
    R.scrollRatio = Math.min(1, Math.max(0, root.scrollTop / max));
  }
  root.addEventListener("scroll", onScroll, { passive: true });
  root.addEventListener("mousemove", bumpHud);

  readerCleanup = () => {
    document.removeEventListener("keydown", onKey);
    if (R.observer) R.observer.disconnect();
    clearTimeout(R.saveTimer); clearTimeout(R.hideTimer);
    saveProgress(true);
  };

  renderTopHud(); renderBottomHud(); renderDrawer(); renderCanvas();
  bumpHud();
  saveProgress(true);
}

/* ============================ Boot ============================ */

window.addEventListener("hashchange", navigate);
document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    if (paletteState) closePalette(); else openPalette();
  } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
    e.preventDefault();
    shell.collapsed = !shell.collapsed;
    localStorage.setItem("kd-sb", shell.collapsed ? "1" : "0");
    renderSidebar();
  }
});

renderSidebar();
renderTopbar();
navigate();
refreshShellMeta();
