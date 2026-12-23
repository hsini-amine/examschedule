/* ExamSchedule AI — application monopage */
"use strict";

/* ============================================================ Utilitaires */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nf = (v, d = 0) => (v == null || isNaN(v) ? "—" : Number(v).toLocaleString("fr-FR", { maximumFractionDigits: d, minimumFractionDigits: 0 }));
const pct = (v) => `${nf(v * 100, v > 0.99 && v < 1 ? 1 : 0)} %`;

const GROUP_COLORS = ["#2f5bea", "#7c4ddb", "#0e9f8e", "#e8870e", "#d6457a", "#0891b2", "#65a30d", "#9333ea"];
const C = { royal: "#2f5bea", green: "#12a150", orange: "#e8870e", red: "#dc3545", grey: "#b7bfd1", navy: "#1d3270", violet: "#7c4ddb" };
const METHOD_COLORS = { "Planning aléatoire": "#c3c9d8", "Recherche aléatoire": "#8f9ab5", "Glouton": C.orange, "Algorithme génétique": C.royal };
const DIFF_LABEL = { 1: "Facile", 2: "Moyen", 3: "Difficile" };

const S = { dataset: null, settings: null, result: null, activity: [], job: { state: "idle" }, days: [], slots: [], constraints: {}, weights: {} };
const UI = {
  subjects: { q: "", group: "", diff: "", sort: "id", dir: 1 },
  schedule: { version: "final", group: "", day: "", room: "", q: "" },
  constraintsVersion: "final",
  genParams: null,
};

async function api(path, body) {
  const opt = body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  let res;
  try { res = await fetch(path, opt); } catch (e) {
    throw { errors: ["Impossible de joindre le serveur. Vérifiez que « python app.py » est toujours lancé."] };
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw { errors: data.errors || [data.error || `Erreur ${res.status}`] };
  return data;
}

function toast(type, title, msg = "", ms = 4200) {
  const ic = { success: "check", error: "x", info: "info" }[type];
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.innerHTML = `<div class="ti">${icon(ic)}</div><div><b>${esc(title)}</b>${msg ? `<span>${esc(msg)}</span>` : ""}</div>`;
  $("#toasts").appendChild(el);
  setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 260); }, ms);
}

function timeAgo(iso) {
  if (!iso) return "";
  const d = new Date(iso), s = (Date.now() - d) / 1000;
  if (s < 60) return "à l'instant";
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`;
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) + " à " + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}
const fullDate = (iso) => new Date(iso).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" });

const groupIndex = (gid) => Math.max(0, S.dataset.groups.findIndex((g) => g.id === gid));
const groupColor = (gid) => GROUP_COLORS[groupIndex(gid) % GROUP_COLORS.length];
const groupById = (gid) => S.dataset.groups.find((g) => g.id === gid);
const shortGroup = (name) => String(name).split(" ")[0];
const stars = (n) => `<span class="stars" title="${DIFF_LABEL[n] || ""}">${"★".repeat(n)}<span class="off">${"★".repeat(Math.max(0, 3 - n))}</span></span>`;
const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "A";

const isStale = () => S.result && S.result.dataset && JSON.stringify(S.result.dataset) !== JSON.stringify(S.dataset);

/* Illustrations des pages vides */
const ILL = {
  calendar: `<svg class="ill" viewBox="0 0 140 110" fill="none"><rect x="20" y="18" width="100" height="78" rx="10" fill="#eef2fe"/><rect x="20" y="18" width="100" height="20" rx="10" fill="#dde5fd"/><rect x="20" y="30" width="100" height="8" fill="#dde5fd"/><circle cx="42" cy="12" r="0"/><rect x="40" y="10" width="6" height="16" rx="3" fill="#2f5bea"/><rect x="94" y="10" width="6" height="16" rx="3" fill="#2f5bea"/><rect x="32" y="48" width="22" height="14" rx="4" fill="#fff"/><rect x="59" y="48" width="22" height="14" rx="4" fill="#2f5bea" opacity=".85"/><rect x="86" y="48" width="22" height="14" rx="4" fill="#fff"/><rect x="32" y="68" width="22" height="14" rx="4" fill="#fff"/><rect x="59" y="68" width="22" height="14" rx="4" fill="#fff"/><rect x="86" y="68" width="22" height="14" rx="4" fill="#7c4ddb" opacity=".7"/><circle cx="114" cy="88" r="14" fill="#fff" stroke="#2f5bea" stroke-width="3"/><path d="m108 88 4 4 8-8" stroke="#2f5bea" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  chart: `<svg class="ill" viewBox="0 0 140 110" fill="none"><rect x="18" y="14" width="104" height="82" rx="10" fill="#eef2fe"/><rect x="34" y="58" width="12" height="26" rx="3" fill="#dde5fd"/><rect x="54" y="44" width="12" height="40" rx="3" fill="#b8c8fb"/><rect x="74" y="52" width="12" height="32" rx="3" fill="#dde5fd"/><rect x="94" y="32" width="12" height="52" rx="3" fill="#2f5bea"/><path d="M34 40 58 30l20 8 26-16" stroke="#7c4ddb" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  search: `<svg class="ill" viewBox="0 0 140 110" fill="none"><rect x="22" y="20" width="80" height="70" rx="10" fill="#eef2fe"/><rect x="34" y="36" width="50" height="6" rx="3" fill="#dde5fd"/><rect x="34" y="50" width="40" height="6" rx="3" fill="#dde5fd"/><rect x="34" y="64" width="46" height="6" rx="3" fill="#dde5fd"/><circle cx="96" cy="70" r="18" fill="#fff" stroke="#2f5bea" stroke-width="4"/><path d="m109 83 12 12" stroke="#2f5bea" stroke-width="5" stroke-linecap="round"/></svg>`,
  shield: `<svg class="ill" viewBox="0 0 140 110" fill="none"><path d="M70 12 106 26v28c0 24-16 38-36 46-20-8-36-22-36-46V26z" fill="#eef2fe"/><path d="M70 24 96 34v20c0 17-11 27-26 33-15-6-26-16-26-33V34z" fill="#dde5fd"/><path d="m58 56 8 8 16-16" stroke="#2f5bea" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
};
function emptyState(ill, title, text, actionHTML = "") {
  return `<div class="empty-state">${ILL[ill]}<h3>${esc(title)}</h3><p>${esc(text)}</p>${actionHTML}</div>`;
}
const goGenerate = `<a class="btn btn-primary" href="#/generation">${icon("sparkles")}Générer un planning</a>`;

/* ============================================================ Modales */
function openModal({ title, sub = "", body, confirm = "Enregistrer", danger = false, size = "", onConfirm, hideCancel = false }) {
  const ov = document.createElement("div");
  ov.className = "overlay";
  ov.innerHTML = `<div class="modal ${size}" role="dialog" aria-modal="true">
    <div class="modal-head"><div><h3>${esc(title)}</h3>${sub ? `<p>${esc(sub)}</p>` : ""}</div>
      <button class="icon-btn" data-close aria-label="Fermer">${icon("x")}</button></div>
    <form class="modal-body" novalidate><div class="form-error" hidden></div>${body}<button type="submit" hidden></button></form>
    <div class="modal-foot">${hideCancel ? "" : `<button class="btn" data-close>Annuler</button>`}
      <button class="btn ${danger ? "btn-danger" : "btn-primary"}" data-ok>${esc(confirm)}</button></div></div>`;
  document.body.appendChild(ov);
  const form = $("form", ov), err = $(".form-error", ov), ok = $("[data-ok]", ov);
  const close = () => { ov.style.animation = "fade .15s reverse forwards"; setTimeout(() => ov.remove(), 140); document.removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  $$("[data-close]", ov).forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); close(); }));
  ov.addEventListener("mousedown", (e) => { if (e.target === ov) close(); });
  const submit = async (e) => {
    e && e.preventDefault();
    ok.disabled = true;
    const label = ok.textContent;
    ok.innerHTML = `<span class="step active" style="display:inline-flex"><span class="ic" style="width:14px;height:14px;border-color:#fff;border-top-color:transparent"></span></span>${esc(label)}`;
    try {
      const r = await onConfirm(form);
      if (r && r.errors) { showErr(r.errors); return; }
      close();
    } catch (ex) { showErr(ex.errors || [String(ex.message || ex)]); }
    finally { ok.disabled = false; ok.textContent = label; }
  };
  const showErr = (list) => { err.hidden = false; err.innerHTML = list.length > 1 ? `<ul>${list.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : esc(list[0]); };
  form.addEventListener("submit", submit);
  ok.addEventListener("click", submit);
  setTimeout(() => { const f = $("input:not([type=radio]), select", form); f && f.focus(); }, 60);
  return ov;
}

function confirmDialog({ title, text, confirm = "Supprimer", onConfirm }) {
  openModal({ title: "", size: "sm", confirm, danger: true,
    body: `<div><div class="danger-ic">${icon("alert")}</div><h3 style="font-size:17px">${esc(title)}</h3><p class="muted" style="margin:6px 0 0;color:var(--text-2)">${esc(text)}</p></div>`,
    onConfirm });
}

/* ============================================================ Navigation */
const ROUTES = [
  { id: "dashboard", label: "Dashboard", icon: "dashboard", section: "Pilotage" },
  { id: "matieres", label: "Gestion des matières", icon: "book", section: "Données" },
  { id: "groupes", label: "Gestion des groupes", icon: "users", section: "Données" },
  { id: "salles", label: "Gestion des salles", icon: "building", section: "Données" },
  { id: "generation", label: "Génération du planning", icon: "sparkles", section: "Planification" },
  { id: "emploi-du-temps", label: "Emploi du temps", icon: "calendar", section: "Planification" },
  { id: "analyse", label: "Analyse et statistiques", icon: "chart", section: "Résultats" },
  { id: "contraintes", label: "Vérification des contraintes", icon: "shield", section: "Résultats" },
  { id: "parametres", label: "Paramètres", icon: "settings", section: "Système" },
];
const PAGES = {};

function renderNav() {
  let html = "", sec = "";
  for (const r of ROUTES) {
    if (r.section !== sec) { sec = r.section; html += `<div class="nav-label">${sec}</div>`; }
    html += `<a href="#/${r.id}" data-route="${r.id}" title="${esc(r.label)}">${icon(r.icon)}<span class="hide-collapsed">${esc(r.label)}</span>${r.id === "generation" ? `<span class="badge-dot hide-collapsed" hidden></span>` : ""}</a>`;
  }
  $("#nav").innerHTML = html;
}

function renderProfile() {
  const s = S.settings;
  $("#profile").innerHTML = `<div class="avatar">${esc(initials(s.admin_name))}</div>
    <div class="hide-collapsed" style="min-width:0"><div class="profile-name">${esc(s.admin_name)}</div><div class="profile-role">${esc(s.admin_role)}</div></div>`;
}

function updateStatus() {
  const pill = $("#statusPill");
  const dot = $("#nav [data-route=generation] .badge-dot");
  if (S.job.state === "running") {
    pill.className = "status-pill run";
    pill.querySelector(".txt").textContent = "Optimisation en cours…";
    if (dot) dot.hidden = false;
  } else {
    if (dot) dot.hidden = true;
    if (S.result) {
      const h = S.result.final.report.hard;
      pill.className = h === 0 ? "status-pill ok" : "status-pill";
      pill.querySelector(".txt").textContent = h === 0 ? "Planning valide" : `${h} violation(s) stricte(s)`;
    } else {
      pill.className = "status-pill";
      pill.querySelector(".txt").textContent = "Aucun planning";
    }
  }
}

function route() {
  const id = (location.hash.replace(/^#\/?/, "") || "dashboard").split("?")[0];
  const r = ROUTES.find((x) => x.id === id) || ROUTES[0];
  $$("#nav a").forEach((a) => a.classList.toggle("active", a.dataset.route === r.id));
  $("#crumbs").innerHTML = `<span>${esc(r.section)}</span>${icon("chevronRight").replace("<svg", '<svg style="width:14px;height:14px"')}<strong>${esc(r.label)}</strong>`;
  document.title = `${r.label} · ExamSchedule AI`;
  document.body.classList.remove("nav-open");
  Charts.hideTip();
  const view = $("#view");
  view.innerHTML = `<div class="page" id="page"></div>`;
  PAGES[r.id]($("#page"));
  hydrateIcons(view);
  window.scrollTo({ top: 0 });
}

function rerender() { route(); }

/* ============================================================ Petits blocs */
function statCard({ label, value, iconName, tone = "", foot = "" }) {
  return `<div class="card stat"><div class="stat-top"><span class="stat-label">${esc(label)}</span><span class="stat-icon ${tone}">${icon(iconName)}</span></div>
    <div class="stat-value">${value}</div><div class="stat-foot">${foot}</div></div>`;
}
function pageHead(title, sub, actions = "") {
  return `<div class="page-head"><div><h1>${esc(title)}</h1><p>${esc(sub)}</p></div><div class="page-actions no-print">${actions}</div></div>`;
}
function staleBanner() {
  return isStale() ? `<div class="banner warn">${icon("alert")}<div><b>Les données ont changé depuis le dernier planning.</b> Les résultats affichés correspondent à l'ancien jeu de données.</div><a class="btn btn-sm" href="#/generation">Régénérer</a></div>` : "";
}
function versionData(v) {
  const r = S.result;
  return v === "initial" ? r.initial : v === "greedy" ? r.greedy : r.final;
}
const VERSION_LABEL = { final: "Optimisé (AG)", initial: "Initial (aléatoire)", greedy: "Glouton" };

/* ============================================================ Dashboard */
PAGES.dashboard = (el) => {
  const r = S.result, ds = S.dataset;
  const hour = new Date().getHours();
  const hello = hour < 18 ? "Bonjour" : "Bonsoir";
  const today = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const hard = r ? r.final.report.hard : null;
  const health = [
    { k: "Données", v: `${ds.subjects.length} matières`, c: C.green },
    { k: "Dernier planning", v: r ? timeAgo(r.generated_at) : "Aucun", c: r ? C.green : "#9fb0e6" },
    { k: "Contraintes strictes", v: r ? (hard === 0 ? "Toutes respectées" : `${hard} violation(s)`) : "—", c: r ? (hard === 0 ? C.green : C.red) : "#9fb0e6" },
    { k: "Moteur", v: S.job.state === "running" ? "En calcul" : "Disponible", c: S.job.state === "running" ? "#7f9bff" : C.green },
  ];
  const examsPlanned = r ? r.final.schedule.length : 0;
  const conflicts = r ? r.final.report.hard + r.final.report.conflicts : null;

  el.innerHTML = `
  <div class="welcome">
    <div style="position:relative;z-index:1"><h1>${hello}, ${esc(S.settings.admin_name)}</h1>
      <p>${esc(today.charAt(0).toUpperCase() + today.slice(1))} · ${esc(S.settings.university)}. ${r ? "Voici l'état de la session d'examens et de la dernière optimisation." : "Aucun planning n'a encore été généré : lancez une optimisation pour commencer."}</p></div>
    <div class="health">${health.map((h) => `<div class="health-item"><div class="k">${h.k}</div><div class="v"><span class="dot" style="background:${h.c}"></span>${esc(h.v)}</div></div>`).join("")}</div>
  </div>
  ${staleBanner()}
  <div class="grid g-6">
    ${statCard({ label: "Matières", value: ds.subjects.length, iconName: "book", foot: `${ds.subjects.filter((s) => s.difficulte >= 3).length} difficiles` })}
    ${statCard({ label: "Groupes", value: ds.groups.length, iconName: "users", foot: `${nf(ds.groups.reduce((a, g) => a + g.effectif, 0))} étudiants` })}
    ${statCard({ label: "Salles", value: ds.rooms.length, iconName: "building", foot: `${nf(ds.rooms.reduce((a, g) => a + g.capacite, 0))} places au total` })}
    ${statCard({ label: "Examens planifiés", value: examsPlanned, iconName: "calendar", foot: `sur ${S.days.length * S.slots.length} créneaux disponibles` })}
    ${statCard({ label: "Coût de la dernière optimisation", value: r ? nf(r.final.report.cost) : "—", iconName: "target", tone: r ? "green" : "",
      foot: r ? `<span class="delta up">−${pct(1 - r.final.report.cost / Math.max(r.initial.report.cost, 1))}</span> vs initial (${nf(r.initial.report.cost)})` : "Aucune optimisation" })}
    ${statCard({ label: "Conflits détectés", value: r ? conflicts : "—", iconName: "alert", tone: r ? (conflicts === 0 ? "green" : "orange") : "",
      foot: r ? `${r.final.report.hard} strict(s) · ${r.final.report.conflicts} consécutif(s)` : "—" })}
  </div>
  <div class="grid g-2 mt">
    <div class="card"><div class="card-head"><div><h3>Répartition des examens par jour</h3><div class="sub">Planning optimisé comparé au planning initial</div></div></div><div class="card-body"><div id="chDays"></div></div></div>
    <div class="card"><div class="card-head"><div><h3>Répartition par groupe</h3><div class="sub">Nombre d'examens et effectif de chaque groupe</div></div></div><div class="card-body"><div id="chGroups"></div></div></div>
  </div>
  <div class="grid g-2 mt">
    <div class="card"><div class="card-head"><div><h3>Utilisation des salles</h3><div class="sub">Part des ${S.days.length * S.slots.length} créneaux occupés et remplissage moyen</div></div></div><div class="card-body"><div id="chRooms"></div></div></div>
    <div class="card"><div class="card-head"><div><h3>Évolution de l'optimisation</h3><div class="sub">Coût F par génération (échelle logarithmique)</div></div>${r ? `<a class="btn btn-sm btn-ghost" href="#/analyse">Détails ${icon("arrowRight")}</a>` : ""}</div><div class="card-body"><div id="chConv"></div></div></div>
  </div>
  <div class="grid g-21 mt">
    <div class="card"><div class="card-head"><div><h3>Dernier planning généré</h3><div class="sub">${r ? `Généré ${timeAgo(r.generated_at)} · graine ${r.params.seed} · ${r.ga.generations} générations` : "Aucun planning"}</div></div>${r ? `<a class="btn btn-sm" href="#/emploi-du-temps">${icon("calendar")}Ouvrir le calendrier</a>` : ""}</div>
      <div class="card-body" id="lastPlan"></div></div>
    <div class="card"><div class="card-head"><div><h3>Dernière activité</h3><div class="sub">Actions récentes sur le système</div></div></div><div class="card-body" style="padding-top:6px;padding-bottom:6px" id="activity"></div></div>
  </div>`;

  // Répartition par groupe (données)
  const gCounts = ds.groups.map((g) => ds.subjects.filter((s) => s.groupe === g.id).length);
  Charts.bar($("#chGroups"), { categories: ds.groups.map((g) => shortGroup(g.nom)), colors: ds.groups.map((g) => groupColor(g.id)),
    series: [{ name: "Examens", color: C.royal, values: gCounts }], height: 240, maxBar: 54,
    tipTitle: (c, i) => `${ds.groups[i].nom} · ${ds.groups[i].effectif} étudiants`, tipFormat: (v) => `${v} examen${v > 1 ? "s" : ""}` });

  if (!r) {
    for (const id of ["#chDays", "#chRooms", "#chConv"]) $(id).innerHTML = emptyState("chart", "Pas encore de données", "Ces indicateurs apparaîtront après la première génération.", "");
    $("#lastPlan").innerHTML = emptyState("calendar", "Aucun planning généré", "Lancez l'algorithme génétique pour produire un emploi du temps optimisé.", goGenerate);
  } else {
    const perDay = (sch) => S.days.map((_, d) => sch.filter((e) => e.day === d).length);
    Charts.bar($("#chDays"), { categories: S.days, height: 240, series: [
      { name: "Optimisé", color: C.royal, values: perDay(r.final.schedule) },
      { name: "Initial", color: "#c3c9d8", values: perDay(r.initial.schedule) }] });
    const T = S.days.length * S.slots.length;
    const roomsUsed = r.rooms.map((rm) => r.final.schedule.filter((e) => e.roomId === rm.id));
    Charts.hbar($("#chRooms"), { categories: r.rooms.map((rm) => `${rm.nom} (${rm.capacite})`), labelW: 130, rowH: 32,
      series: [{ name: "Créneaux occupés (%)", color: C.royal, values: roomsUsed.map((l) => Math.round((l.length / T) * 100)) },
        { name: "Remplissage moyen (%)", color: "#9fb4f7", values: roomsUsed.map((l, i) => l.length ? Math.round((l.reduce((a, e) => a + e.size / e.capacity, 0) / l.length) * 100) : 0) }] });
    Charts.line($("#chConv"), { height: 240, logY: true, series: [
      { name: "Meilleur coût", color: C.royal, values: r.history.best, width: 2.4, area: true },
      { name: "Coût moyen", color: "#b7bfd1", values: r.history.mean, width: 1.6 }] });
    const items = r.final.schedule.slice(0, 6);
    $("#lastPlan").innerHTML = `<div class="mini-sched">${items.map((e) => `<div class="mini-item"><span class="sw" style="background:${groupColor(e.groupId)}"></span>
      <div class="when"><b>${esc(e.dayName)}</b>${e.start}–${e.end}</div>
      <div class="what"><b>${esc(e.subject)}</b><span>${esc(e.group)} · ${esc(e.room)} · ${e.size} étudiants</span></div>
      ${e.violations.length ? `<span class="badge red">${e.violations.join(" ")}</span>` : `<span class="badge green"><span class="d"></span>OK</span>`}</div>`).join("")}</div>
      <div class="muted" style="font-size:12.5px;margin-top:10px">${r.final.schedule.length - items.length > 0 ? `+ ${r.final.schedule.length - items.length} autres examens dans le calendrier` : ""}</div>`;
  }
  renderActivity($("#activity"), 7);
};

function renderActivity(el, n) {
  const list = S.activity.slice(0, n);
  if (!list.length) { el.innerHTML = `<div class="empty-state" style="padding:28px 8px"><p style="margin:0">Aucune activité pour le moment.</p></div>`; return; }
  const ic = { success: "check", error: "x", run: "play", data: "database" };
  el.innerHTML = `<ul class="activity">${list.map((a) => `<li><span class="act-icon ${a.kind}">${icon(ic[a.kind] || "info")}</span>
    <div><div class="act-text">${esc(a.text)}</div><div class="act-time">${timeAgo(a.at)}</div></div></li>`).join("")}</ul>`;
}

/* ============================================================ Persistance du jeu de données */
async function saveDataset(next, message) {
  const res = await api("/api/dataset", { ...next, message });
  S.dataset = res.dataset;
  const st = await api("/api/state");
  S.activity = st.activity;
  return res;
}

/* ============================================================ Matières */
PAGES.matieres = (el) => {
  const ds = S.dataset;
  el.innerHTML = `${pageHead("Gestion des matières", "Examens à planifier : groupe concerné, effectif, durée et difficulté.",
    `<button class="btn btn-primary" id="addSubject">${icon("plus")}Ajouter une matière</button>`)}
  ${staleBanner()}
  <div class="card">
    <div class="toolbar">
      <div class="search">${icon("search")}<input class="input" id="sq" placeholder="Rechercher une matière ou un code…" value="${esc(UI.subjects.q)}"></div>
      <select class="select" id="sg"><option value="">Tous les groupes</option>${ds.groups.map((g) => `<option value="${g.id}" ${UI.subjects.group === g.id ? "selected" : ""}>${esc(g.nom)}</option>`).join("")}</select>
      <select class="select" id="sd"><option value="">Toutes difficultés</option>${[1, 2, 3].map((d) => `<option value="${d}" ${UI.subjects.diff == d ? "selected" : ""}>${DIFF_LABEL[d]}</option>`).join("")}</select>
    </div>
    <div class="table-wrap"><table class="table"><thead><tr id="thead"></tr></thead><tbody id="tbody"></tbody></table></div>
    <div class="table-foot" id="tfoot"></div>
  </div>`;

  const cols = [["id", "Code"], ["nom", "Matière"], ["groupe", "Groupe"], ["effectif", "Effectif"], ["duree", "Durée"], ["difficulte", "Difficulté"], [null, "Compatibilité"], [null, ""]];
  const draw = () => {
    const f = UI.subjects;
    $("#thead").innerHTML = cols.map(([k, l]) => k ? `<th class="th-sort" data-k="${k}">${l}<span class="arr">${f.sort === k ? (f.dir > 0 ? "↑" : "↓") : ""}</span></th>` : `<th>${l}</th>`).join("");
    $$("#thead .th-sort").forEach((th) => th.addEventListener("click", () => { f.dir = f.sort === th.dataset.k ? -f.dir : 1; f.sort = th.dataset.k; draw(); }));
    const q = f.q.trim().toLowerCase();
    let rows = ds.subjects.filter((s) => (!q || (s.nom + " " + s.id).toLowerCase().includes(q)) && (!f.group || s.groupe === f.group) && (!f.diff || s.difficulte == f.diff));
    rows.sort((a, b) => (a[f.sort] > b[f.sort] ? 1 : a[f.sort] < b[f.sort] ? -1 : 0) * f.dir);
    if (!rows.length) {
      $("#tbody").innerHTML = `<tr><td colspan="8">${emptyState("search", ds.subjects.length ? "Aucun résultat" : "Aucune matière", ds.subjects.length ? "Aucune matière ne correspond à ces critères. Modifiez la recherche ou les filtres." : "Ajoutez une première matière pour commencer.")}</td></tr>`;
    } else {
      $("#tbody").innerHTML = rows.map((s) => {
        const g = groupById(s.groupe);
        const okRooms = ds.rooms.filter((r) => r.capacite >= s.effectif).length;
        const okSlots = S.slots.filter((sl) => sl.len >= s.duree).map((sl) => sl.id);
        return `<tr><td><span class="code">${esc(s.id)}</span></td><td><b style="font-weight:550">${esc(s.nom)}</b></td>
        <td><span class="group-chip"><span class="sw" style="background:${groupColor(s.groupe)}"></span>${esc(g ? g.nom : s.groupe)}</span></td>
        <td class="num">${s.effectif}</td><td class="num">${Math.floor(s.duree / 60)} h${s.duree % 60 ? String(s.duree % 60).padStart(2, "0") : ""}</td>
        <td style="white-space:nowrap">${stars(s.difficulte)} <span class="sub-cell">${DIFF_LABEL[s.difficulte]}</span></td>
        <td class="sub-cell">${okRooms} salle${okRooms > 1 ? "s" : ""} · créneau${okSlots.length > 1 ? "x" : ""} ${okSlots.join(", ") || "aucun"}</td>
        <td class="actions"><button class="icon-btn" data-edit="${esc(s.id)}" title="Modifier">${icon("edit")}</button><button class="icon-btn danger" data-del="${esc(s.id)}" title="Supprimer">${icon("trash")}</button></td></tr>`;
      }).join("");
    }
    $("#tfoot").textContent = `${rows.length} matière${rows.length > 1 ? "s" : ""} affichée${rows.length > 1 ? "s" : ""} sur ${ds.subjects.length}`;
    $$("[data-edit]").forEach((b) => b.addEventListener("click", () => subjectForm(ds.subjects.find((s) => s.id === b.dataset.edit))));
    $$("[data-del]").forEach((b) => b.addEventListener("click", () => {
      const s = ds.subjects.find((x) => x.id === b.dataset.del);
      confirmDialog({ title: `Supprimer « ${s.nom} » ?`, text: "La matière sera retirée du jeu de données. Le prochain planning ne la contiendra plus.",
        onConfirm: async () => {
          await saveDataset({ ...S.dataset, subjects: S.dataset.subjects.filter((x) => x.id !== s.id) }, `Matière supprimée : ${s.id} ${s.nom}`);
          toast("success", "Matière supprimée", `${s.id} · ${s.nom}`); rerender();
        } });
    }));
  };
  draw();
  $("#sq").addEventListener("input", (e) => { UI.subjects.q = e.target.value; draw(); });
  $("#sg").addEventListener("change", (e) => { UI.subjects.group = e.target.value; draw(); });
  $("#sd").addEventListener("change", (e) => { UI.subjects.diff = e.target.value; draw(); });
  $("#addSubject").addEventListener("click", () => subjectForm(null));
};

function nextId(prefix, list) {
  const n = Math.max(0, ...list.map((x) => parseInt(String(x.id).replace(/\D/g, ""), 10) || 0)) + 1;
  return prefix + String(n).padStart(prefix === "M" ? 2 : 1, "0");
}

function subjectForm(s) {
  const ds = S.dataset, edit = !!s;
  const v = s || { id: nextId("M", ds.subjects), nom: "", groupe: ds.groups[0]?.id, effectif: ds.groups[0]?.effectif || 30, duree: 120, difficulte: 2 };
  openModal({
    title: edit ? "Modifier la matière" : "Nouvelle matière", sub: edit ? `${s.id} · ${s.nom}` : "Ajoutez un examen à planifier.",
    body: `<div class="field-row"><div class="field"><label>Code</label><input class="input" name="id" value="${esc(v.id)}" ${edit ? "readonly" : ""}></div>
      <div class="field"><label>Groupe</label><select class="select" name="groupe">${ds.groups.map((g) => `<option value="${g.id}" ${g.id === v.groupe ? "selected" : ""}>${esc(g.nom)}</option>`).join("")}</select></div></div>
      <div class="field"><label>Nom de la matière</label><input class="input" name="nom" value="${esc(v.nom)}" placeholder="Ex. Recherche opérationnelle"></div>
      <div class="field-row"><div class="field"><label>Effectif</label><input class="input" type="number" min="1" name="effectif" value="${v.effectif}"><span class="hint">Nombre d'étudiants inscrits</span></div>
      <div class="field"><label>Durée (minutes)</label><select class="select" name="duree">${[60, 90, 120, 150, 180].map((d) => `<option ${d == v.duree ? "selected" : ""}>${d}</option>`).join("")}</select><span class="hint">Créneaux : ${S.slots.map((x) => `${x.id} ${x.len} min`).join(" · ")}</span></div></div>
      <div class="field"><label>Difficulté</label><div class="diff-pick">${[1, 2, 3].map((d) => `<label><input type="radio" name="difficulte" value="${d}" ${d == v.difficulte ? "checked" : ""}><span>${"★".repeat(d)} ${DIFF_LABEL[d]}</span></label>`).join("")}</div></div>`,
    confirm: edit ? "Enregistrer" : "Ajouter la matière",
    onConfirm: async (form) => {
      const fd = new FormData(form);
      const item = { id: fd.get("id").trim(), nom: fd.get("nom").trim(), groupe: fd.get("groupe"), effectif: parseInt(fd.get("effectif"), 10),
        duree: parseInt(fd.get("duree"), 10), difficulte: parseInt(fd.get("difficulte"), 10) };
      const errs = [];
      if (!item.id) errs.push("Le code est obligatoire.");
      if (!item.nom) errs.push("Le nom de la matière est obligatoire.");
      if (!(item.effectif > 0)) errs.push("L'effectif doit être un nombre positif.");
      if (!edit && ds.subjects.some((x) => x.id === item.id)) errs.push(`Le code ${item.id} existe déjà.`);
      if (errs.length) return { errors: errs };
      const subjects = edit ? ds.subjects.map((x) => (x.id === s.id ? item : x)) : [...ds.subjects, item];
      await saveDataset({ ...ds, subjects }, `${edit ? "Matière modifiée" : "Matière ajoutée"} : ${item.id} ${item.nom}`);
      toast("success", edit ? "Matière mise à jour" : "Matière ajoutée", `${item.id} · ${item.nom}`);
      rerender();
    },
  });
}

/* ============================================================ Groupes */
PAGES.groupes = (el) => {
  const ds = S.dataset;
  el.innerHTML = `${pageHead("Gestion des groupes", "Promotions d'étudiants et leurs effectifs.", `<button class="btn btn-primary" id="addGroup">${icon("plus")}Ajouter un groupe</button>`)}
  ${staleBanner()}
  <div class="grid g-3" id="cards"></div>`;
  const r = S.result;
  $("#cards").innerHTML = ds.groups.length ? ds.groups.map((g) => {
    const subs = ds.subjects.filter((s) => s.groupe === g.id);
    const hours = subs.reduce((a, s) => a + s.duree, 0) / 60;
    const col = groupColor(g.id);
    const days = r ? new Set(r.final.schedule.filter((e) => e.groupId === g.id).map((e) => e.day)).size : null;
    return `<div class="card entity">
      <div class="entity-head"><div class="entity-title"><div class="entity-mark" style="background:${col}1a;color:${col}">${esc(shortGroup(g.nom))}</div>
        <div><h3>${esc(g.nom)}</h3><span class="code">${esc(g.id)}</span></div></div>
        <div class="entity-actions"><button class="icon-btn" data-edit="${g.id}" title="Modifier">${icon("edit")}</button><button class="icon-btn danger" data-del="${g.id}" title="Supprimer">${icon("trash")}</button></div></div>
      <div class="meta"><div><span class="k">Effectif</span><span class="v">${g.effectif}</span></div><div><span class="k">Examens</span><span class="v">${subs.length}</span></div>
        <div><span class="k">Heures d'épreuves</span><span class="v">${nf(hours, 1)} h</span></div>${days != null ? `<div><span class="k">Jours d'examen</span><span class="v">${days}</span></div>` : ""}</div>
      <div class="chips">${subs.map((s) => `<span class="chip" title="${esc(s.nom)}">${esc(s.nom)}</span>`).join("") || `<span class="muted" style="font-size:12.5px">Aucune matière rattachée</span>`}</div>
    </div>`;
  }).join("") : `<div class="card" style="grid-column:1/-1">${emptyState("search", "Aucun groupe", "Créez un premier groupe d'étudiants.")}</div>`;
  $("#addGroup").addEventListener("click", () => groupForm(null));
  $$("[data-edit]").forEach((b) => b.addEventListener("click", () => groupForm(ds.groups.find((g) => g.id === b.dataset.edit))));
  $$("[data-del]").forEach((b) => b.addEventListener("click", () => {
    const g = ds.groups.find((x) => x.id === b.dataset.del);
    const n = ds.subjects.filter((s) => s.groupe === g.id).length;
    if (n) { toast("error", "Suppression impossible", `${n} matière(s) sont rattachées à ${g.nom}. Réaffectez-les ou supprimez-les d'abord.`, 5500); return; }
    confirmDialog({ title: `Supprimer « ${g.nom} » ?`, text: "Ce groupe sera retiré du jeu de données.",
      onConfirm: async () => { await saveDataset({ ...ds, groups: ds.groups.filter((x) => x.id !== g.id) }, `Groupe supprimé : ${g.nom}`); toast("success", "Groupe supprimé", g.nom); rerender(); } });
  }));
};

function groupForm(g) {
  const ds = S.dataset, edit = !!g;
  const v = g || { id: nextId("G", ds.groups), nom: "", effectif: 30 };
  openModal({
    title: edit ? "Modifier le groupe" : "Nouveau groupe", sub: edit ? g.nom : "Ajoutez une promotion d'étudiants.",
    body: `<div class="field-row"><div class="field"><label>Code</label><input class="input" name="id" value="${esc(v.id)}" ${edit ? "readonly" : ""}></div>
      <div class="field"><label>Effectif</label><input class="input" type="number" min="1" name="effectif" value="${v.effectif}"></div></div>
      <div class="field"><label>Nom du groupe</label><input class="input" name="nom" value="${esc(v.nom)}" placeholder="Ex. M2 Data Science"><span class="hint">Le premier mot sert d'abréviation (ex. « M2 »).</span></div>`,
    confirm: edit ? "Enregistrer" : "Ajouter le groupe",
    onConfirm: async (form) => {
      const fd = new FormData(form);
      const item = { id: fd.get("id").trim(), nom: fd.get("nom").trim(), effectif: parseInt(fd.get("effectif"), 10) };
      const errs = [];
      if (!item.id) errs.push("Le code est obligatoire.");
      if (!item.nom) errs.push("Le nom du groupe est obligatoire.");
      if (!(item.effectif > 0)) errs.push("L'effectif doit être un nombre positif.");
      if (!edit && ds.groups.some((x) => x.id === item.id)) errs.push(`Le code ${item.id} existe déjà.`);
      if (errs.length) return { errors: errs };
      const groups = edit ? ds.groups.map((x) => (x.id === g.id ? item : x)) : [...ds.groups, item];
      await saveDataset({ ...ds, groups }, `${edit ? "Groupe modifié" : "Groupe ajouté"} : ${item.nom}`);
      toast("success", edit ? "Groupe mis à jour" : "Groupe ajouté", item.nom); rerender();
    },
  });
}

/* ============================================================ Salles */
PAGES.salles = (el) => {
  const ds = S.dataset, r = S.result;
  const T = S.days.length * S.slots.length;
  const total = ds.rooms.reduce((a, x) => a + x.capacite, 0);
  const biggest = ds.rooms.reduce((a, x) => (x.capacite > (a?.capacite || 0) ? x : a), null);
  const used = r ? new Set(r.final.schedule.map((e) => e.roomId)).size : null;
  el.innerHTML = `${pageHead("Gestion des salles", "Salles d'examen, capacités et taux d'occupation du dernier planning.", `<button class="btn btn-primary" id="addRoom">${icon("plus")}Ajouter une salle</button>`)}
  ${staleBanner()}
  <div class="grid g-4">
    ${statCard({ label: "Salles disponibles", value: ds.rooms.length, iconName: "building" })}
    ${statCard({ label: "Capacité totale", value: nf(total), iconName: "users", foot: "places assises" })}
    ${statCard({ label: "Plus grande salle", value: biggest ? biggest.capacite : "—", iconName: "door", foot: biggest ? esc(biggest.nom) : "" })}
    ${statCard({ label: "Salles utilisées", value: used != null ? `${used}/${ds.rooms.length}` : "—", iconName: "calendar", tone: used != null ? "green" : "", foot: r ? "dans le planning optimisé" : "aucun planning" })}
  </div>
  <div class="grid g-3 mt" id="cards"></div>`;
  $("#cards").innerHTML = ds.rooms.map((room) => {
    const exams = r ? r.final.schedule.filter((e) => e.roomId === room.id) : [];
    const occ = exams.length / T;
    const fill = exams.length ? exams.reduce((a, e) => a + e.size / e.capacity, 0) / exams.length : 0;
    const compat = ds.subjects.filter((s) => s.effectif <= room.capacite).length;
    const tone = fill > 1 ? "red" : fill >= 0.85 ? "green" : fill >= 0.6 ? "" : "orange";
    return `<div class="card entity">
      <div class="entity-head"><div class="entity-title"><div class="entity-mark" style="background:var(--royal-50);color:var(--royal)">${icon("door")}</div>
        <div><h3>${esc(room.nom)}</h3><span class="code">${esc(room.id)}</span></div></div>
        <div class="entity-actions"><button class="icon-btn" data-edit="${room.id}" title="Modifier">${icon("edit")}</button><button class="icon-btn danger" data-del="${room.id}" title="Supprimer">${icon("trash")}</button></div></div>
      <div class="meta"><div><span class="k">Capacité</span><span class="v">${room.capacite} places</span></div><div><span class="k">Matières compatibles</span><span class="v">${compat}/${ds.subjects.length}</span></div>${r ? `<div><span class="k">Examens</span><span class="v">${exams.length}</span></div>` : ""}</div>
      ${r ? `<div><div class="bar-label"><span>Occupation des créneaux</span><b class="num">${exams.length}/${T} · ${pct(occ)}</b></div><div class="bar"><span style="width:${occ * 100}%"></span></div></div>
      <div><div class="bar-label"><span>Remplissage moyen des places</span><b class="num">${exams.length ? pct(fill) : "—"}</b></div><div class="bar ${tone}"><span style="width:${Math.min(fill, 1) * 100}%"></span></div></div>`
      : `<div class="muted" style="font-size:12.5px">L'occupation s'affichera après la génération d'un planning.</div>`}
    </div>`;
  }).join("");
  $("#addRoom").addEventListener("click", () => roomForm(null));
  $$("[data-edit]").forEach((b) => b.addEventListener("click", () => roomForm(ds.rooms.find((x) => x.id === b.dataset.edit))));
  $$("[data-del]").forEach((b) => b.addEventListener("click", () => {
    const room = ds.rooms.find((x) => x.id === b.dataset.del);
    confirmDialog({ title: `Supprimer « ${room.nom} » ?`, text: "La salle ne sera plus proposée à l'algorithme. Certaines matières pourraient ne plus avoir de salle assez grande.",
      onConfirm: async () => { await saveDataset({ ...ds, rooms: ds.rooms.filter((x) => x.id !== room.id) }, `Salle supprimée : ${room.nom}`); toast("success", "Salle supprimée", room.nom); rerender(); } });
  }));
};

function roomForm(room) {
  const ds = S.dataset, edit = !!room;
  const v = room || { id: nextId("R", ds.rooms), nom: "", capacite: 40 };
  openModal({
    title: edit ? "Modifier la salle" : "Nouvelle salle", sub: edit ? room.nom : "Ajoutez une salle d'examen.",
    body: `<div class="field-row"><div class="field"><label>Code</label><input class="input" name="id" value="${esc(v.id)}" ${edit ? "readonly" : ""}></div>
      <div class="field"><label>Capacité</label><input class="input" type="number" min="1" name="capacite" value="${v.capacite}"><span class="hint">Nombre de places en configuration examen</span></div></div>
      <div class="field"><label>Nom de la salle</label><input class="input" name="nom" value="${esc(v.nom)}" placeholder="Ex. Amphi C"></div>`,
    confirm: edit ? "Enregistrer" : "Ajouter la salle",
    onConfirm: async (form) => {
      const fd = new FormData(form);
      const item = { id: fd.get("id").trim(), nom: fd.get("nom").trim(), capacite: parseInt(fd.get("capacite"), 10) };
      const errs = [];
      if (!item.id) errs.push("Le code est obligatoire.");
      if (!item.nom) errs.push("Le nom de la salle est obligatoire.");
      if (!(item.capacite > 0)) errs.push("La capacité doit être un nombre positif.");
      if (!edit && ds.rooms.some((x) => x.id === item.id)) errs.push(`Le code ${item.id} existe déjà.`);
      if (errs.length) return { errors: errs };
      const rooms = edit ? ds.rooms.map((x) => (x.id === room.id ? item : x)) : [...ds.rooms, item];
      await saveDataset({ ...ds, rooms }, `${edit ? "Salle modifiée" : "Salle ajoutée"} : ${item.nom}`);
      toast("success", edit ? "Salle mise à jour" : "Salle ajoutée", item.nom); rerender();
    },
  });
}

/* ============================================================ Génération */
const PARAM_DEFS = [
  { section: "Population", icon: "users", desc: "Taille de l'ensemble de plannings candidats et reproductibilité.", fields: [
    { k: "pop_size", label: "Taille de la population", min: 10, max: 500, step: 10, hint: "Nombre de plannings évalués à chaque génération." },
    { k: "seed", label: "Graine aléatoire", min: 0, max: 9999, step: 1, hint: "Même graine = même résultat (reproductible).", noRange: true }] },
  { section: "Opérateurs génétiques", icon: "dna", desc: "Sélection par tournoi, croisement uniforme, mutation informée.", fields: [
    { k: "crossover_rate", label: "Taux de croisement", min: 0, max: 1, step: 0.05, hint: "Probabilité de combiner deux parents." },
    { k: "mutation_rate", label: "Taux de mutation", min: 0, max: 0.5, step: 0.01, hint: "Probabilité de modifier chaque examen." },
    { k: "tournament_k", label: "Taille du tournoi", min: 2, max: 10, step: 1, hint: "Plus grand = sélection plus exigeante." },
    { k: "elite_size", label: "Élitisme", min: 0, max: 10, step: 1, hint: "Meilleurs plannings conservés tels quels." }] },
  { section: "Critères d'arrêt", icon: "clock", desc: "L'algorithme s'arrête dès que le coût atteint 0, à la limite, ou en cas de stagnation.", fields: [
    { k: "n_generations", label: "Générations maximum", min: 50, max: 2000, step: 50, hint: "Nombre maximal d'itérations." },
    { k: "patience", label: "Patience (stagnation)", min: 10, max: 1000, step: 10, hint: "Générations sans amélioration avant arrêt." }] },
  { section: "Étude de robustesse", icon: "layers", desc: "Exécutions indépendantes supplémentaires pour mesurer la stabilité (comme main.py).", fields: [
    { k: "runs", label: "Exécutions de robustesse", min: 0, max: 20, step: 1, hint: "0 = désactivée. Chaque exécution ajoute quelques secondes." }] },
];
const MAIN_DEFAULTS = { pop_size: 100, n_generations: 500, crossover_rate: 0.9, mutation_rate: 0.1, tournament_k: 3, elite_size: 2, patience: 200, seed: 42, runs: 5 };

PAGES.generation = (el) => {
  if (!UI.genParams) UI.genParams = { ...MAIN_DEFAULTS, ...S.settings.ga };
  const p = UI.genParams, ds = S.dataset;
  el.innerHTML = `${pageHead("Génération du planning", "Configurez et lancez l'algorithme génétique sur le jeu de données actuel.",
    `<button class="btn" id="resetParams">${icon("rotate")}Valeurs par défaut</button><button class="btn" id="saveParams">${icon("check")}Enregistrer comme défaut</button>`)}
  <div class="grid g-21">
    <div class="card" id="paramCard">${PARAM_DEFS.map((sec) => `<div class="param-section"><h4>${icon(sec.icon)}${sec.section}</h4><p>${sec.desc}</p>
      <div class="field-row">${sec.fields.map((f) => `<div class="field"><label for="p_${f.k}">${f.label}</label>
        <div class="range-row">${f.noRange ? "" : `<input type="range" min="${f.min}" max="${f.max}" step="${f.step}" value="${p[f.k]}" data-range="${f.k}">`}
        <input class="input num" id="p_${f.k}" type="number" min="${f.min}" step="${f.step}" value="${p[f.k]}" data-num="${f.k}" ${f.noRange ? 'style="width:100%;text-align:left"' : ""}></div>
        <span class="hint">${f.hint}</span></div>`).join("")}</div></div>`).join("")}</div>
    <div><div class="sticky" style="display:grid;gap:20px">
      <div class="card" id="runCard"></div>
      <div class="card" id="resultCard"></div>
    </div></div>
  </div>`;

  $$("[data-range]").forEach((r) => r.addEventListener("input", () => { const k = r.dataset.range; p[k] = +r.value; $(`[data-num=${k}]`).value = r.value; drawRun(); }));
  $$("[data-num]").forEach((n) => n.addEventListener("input", () => { const k = n.dataset.num; p[k] = n.value === "" ? "" : +n.value; const r = $(`[data-range=${k}]`); if (r) r.value = n.value; drawRun(); }));
  $("#resetParams").addEventListener("click", () => { UI.genParams = { ...MAIN_DEFAULTS }; rerender(); toast("info", "Paramètres réinitialisés", "Valeurs de référence de main.py."); });
  $("#saveParams").addEventListener("click", async () => {
    try { const r = await api("/api/settings", { ga: p }); S.settings = r.settings; toast("success", "Paramètres enregistrés", "Ils seront proposés par défaut."); }
    catch (e) { toast("error", "Enregistrement impossible", e.errors[0]); }
  });

  function drawRun() {
    const card = $("#runCard");
    if (!card) return;
    if (S.job.state === "running") { drawProgress(card); return; }
    card.innerHTML = `<div class="gen-cta">
      <div><h3 style="font-size:15px">Prêt à générer</h3><p class="muted" style="margin:4px 0 0;font-size:13px">L'optimisation utilise le jeu de données actuel et les paramètres ci-contre.</p></div>
      <div class="summary-list">
        <div><span class="k">Examens à planifier</span><span class="v">${ds.subjects.length}</span></div>
        <div><span class="k">Groupes · Salles</span><span class="v">${ds.groups.length} · ${ds.rooms.length}</span></div>
        <div><span class="k">Créneaux</span><span class="v">${S.days.length} jours × ${S.slots.length}</span></div>
        <div><span class="k">Évaluations max (référence)</span><span class="v">${nf((+p.pop_size || 0) + (+p.n_generations || 0) * ((+p.pop_size || 0) - (+p.elite_size || 0)))}</span></div>
        <div><span class="k">Fonction objectif</span><span class="v">F = ${S.weights.hard}·H + ${S.weights.conflict}·C + ${S.weights.soft}·S</span></div>
      </div>
      <button class="btn btn-primary btn-lg" id="genBtn">${icon("sparkles")}Générer le planning</button>
      <p class="muted" style="margin:0;font-size:12px;text-align:center">Durée indicative : de quelques secondes à environ une minute selon les paramètres.</p>
    </div>`;
    $("#genBtn").addEventListener("click", startGeneration);
  }
  UI.drawRun = drawRun;
  drawRun();
  drawResultCard($("#resultCard"));
};

function drawProgress(card) {
  const j = S.job, p = j.params || {};
  const runs = p.runs || 0;
  const wGA = runs ? 0.55 : 0.95, wRef = 0.05, wRob = runs ? 0.4 : 0;
  let prog = 0;
  if (j.stage_index === 0) prog = wGA * (j.progress_run || 0);
  else if (j.stage_index === 1) prog = wGA + wRef * (j.progress_run || 0);
  else if (j.stage_index === 2) prog = wGA + wRef + wRob * (((j.run || 1) - 1 + (j.progress_run || 0)) / runs);
  prog = Math.min(prog, 0.99);
  const elapsed = j.started_at ? Math.max(0, Date.now() / 1000 - j.started_at) : 0;
  const steps = [["Algorithme génétique", 0], ["Méthodes de référence (aléatoire, glouton)", 1]];
  if (runs) steps.push([`Étude de robustesse (${runs} exécutions)`, 2]);
  steps.push(["Vérification et enregistrement", 3]);
  const detail = j.stage_index === 0 ? `Génération ${nf(j.generation || 0)} / ${nf(p.n_generations)}` : j.stage || "";
  card.innerHTML = `<div class="progress-panel">
    <div class="spinner" style="--p:${prog * 100}%"></div>
    <h3 style="font-size:16px">Optimisation en cours…</h3>
    <p class="muted" style="margin:4px 0 0;font-size:13px">${esc(detail)}</p>
    <div class="progress-track"><span style="width:${prog * 100}%"></span></div>
    <div style="display:flex;justify-content:space-between;font-size:12px" class="muted"><span>${Math.round(prog * 100)} %</span><span>${nf(elapsed, 0)} s écoulées</span></div>
    <div class="steps">${steps.map(([l, i]) => `<div class="step ${j.stage_index > i ? "done" : j.stage_index === i ? "active" : ""}"><span class="ic">${j.stage_index > i ? icon("check") : ""}</span>${esc(l)}</div>`).join("")}</div>
  </div>`;
}

function drawResultCard(card) {
  if (!card) return;
  const r = S.result;
  if (!r) { card.innerHTML = emptyState("calendar", "Aucun résultat", "Les résultats de l'optimisation s'afficheront ici."); return; }
  const f = r.final.report, i = r.initial.report;
  const ok = f.hard === 0;
  card.innerHTML = `<div class="result-hero"><div class="big-ic" style="${ok ? "" : "background:var(--orange-50);color:var(--orange)"}">${icon(ok ? "checkCircle" : "alert")}</div>
    <div><h3 style="font-size:15px">${ok ? "Planning généré avec succès" : "Planning généré avec des violations"}</h3><div class="muted" style="font-size:12.5px">${fullDate(r.generated_at)}</div></div></div>
    <div class="card-body">
      <div class="compare"><div class="side"><div class="k">Coût initial</div><div class="v" style="color:var(--text-3)">${nf(i.cost)}</div></div>${icon("arrowRight")}
        <div class="side"><div class="k">Coût optimisé</div><div class="v" style="color:${ok ? "var(--green)" : "var(--orange)"}">${nf(f.cost)}</div></div></div>
      <div class="sep"></div>
      <div class="kv">
        <span class="k">Violations strictes</span><span class="v">${f.hard === 0 ? `<span class="badge green"><span class="d"></span>0</span>` : `<span class="badge red">${f.hard}</span>`}</span>
        <span class="k">Examens consécutifs</span><span class="v">${f.conflicts}</span>
        <span class="k">Pénalités souples</span><span class="v">${nf(f.soft, 1)}</span>
        <span class="k">Générations</span><span class="v">${r.ga.generations}</span>
        <span class="k">Évaluations</span><span class="v">${nf(r.ga.evaluations)}</span>
        <span class="k">Temps de calcul (AG)</span><span class="v">${nf(r.ga.time, 2)} s</span>
      </div>
      <div style="display:flex;gap:10px;margin-top:18px;flex-wrap:wrap"><a class="btn btn-primary" style="flex:1" href="#/emploi-du-temps">${icon("calendar")}Emploi du temps</a><a class="btn" style="flex:1" href="#/analyse">${icon("chart")}Analyse</a></div>
    </div>`;
}

async function startGeneration() {
  const p = UI.genParams;
  for (const k in p) if (p[k] === "" || isNaN(p[k])) { toast("error", "Paramètre manquant", "Tous les champs doivent être renseignés."); return; }
  try {
    await api("/api/generate", p);
    S.job = { state: "running", stage_index: 0, progress_run: 0, params: p, started_at: Date.now() / 1000 };
    toast("info", "Génération lancée", "Vous pouvez naviguer pendant le calcul.");
    updateStatus();
    UI.drawRun && $("#runCard") && UI.drawRun();
    pollJob();
  } catch (e) {
    openModal({ title: "Paramètres à corriger", body: `<ul style="margin:0;padding-left:18px">${e.errors.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`, confirm: "Compris", hideCancel: true, onConfirm: async () => {} });
  }
}

let pollTimer = null;
function pollJob() {
  clearTimeout(pollTimer);
  pollTimer = setTimeout(async () => {
    try { S.job = await api("/api/job"); } catch { pollJob(); return; }
    if (S.job.state === "running") {
      if ($("#runCard")) drawProgress($("#runCard"));
      updateStatus();
      pollJob();
      return;
    }
    const st = await api("/api/state");
    Object.assign(S, { result: st.result, activity: st.activity, job: st.job });
    updateStatus();
    if (S.job.state === "done") {
      const f = S.result.final.report;
      toast("success", "Planning généré", `Coût F = ${nf(f.cost)} · ${f.hard} violation(s) stricte(s)`, 6000);
    } else if (S.job.state === "error") {
      toast("error", "La génération a échoué", S.job.error || "Erreur inconnue", 8000);
    }
    rerender();
  }, 400);
}

/* ============================================================ Emploi du temps */
PAGES["emploi-du-temps"] = (el) => {
  const r = S.result;
  if (!r) {
    el.innerHTML = pageHead("Emploi du temps", "Calendrier hebdomadaire des examens.") + `<div class="card">${emptyState("calendar", "Aucun emploi du temps", "Générez un planning pour afficher le calendrier des examens.", goGenerate)}</div>`;
    return;
  }
  const f = UI.schedule;
  if (f.version === "greedy" && !r.greedy) f.version = "final";
  el.innerHTML = `${pageHead("Emploi du temps", `Semaine d'examens · généré ${timeAgo(r.generated_at)}`,
    `<div class="seg" id="ver">${["final", "initial", "greedy"].filter((v) => v !== "greedy" || r.greedy).map((v) => `<button data-v="${v}" class="${f.version === v ? "on" : ""}">${VERSION_LABEL[v]}</button>`).join("")}</div>
     <button class="btn" id="csv">${icon("download")}Télécharger (CSV)</button><button class="btn" id="print">${icon("printer")}Imprimer</button>`)}
  ${staleBanner()}
  <div class="print-title"><h2>Emploi du temps des examens — ${esc(VERSION_LABEL[f.version])}</h2><div class="muted">${esc(S.settings.university)} · ${fullDate(r.generated_at)}</div></div>
  <div class="card">
    <div class="toolbar no-print">
      <div class="search">${icon("search")}<input class="input" id="fq" placeholder="Filtrer par matière…" value="${esc(f.q)}"></div>
      <select class="select" id="fg"><option value="">Tous les groupes</option>${r.groups.map((g) => `<option value="${g.id}" ${f.group === g.id ? "selected" : ""}>${esc(g.nom)}</option>`).join("")}</select>
      <select class="select" id="fd"><option value="">Tous les jours</option>${S.days.map((d, i) => `<option value="${i}" ${f.day === String(i) ? "selected" : ""}>${d}</option>`).join("")}</select>
      <select class="select" id="fr"><option value="">Toutes les salles</option>${r.rooms.map((x) => `<option value="${x.id}" ${f.room === x.id ? "selected" : ""}>${esc(x.nom)}</option>`).join("")}</select>
      <button class="btn btn-ghost btn-sm" id="clearF">${icon("x")}Effacer</button>
    </div>
    <div style="padding:12px 16px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:center">
      <div class="legend">${r.groups.map((g) => `<span><i style="background:${groupColor(g.id)}"></i>${esc(g.nom)}</span>`).join("")}<span><i style="background:var(--red)"></i>Violation stricte</span></div>
      <span class="muted" id="count" style="font-size:12.5px"></span>
    </div>
    <div class="cal-wrap"><div class="cal" id="cal"></div></div>
  </div>`;

  const draw = () => {
    const sch = versionData(f.version).schedule;
    const q = f.q.trim().toLowerCase();
    const vis = sch.filter((e) => (!f.group || e.groupId === f.group) && (f.day === "" || e.day === +f.day) && (!f.room || e.roomId === f.room)
      && (!q || (e.subject + " " + e.code).toLowerCase().includes(q)));
    const days = S.days.map((d, i) => i).filter((i) => f.day === "" || i === +f.day);
    const cal = $("#cal");
    cal.style.gridTemplateColumns = `110px repeat(${days.length}, minmax(${days.length === 1 ? 260 : 150}px, 1fr))`;
    cal.style.minWidth = days.length === 1 ? "0" : "900px";
    let html = `<div class="cal-h" style="border-right:1px solid var(--border)">Créneau</div>`;
    days.forEach((d) => { const n = vis.filter((e) => e.day === d).length; html += `<div class="cal-h" style="${d === days[days.length - 1] ? "" : "border-right:1px solid var(--border)"}">${S.days[d]}<span class="cnt">${n} examen${n > 1 ? "s" : ""}</span></div>`; });
    S.slots.forEach((sl, p) => {
      html += `<div class="cal-slot"><div class="sid">${sl.id}</div><div class="hrs">${sl.start} – ${sl.end}</div><div class="len">${sl.len} min</div></div>`;
      days.forEach((d, k) => {
        const cell = vis.filter((e) => e.day === d && e.slot === p);
        html += `<div class="cal-cell ${cell.length ? "" : "empty"}" style="${k === days.length - 1 ? "border-right:0" : ""}">${cell.map((e, n) => {
          const col = groupColor(e.groupId), bad = e.violations.length > 0;
          return `<div class="exam ${bad ? "bad" : ""}" style="--c:${col};--c-bg:${col}12;animation-delay:${n * 40}ms" title="${esc(e.subject)} — ${esc(e.group)}">
            <div class="t">${esc(e.subject)}</div>
            <div class="row">${icon("clock")}${e.start}–${e.end} · ${e.duration} min</div>
            <div class="row">${icon("door")}${esc(e.room)} · ${e.size}/${e.capacity}</div>
            <div class="foot"><span class="grp">${esc(shortGroup(e.group))} · ${esc(e.code)}</span>${bad ? `<span class="viol">${e.violations.join(" ")}</span>` : stars(e.difficulty)}</div></div>`;
        }).join("")}</div>`;
      });
    });
    cal.innerHTML = html;
    $("#count").textContent = `${vis.length} examen${vis.length > 1 ? "s" : ""} affiché${vis.length > 1 ? "s" : ""} sur ${sch.length}`;
    if (!vis.length) $("#count").textContent = "Aucun examen ne correspond aux filtres";
  };
  draw();
  $$("#ver button").forEach((b) => b.addEventListener("click", () => { f.version = b.dataset.v; rerender(); }));
  $("#fq").addEventListener("input", (e) => { f.q = e.target.value; draw(); });
  $("#fg").addEventListener("change", (e) => { f.group = e.target.value; draw(); });
  $("#fd").addEventListener("change", (e) => { f.day = e.target.value; draw(); });
  $("#fr").addEventListener("change", (e) => { f.room = e.target.value; draw(); });
  $("#clearF").addEventListener("click", () => { Object.assign(f, { group: "", day: "", room: "", q: "" }); rerender(); });
  $("#print").addEventListener("click", () => window.print());
  $("#csv").addEventListener("click", () => {
    const sch = versionData(f.version).schedule;
    const head = ["Jour", "Créneau", "Horaire", "Code", "Matière", "Groupe", "Effectif", "Salle", "Capacité", "Durée (min)", "Difficulté", "Violations"];
    const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [head.map(q).join(";"), ...sch.map((e) => [e.dayName, e.slotId, `${e.start}-${e.end}`, e.code, e.subject, e.group, e.size, e.room, e.capacity, e.duration, DIFF_LABEL[e.difficulty], e.violations.join(" ")].map(q).join(";"))];
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `planning_examens_${f.version}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast("success", "Planning téléchargé", `planning_examens_${f.version}.csv`);
  });
};

/* ============================================================ Analyse */
PAGES.analyse = (el) => {
  const r = S.result;
  if (!r) {
    el.innerHTML = pageHead("Analyse et statistiques", "Performance de l'algorithme génétique.") + `<div class="card">${emptyState("chart", "Aucune analyse disponible", "Les graphiques de convergence et de comparaison apparaîtront après une génération.", goGenerate)}</div>`;
    return;
  }
  const f = r.final.report, i = r.initial.report;
  const rob = r.robustness.runs;
  const gain = 1 - f.cost / Math.max(i.cost, 1);
  const optRate = rob.length ? rob.filter((x) => x.ga_cost === 0).length / rob.length : null;
  const mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
  const std = (a) => { const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / Math.max(a.length - 1, 1)); };

  el.innerHTML = `${pageHead("Analyse et statistiques", `Exécution de référence (graine ${r.params.seed}) · ${fullDate(r.generated_at)}`)}
  ${staleBanner()}
  <div class="grid g-4">
    ${statCard({ label: "Réduction du coût", value: pct(gain), iconName: "target", tone: "green", foot: `${nf(i.cost)} → ${nf(f.cost)}` })}
    ${statCard({ label: "Violations strictes", value: `${i.hard} → ${f.hard}`, iconName: "shield", tone: f.hard ? "red" : "green", foot: f.hard ? "contraintes non satisfaites" : "toutes les contraintes strictes respectées" })}
    ${statCard({ label: "Convergence", value: r.ga.generations, iconName: "activity", foot: `générations · ${nf(r.ga.evaluations)} évaluations` })}
    ${statCard({ label: "Taux d'optimum (F = 0)", value: optRate != null ? pct(optRate) : "—", iconName: "trophy", tone: optRate ? "green" : "", foot: rob.length ? `sur ${rob.length} exécutions indépendantes` : "robustesse désactivée" })}
  </div>
  <div class="grid g-21 mt">
    <div class="card"><div class="card-head"><div><h3>Courbe de convergence</h3><div class="sub">Meilleur, moyen et pire coût de la population à chaque génération (échelle log)</div></div></div><div class="card-body"><div id="chConv"></div></div></div>
    <div class="card"><div class="card-head"><div><h3>Indicateurs de performance</h3><div class="sub">Exécution de référence</div></div></div><div class="card-body"><div class="kv">
      <span class="k">Coût initial (génération 0)</span><span class="v">${nf(i.cost)}</span>
      <span class="k">Coût final</span><span class="v" style="color:var(--green)">${nf(f.cost)}</span>
      <span class="k">Première génération sans violation</span><span class="v">${r.ga.first_gen_hard0 ?? "—"}</span>
      <span class="k">Générations</span><span class="v">${r.ga.generations}</span>
      <span class="k">Évaluations</span><span class="v">${nf(r.ga.evaluations)}</span>
      <span class="k">Temps de calcul</span><span class="v">${nf(r.ga.time, 2)} s</span>
      <span class="k">Population · tournoi</span><span class="v">${r.params.pop_size} · k=${r.params.tournament_k}</span>
      <span class="k">Croisement · mutation</span><span class="v">${r.params.crossover_rate} · ${r.params.mutation_rate}</span>
      <span class="k">Élitisme · patience</span><span class="v">${r.params.elite_size} · ${r.params.patience}</span>
    </div><div class="sep"></div><div class="kv">
      <span class="k">Poids violation stricte (H)</span><span class="v">${r.weights.hard}</span>
      <span class="k">Poids examens consécutifs (C)</span><span class="v">${r.weights.conflict}</span>
      <span class="k">Poids pénalité souple (S)</span><span class="v">${r.weights.soft}</span></div></div></div>
  </div>
  <div class="card mt"><div class="card-head"><div><h3>Heatmap des examens</h3><div class="sub">Nombre d'examens par groupe et par créneau — une case rouge signale un conflit (≥ 2 examens)</div></div>
    <div class="seg" id="hmSel"><button data-v="rooms">Par salle</button><button data-v="groups" class="on">Par groupe</button></div></div>
    <div class="card-body"><div class="grid g-2"><div><div class="hm-title">Avant optimisation (planning initial)</div><div id="hm1"></div></div><div><div class="hm-title">Après optimisation (AG)</div><div id="hm2"></div></div></div></div></div>
  <div class="grid g-2 mt">
    <div class="card"><div class="card-head"><div><h3>Comparaison des méthodes</h3><div class="sub">Coût F de chaque approche (échelle log, plus bas = meilleur)</div></div></div><div class="card-body"><div id="chMethods"></div>
      <div class="table-wrap mt-s"><table class="table"><thead><tr><th>Méthode</th><th>Coût F</th><th>H</th><th>C</th><th>S</th><th>Temps</th></tr></thead><tbody>
      ${r.methods.map((m) => m.error ? `<tr><td>${esc(m.method)}</td><td colspan="5" class="sub-cell">${esc(m.error)}</td></tr>` : `<tr><td><span class="group-chip"><span class="sw" style="background:${METHOD_COLORS[m.method]}"></span><b style="font-weight:550">${esc(m.method)}</b></span><div class="sub-cell">${esc(m.subtitle)}</div></td>
        <td class="num"><b>${nf(m.cost)}</b></td><td class="num">${m.hard ? `<span class="badge red">${m.hard}</span>` : `<span class="badge green">0</span>`}</td><td class="num">${m.conflicts}</td><td class="num">${nf(m.soft, 1)}</td><td class="num">${nf(m.time, 2)} s</td></tr>`).join("")}
      </tbody></table></div></div></div>
    <div class="card"><div class="card-head"><div><h3>Avant / après optimisation</h3><div class="sub">Détail de chaque pénalité pour le planning initial et le planning optimisé</div></div></div><div class="card-body"><div id="chPen"></div></div></div>
  </div>
  <div class="grid g-12 mt">
    <div class="card"><div class="card-head"><div><h3>Statistiques des pénalités</h3><div class="sub">Contribution au coût F</div></div></div><div class="table-wrap"><table class="table"><thead><tr><th>Pénalité</th><th>Avant</th><th>Après</th><th>Poids</th></tr></thead><tbody>
      ${Object.entries(r.penalty_names).map(([k, name]) => { const w = k.startsWith("h_") ? r.weights.hard : k === "s_consecutive" ? r.weights.conflict : r.weights.soft;
        return `<tr><td>${esc(name)}</td><td class="num">${nf(i[k], 1)}</td><td class="num">${f[k] ? `<b style="color:var(--orange)">${nf(f[k], 1)}</b>` : `<span style="color:var(--green);font-weight:600">0</span>`}</td><td class="num sub-cell">×${w}</td></tr>`; }).join("")}
      <tr style="background:var(--surface-2)"><td><b>Coût total F</b></td><td class="num"><b>${nf(i.cost)}</b></td><td class="num"><b>${nf(f.cost)}</b></td><td></td></tr>
    </tbody></table></div></div>
    <div class="card"><div class="card-head"><div><h3>Robustesse</h3><div class="sub">${rob.length ? `${rob.length} exécutions indépendantes (graines 0 à ${rob.length - 1}) : AG contre recherche aléatoire à budget égal` : "Étude de robustesse désactivée"}</div></div></div><div class="card-body" id="robBody"></div></div>
  </div>`;

  const convSeries = [
    { name: "Pire", color: "#e3e7f0", values: r.history.worst, width: 1.2 },
    { name: "Moyen", color: "#9fb4f7", values: r.history.mean, width: 1.6 },
    { name: "Meilleur", color: C.royal, values: r.history.best, width: 2.6, area: true }];
  Charts.line($("#chConv"), { height: 300, logY: true, xLabel: "génération", series: convSeries,
    markers: r.ga.first_gen_hard0 != null ? [{ x: r.ga.first_gen_hard0, label: "H = 0", color: C.green }] : [] });

  const drawHM = (mode) => {
    const T = S.days.length * S.slots.length;
    const build = (sch) => {
      const keys = mode === "groups" ? r.groups.map((g) => g.id) : r.rooms.map((x) => x.id);
      return keys.map((k) => Array.from({ length: T }, (_, t) => sch.filter((e) => e.t === t && (mode === "groups" ? e.groupId === k : e.roomId === k)).length));
    };
    const rows = mode === "groups" ? r.groups.map((g) => shortGroup(g.nom)) : r.rooms.map((x) => x.nom);
    const cols = S.days.flatMap(() => S.slots.map((s) => s.id));
    const color = (v) => (v === 0 ? "#f1f3f8" : v === 1 ? C.royal : C.red);
    const opts = { rows, cols, colGroups: S.days.map((d) => d.slice(0, 3)), color, labelW: mode === "groups" ? 34 : 74, cellH: mode === "groups" ? 34 : 26,
      colTitle: (j) => `${S.days[Math.floor(j / S.slots.length)]} ${S.slots[j % S.slots.length].id}` };
    Charts.heatmap($("#hm1"), { ...opts, values: build(r.initial.schedule) });
    Charts.heatmap($("#hm2"), { ...opts, values: build(r.final.schedule) });
  };
  drawHM("groups");
  $$("#hmSel button").forEach((b) => b.addEventListener("click", () => { $$("#hmSel button").forEach((x) => x.classList.toggle("on", x === b)); drawHM(b.dataset.v); }));

  const ms = r.methods.filter((m) => !m.error);
  Charts.bar($("#chMethods"), { valueLabels: true, categories: ms.map((m) => m.method), colors: ms.map((m) => METHOD_COLORS[m.method]), logY: true, height: 220, maxBar: 64,
    series: [{ name: "Coût F", color: C.royal, values: ms.map((m) => m.cost) }] });

  const keys = Object.keys(r.penalty_names);
  Charts.hbar($("#chPen"), { categories: keys.map((k) => r.penalty_names[k]), labelW: 178, rowH: 36, valueLabels: true,
    series: [{ name: "Avant (initial)", color: "#c3c9d8", values: keys.map((k) => i[k]) }, { name: "Après (AG)", color: C.royal, values: keys.map((k) => f[k]) }] });

  const rb = $("#robBody");
  if (!rob.length) { rb.innerHTML = emptyState("chart", "Aucune donnée de robustesse", "Relancez une génération avec au moins une exécution de robustesse.", `<a class="btn" href="#/generation">Configurer</a>`); return; }
  const ga = rob.map((x) => x.ga_cost), rs = rob.map((x) => x.rs_cost);
  rb.innerHTML = `<div class="grid g-2" style="gap:16px;margin-bottom:16px">
    <div class="kv"><span class="k">AG · coût moyen</span><span class="v">${nf(mean(ga), 1)} ± ${nf(std(ga), 1)}</span><span class="k">AG · min / max</span><span class="v">${nf(Math.min(...ga))} / ${nf(Math.max(...ga))}</span>
      <span class="k">AG · plannings sans violation</span><span class="v">${pct(rob.filter((x) => x.ga_hard === 0).length / rob.length)}</span><span class="k">AG · temps moyen</span><span class="v">${nf(mean(rob.map((x) => x.ga_time)), 2)} s</span></div>
    <div class="kv"><span class="k">Aléatoire · coût moyen</span><span class="v">${nf(mean(rs), 1)} ± ${nf(std(rs), 1)}</span><span class="k">Aléatoire · min / max</span><span class="v">${nf(Math.min(...rs))} / ${nf(Math.max(...rs))}</span>
      <span class="k">Aléatoire · sans violation</span><span class="v">${pct(rob.filter((x) => x.rs_hard === 0).length / rob.length)}</span><span class="k">Évaluations moyennes</span><span class="v">${nf(mean(rob.map((x) => x.evaluations)))}</span></div></div>
    <div id="chRob"></div>`;
  Charts.bar($("#chRob"), { valueLabels: true, categories: rob.map((x) => `G${x.seed}`), logY: true, height: 220, tipTitle: (c, k) => `Graine ${rob[k].seed}`,
    series: [{ name: "Algorithme génétique", color: C.royal, values: ga }, { name: "Recherche aléatoire", color: "#c3c9d8", values: rs }] });
};

/* ============================================================ Contraintes */
PAGES.contraintes = (el) => {
  const r = S.result;
  if (!r) {
    el.innerHTML = pageHead("Vérification des contraintes", "Contrôle automatique du planning.") + `<div class="card">${emptyState("shield", "Rien à vérifier pour l'instant", "Générez un planning : chaque contrainte sera vérifiée automatiquement.", goGenerate)}</div>`;
    return;
  }
  let v = UI.constraintsVersion;
  if (v === "greedy" && !r.greedy) v = UI.constraintsVersion = "final";
  const data = versionData(v);
  const checks = data.checks || r.final.checks;
  const tot = checks.reduce((a, c) => a + c.checks, 0), ok = checks.reduce((a, c) => a + c.ok, 0);
  const hard = checks.filter((c) => c.type === "strict"), soft = checks.filter((c) => c.type === "souple");
  const hardOk = hard.every((c) => c.ok === c.checks);
  const score = ok / tot;
  const quality = !hardOk ? ["Non valide", C.red, "Au moins une contrainte stricte est violée : le planning n'est pas exploitable en l'état."]
    : score >= 0.99 ? ["Excellente", C.green, "Toutes les contraintes strictes sont respectées et les préférences presque toutes satisfaites."]
    : score >= 0.95 ? ["Bonne", C.green, "Planning valide ; quelques préférences de confort ne sont pas entièrement satisfaites."]
    : ["Acceptable", C.orange, "Planning valide mais plusieurs préférences de confort sont dégradées."];
  const statusOf = (c) => (c.ok === c.checks ? ["green", "Respectée"] : c.type === "strict" ? ["red", "Non respectée"] : ["orange", "Partielle"]);
  const card = (c) => {
    const [tone, label] = statusOf(c);
    return `<div class="card cst ${tone === "green" ? "" : tone}"><div class="cst-head"><span class="badge ${c.type === "strict" ? "blue" : ""}">${c.code} · ${c.type === "strict" ? "Stricte" : "Souple"}</span>
      <span class="badge ${tone}"><span class="d"></span>${label}</span></div>
      <h3>${esc(c.name)}</h3><p>${esc(c.description)}</p>
      <div class="nums"><div><div class="k">Vérifications</div><div class="v">${c.checks}</div></div><div><div class="k">Violations</div><div class="v" style="color:${c.checks - c.ok ? (tone === "red" ? "var(--red)" : "var(--orange)") : "var(--green)"}">${c.checks - c.ok}</div></div><div><div class="k">Pénalité</div><div class="v">${nf(c.penalty, 1)}</div></div></div>
      <div class="bar ${tone}"><span style="width:${(c.ok / c.checks) * 100}%"></span></div></div>`;
  };
  const badExams = data.schedule.filter((e) => e.violations.length);
  const vname = { H1: "Conflit étudiants", H2: "Conflit de salle", H3: "Capacité insuffisante", H4: "Durée > créneau" };
  el.innerHTML = `${pageHead("Vérification des contraintes", "Contrôle indépendant de chaque contrainte (fonctions verify_hard_constraints et count_soft_checks).",
    `<div class="seg" id="ver">${["final", "initial", "greedy"].filter((x) => x !== "greedy" || r.greedy).map((x) => `<button data-v="${x}" class="${v === x ? "on" : ""}">${VERSION_LABEL[x]}</button>`).join("")}</div>`)}
  ${staleBanner()}
  <div class="card card-pad"><div class="score">
    <div class="score-ring"><div id="ring"></div><div class="lbl"><div><b>${score < 1 ? nf(Math.floor(score * 1000) / 10, 1) : 100}%</b><span>conformité</span></div></div></div>
    <div style="flex:1;min-width:240px"><div style="display:flex;align-items:center;gap:10px"><h2 style="font-size:20px">Qualité du planning : ${quality[0]}</h2></div>
      <p style="color:var(--text-2);margin:6px 0 16px">${quality[2]}</p>
      <div class="score-list">
        <div><div class="bar-label"><span>Contraintes strictes</span><b class="num">${hard.reduce((a, c) => a + c.ok, 0)} / ${hard.reduce((a, c) => a + c.checks, 0)}</b></div><div class="bar ${hardOk ? "green" : "red"}"><span style="width:${(hard.reduce((a, c) => a + c.ok, 0) / hard.reduce((a, c) => a + c.checks, 0)) * 100}%"></span></div></div>
        <div><div class="bar-label"><span>Contraintes souples</span><b class="num">${soft.reduce((a, c) => a + c.ok, 0)} / ${soft.reduce((a, c) => a + c.checks, 0)}</b></div><div class="bar ${soft.every((c) => c.ok === c.checks) ? "green" : "orange"}"><span style="width:${(soft.reduce((a, c) => a + c.ok, 0) / soft.reduce((a, c) => a + c.checks, 0)) * 100}%"></span></div></div>
      </div></div>
    <div class="kv" style="min-width:200px;align-self:center"><span class="k">Coût F</span><span class="v">${nf(data.report.cost)}</span><span class="k">Violations strictes (H)</span><span class="v">${data.report.hard}</span>
      <span class="k">Examens consécutifs (C)</span><span class="v">${data.report.conflicts}</span><span class="k">Pénalités souples (S)</span><span class="v">${nf(data.report.soft, 1)}</span></div>
  </div></div>
  <h3 style="font-size:15px;margin:28px 0 12px">Contraintes strictes <span class="muted" style="font-weight:400;font-size:13px">— doivent impérativement être respectées</span></h3>
  <div class="grid g-4">${hard.map(card).join("")}</div>
  <h3 style="font-size:15px;margin:28px 0 12px">Contraintes souples <span class="muted" style="font-weight:400;font-size:13px">— préférences de confort pour les étudiants</span></h3>
  <div class="grid g-4">${soft.map(card).join("")}</div>
  ${badExams.length ? `<div class="card mt"><div class="card-head"><div><h3>Examens en violation</h3><div class="sub">${badExams.length} examen(s) concerné(s) par une contrainte stricte</div></div></div><div class="table-wrap"><table class="table"><thead><tr><th>Examen</th><th>Groupe</th><th>Créneau</th><th>Salle</th><th>Violations</th></tr></thead><tbody>
    ${badExams.map((e) => `<tr><td><span class="code">${esc(e.code)}</span> ${esc(e.subject)}</td><td>${esc(e.group)}</td><td>${esc(e.dayName)} ${e.slotId} <span class="sub-cell">${e.start}–${e.end} (${e.slotLen} min, examen ${e.duration} min)</span></td><td>${esc(e.room)} <span class="sub-cell">${e.capacity} places / ${e.size} inscrits</span></td>
    <td><div class="chips">${e.violations.map((x) => `<span class="badge red">${x} · ${vname[x]}</span>`).join("")}</div></td></tr>`).join("")}</tbody></table></div></div>` : ""}`;
  Charts.ring($("#ring"), score, quality[1]);
  $$("#ver button").forEach((b) => b.addEventListener("click", () => { UI.constraintsVersion = b.dataset.v; rerender(); }));
};

/* ============================================================ Paramètres */
PAGES.parametres = (el) => {
  const s = S.settings;
  el.innerHTML = `${pageHead("Paramètres", "Profil, préférences de génération et gestion des données.")}
  <div class="grid g-2">
    <div class="card"><div class="card-head"><div><h3>Profil administrateur</h3><div class="sub">Affiché dans la barre latérale et le tableau de bord</div></div></div>
      <form class="card-body" id="profileForm" style="display:grid;gap:16px">
        <div style="display:flex;align-items:center;gap:14px"><div class="avatar" style="width:52px;height:52px;font-size:18px" id="avPrev">${esc(initials(s.admin_name))}</div><div class="muted" style="font-size:12.5px">L'avatar est généré à partir des initiales.</div></div>
        <div class="field"><label>Nom affiché</label><input class="input" name="admin_name" value="${esc(s.admin_name)}"></div>
        <div class="field-row"><div class="field"><label>Rôle</label><input class="input" name="admin_role" value="${esc(s.admin_role)}"></div>
        <div class="field"><label>Établissement</label><input class="input" name="university" value="${esc(s.university)}"></div></div>
        <div><button class="btn btn-primary" type="submit">${icon("check")}Enregistrer le profil</button></div>
      </form></div>
    <div style="display:grid;gap:20px;align-content:start">
      <div class="card"><div class="card-head"><div><h3>Paramètres de génération par défaut</h3><div class="sub">Modifiables depuis la page Génération</div></div><a class="btn btn-sm" href="#/generation">Modifier</a></div>
        <div class="card-body"><div class="kv">${[["Population", s.ga.pop_size], ["Générations max", s.ga.n_generations], ["Croisement", s.ga.crossover_rate], ["Mutation", s.ga.mutation_rate],
          ["Tournoi (k)", s.ga.tournament_k], ["Élitisme", s.ga.elite_size], ["Patience", s.ga.patience], ["Graine", s.ga.seed], ["Exécutions de robustesse", s.ga.runs]].map(([k, v]) => `<span class="k">${k}</span><span class="v">${v}</span>`).join("")}</div></div></div>
      <div class="card"><div class="card-head"><div><h3>Données</h3><div class="sub">Jeu de données utilisé par l'algorithme</div></div></div>
        <div class="card-body" style="display:grid;gap:14px">
          <div style="display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap"><div><b style="font-weight:550">Exporter le jeu de données</b><div class="muted" style="font-size:12.5px">Matières, groupes et salles au format JSON.</div></div><button class="btn btn-sm" id="exportDs">${icon("download")}Exporter</button></div>
          <div class="sep" style="margin:0"></div>
          <div style="display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap"><div><b style="font-weight:550">Réinitialiser les données</b><div class="muted" style="font-size:12.5px">Revenir aux valeurs d'origine définies dans data.py.</div></div><button class="btn btn-sm" id="resetDs" style="color:var(--red)">${icon("refresh")}Réinitialiser</button></div>
          <div class="sep" style="margin:0"></div>
          <div style="display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap"><div><b style="font-weight:550">Effacer l'historique d'activité</b><div class="muted" style="font-size:12.5px">${S.activity.length} évènement(s) enregistré(s).</div></div><button class="btn btn-sm" id="clearAct">${icon("trash")}Effacer</button></div>
        </div></div>
    </div>
  </div>
  <div class="card mt"><div class="card-head"><div><h3>Modèle d'optimisation</h3><div class="sub">Fonction objectif à minimiser (fitness.py) — non modifiable depuis l'interface</div></div></div>
    <div class="card-body"><div style="font-size:16px;font-weight:600;margin-bottom:14px">F = ${S.weights.hard} × H + ${S.weights.conflict} × C + ${S.weights.soft} × S</div>
    <div class="grid g-4">${Object.entries(S.constraints).map(([k, c]) => `<div><span class="badge ${c.type === "strict" ? "blue" : ""}">${k}</span> <b style="font-weight:550;font-size:13px">${esc(c.name)}</b><div class="muted" style="font-size:12.5px;margin-top:4px">${esc(c.description)}</div></div>`).join("")}</div></div></div>`;

  $("#profileForm [name=admin_name]").addEventListener("input", (e) => { $("#avPrev").textContent = initials(e.target.value); });
  $("#profileForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const body = Object.fromEntries(fd.entries());
    if (!body.admin_name.trim()) { toast("error", "Nom requis", "Le nom affiché ne peut pas être vide."); return; }
    try { const r = await api("/api/settings", body); S.settings = r.settings; renderProfile(); toast("success", "Profil enregistré"); }
    catch (ex) { toast("error", "Enregistrement impossible", ex.errors[0]); }
  });
  $("#exportDs").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(S.dataset, null, 2)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "jeu_de_donnees.json"; a.click();
    toast("success", "Export terminé", "jeu_de_donnees.json");
  });
  $("#resetDs").addEventListener("click", () => confirmDialog({ title: "Réinitialiser le jeu de données ?", text: "Toutes les matières, groupes et salles ajoutés ou modifiés seront remplacés par les valeurs d'origine de data.py.", confirm: "Réinitialiser",
    onConfirm: async () => { const r = await api("/api/dataset/reset", {}); S.dataset = r.dataset; const st = await api("/api/state"); S.activity = st.activity; toast("success", "Données réinitialisées"); rerender(); } }));
  $("#clearAct").addEventListener("click", () => confirmDialog({ title: "Effacer l'historique ?", text: "La liste « Dernière activité » sera vidée.", confirm: "Effacer",
    onConfirm: async () => { await api("/api/activity/clear", {}); S.activity = []; toast("success", "Historique effacé"); rerender(); } }));
};

/* ============================================================ Démarrage */
async function boot() {
  hydrateIcons();
  renderNav();
  if (localStorage.getItem("es-collapsed") === "1") document.body.classList.add("collapsed");
  $("#collapseBtn").addEventListener("click", () => {
    document.body.classList.toggle("collapsed");
    localStorage.setItem("es-collapsed", document.body.classList.contains("collapsed") ? "1" : "0");
  });
  $("#menuBtn").addEventListener("click", () => document.body.classList.add("nav-open"));
  $("#scrim").addEventListener("click", () => document.body.classList.remove("nav-open"));
  $("#view").innerHTML = `<div class="page"><div class="skeleton" style="height:120px;margin-bottom:20px"></div><div class="grid g-4">${'<div class="skeleton" style="height:120px"></div>'.repeat(4)}</div><div class="grid g-2 mt">${'<div class="skeleton" style="height:300px"></div>'.repeat(2)}</div></div>`;
  try {
    const st = await api("/api/state");
    Object.assign(S, st);
  } catch (e) {
    $("#view").innerHTML = `<div class="page"><div class="card">${emptyState("search", "Serveur injoignable", "Lancez l'application avec « python app.py » dans le dossier du projet, puis rechargez cette page.", `<button class="btn btn-primary" onclick="location.reload()">${icon("refresh")}Réessayer</button>`)}</div></div>`;
    $("#statusPill .txt").textContent = "Hors ligne";
    return;
  }
  renderProfile();
  updateStatus();
  window.addEventListener("hashchange", route);
  route();
  if (S.job.state === "running") pollJob();
}
boot();
