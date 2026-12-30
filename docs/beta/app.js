// =====================================================================
//  GAME OVER FC · App del equipo (PWA para Android e iOS)
// =====================================================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, doc, getDoc, getDocs, query, where, increment, collection, collectionGroup, onSnapshot, runTransaction, updateDoc, setDoc,
  deleteDoc, writeBatch, serverTimestamp, Timestamp, deleteField,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getMessaging, getToken, onMessage, isSupported } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js";
import {
  TZ, esc, toDate, fmt, fmtDay, fmtShort, fmtTime, cap, pad,
  toLocalInput, toDateInput, toTimeInput, slug, parsePrice, money, downloadMatchIcs, timeAgo, skeletonView,
} from "./js/utils.js?v=1.13";
import {
  BET_BASE_POINTS, DEFAULT_CUSTOM_SPECIALS, realScorers, betTokens, comboBoostFor,
  parseSpecialCount, replaceSpecialCount, recalcSpecialOdd, createOver365Engine,
} from "./js/over365.js?v=1.13";
import { renderLeagueActaHtml, viewLeaguePichichi } from "./js/league.js?v=1.13";
import { pendingFinesBanner, renderFinesView } from "./js/fines.js?v=1.13";
import { fifaCardHtml, getPlayerProfile, computeFifaStats, playerEvolutionCard, viewTotw, getPublishedTotwWeeks, isRatingOpen, ratingCloseDate, downloadTotwPosterPng, achievementsCardHtml } from "./js/profile.js?v=1.13";
import { ensureTacticsState, applyFormation, renderTacticsView, bindTacticsBoard, exportTacticsPng } from "./js/tactics.js?v=1.13";
import { renderCoachBookView, coachTrainModalHtml, coachMatchModalHtml, buildDrillLastUsedMap } from "./js/coachbook.js?v=1.13";
import { POSTER_TAGLINES, POST_PUNCHLINES, STYLE_MAX_PLAYERS, defaultPosterState, buildInstagramCopy, buildAiPromptForMatch, buildPostMatchAiPrompt, renderPosterCanvas, renderPosterAdminView } from "./js/poster.js?v=1.13";

window.__gofcBooted = true;

const $app = document.getElementById("app");
const $tabs = document.getElementById("tabs");
const $modal = document.getElementById("modal");

if (!self.FIREBASE_CONFIG || String(self.FIREBASE_CONFIG.apiKey).startsWith("PEGA_")) {
  $app.innerHTML = `<div class="card"><h2>Falta configurar</h2><p>Rellena <b>firebase-config.js</b> siguiendo la guía de instalación (paso 2).</p></div>`;
  throw new Error("Firebase sin configurar");
}

const fb = initializeApp(self.FIREBASE_CONFIG);
const auth = getAuth(fb);
const db = getFirestore(fb);

const S = {
  uid: null, email: null, isAnon: true, me: null, players: new Map(), matches: [], trainings: [],
  cfg: { pollWeekday: 3, pollHour: 20, trainingTime: "20:00", trainingOpenHour: 21, trainingPlace: "", trainingAuto: true },
  loaded: {}, entered: false, albums: {}, photos: new Map(), fullCache: new Map(), fines: [], fineTypes: null, clas: null, betCustom: null, syncReq: null, tacticsDoc: null, tacticsBoard: null, rolesDoc: null, coachBook: null, coachAccess: null, coachSub: "entrenos", tacticsSub: null, cbShowReaders: false, coachUnsub: null, viewAs: null, permSub: "groups", ratings: new Map(), myKeys: {}, preds: new Map(), tab: "partidos", adminTab: "partidos", unsub: [], swReg: null,
};

// ---------- utilidades (importadas desde ./js/utils.js) ----------

function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg; t.classList.add("show");
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2600);
}
async function copyTextSmart(text) {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
  } catch (_) {}
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:-999px;left:-999px;opacity:0";
    document.body.appendChild(ta);
    ta.focus(); ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch (_) { return false; }
}
const ROLE_LABELS = {
  admin: "👑 Administrador",
  player: "⚽ Jugador",
  goalkeeper: "🧤 Portero",
  coach: "🧠 Entrenador",
  goalkeeper_coach: "🧤 Entrenador de porteros",
  photographer: "📷 Fotógrafo",
  guest: "👀 Invitado",
};
function getAllRoles() {
  const out = {};
  for (const [k, label] of Object.entries(ROLE_LABELS)) {
    const base = ROLE_PRESETS[k] || ROLE_PRESETS.player;
    out[k] = { key: k, label, perms: { ...base.perms }, tabs: [...base.tabs], builtin: true };
  }
  const saved = S.rolesDoc?.roles || {};
  for (const [k, v] of Object.entries(saved)) {
    if (!v || typeof v !== "object") continue;
    const prev = out[k] || { key: k, label: v.label || k, perms: { ...ROLE_PRESETS.player.perms }, tabs: [...ROLE_PRESETS.player.tabs], builtin: false };
    out[k] = {
      key: k,
      label: v.label || prev.label,
      perms: { ...prev.perms, ...(v.perms || {}) },
      tabs: Array.isArray(v.tabs) && v.tabs.length ? [...v.tabs] : prev.tabs,
      builtin: !!prev.builtin,
    };
  }
  return out;
}
const roleLabel = (k) => getAllRoles()[k]?.label || ROLE_LABELS[k] || k;
function playerRoles(p) {
  if (!p) return ["player"];
  const set = new Set(Array.isArray(p.roles) ? p.roles.filter(Boolean) : []);
  if (p.role) set.add(p.role);
  if (p.position === "Portero" && !set.size) set.add("goalkeeper");
  if (!set.size) set.add("player");
  return [...set];
}
const hasRole = (p, k) => playerRoles(p).includes(k);
const primaryRoleFrom = (list) => list.includes("admin") ? "admin" : (list[0] || "player");
function combineRolesPerms(roleKeys, rolesMap = getAllRoles()) {
  const keys = roleKeys.length ? roleKeys : ["player"];
  if (keys.includes("admin")) {
    return { perms: { ...ROLE_PRESETS.admin.perms }, tabs: [...ROLE_PRESETS.admin.tabs] };
  }
  const tabSet = new Set();
  const perms = {};
  for (const [pk] of PERM_DEFS) perms[pk] = false;
  for (const k of keys) {
    const r = rolesMap[k] || rolesMap.player;
    if (!r) continue;
    for (const t of (r.tabs || [])) tabSet.add(t);
    for (const [pk, , def] of PERM_DEFS) {
      const val = r.perms?.[pk] !== undefined ? !!r.perms[pk] : def;
      if (val) perms[pk] = true;
    }
  }
  const tabs = tabSet.size ? [...tabSet] : ["partidos", "clasif"];
  return { perms, tabs };
}
const ALL_TABS = [
  ["partidos", "⚽ Partidos"],
  ["entrenos", "🏃 Entrenos"],
  ["fantasy", "🎯 Fantasy / Over 365"],
  ["fotos", "📷 Fotos"],
  ["clasif", "🏆 Clasificación"],
  ["tacticas", "📋 Tácticas"],
  ["porteros", "🧤 Porteros"],
  ["multas", "🐷 Multas"],
];
const me = () => S.players.get(S.me);
const isRealAdmin = () => hasRole(me(), "admin");
const viewAsRole = () => (isRealAdmin() && S.viewAs) ? S.viewAs : null;
const activeRoleDef = () => viewAsRole() ? (getAllRoles()[viewAsRole()] || ROLE_PRESETS.player) : null;
const isAdmin = () => viewAsRole() ? viewAsRole() === "admin" : isRealAdmin();
const hasPerm = (k) => {
  const va = activeRoleDef();
  if (va) return viewAsRole() === "admin" || !!va.perms?.[k];
  return isAdmin() || !!me()?.perms?.[k];
};
const isHeadCoach = () => viewAsRole() ? viewAsRole() === "coach" : (S.me === "toni-dt" || hasRole(me(), "coach") || me()?.position === "Entrenador");
const isGkCoach = () => viewAsRole() ? viewAsRole() === "goalkeeper_coach" : (hasRole(me(), "goalkeeper_coach") || me()?.position === "Entrenador de porteros");
const canReadCoachBook = () => {
  const va = viewAsRole();
  if (va) return va === "coach" || !!activeRoleDef()?.perms?.canReadCoachBook;
  return isHeadCoach() || !!me()?.perms?.canReadCoachBook || (Array.isArray(S.coachAccess?.readers) && S.coachAccess.readers.includes(S.me));
};
const canEditCoachBook = () => isHeadCoach();
const isCoach = () => isAdmin() || isHeadCoach() || isGkCoach() || hasPerm("canManageTactics");
const canDo = (k, def = true) => {
  const va = activeRoleDef();
  if (va) return viewAsRole() === "admin" ? true : (va.perms?.[k] !== undefined ? !!va.perms[k] : def);
  return isAdmin() ? true : (me()?.perms?.[k] !== undefined ? !!me().perms[k] : def);
};
const canSeeTab = (tab) => {
  if (tab === "cuaderno") return canReadCoachBook();
  const va = viewAsRole();
  if (va) {
    if (va === "admin") return true;
    if (["mas", "perfil"].includes(tab)) return true;
    if (tab === "porteros") return va === "goalkeeper_coach" || va === "coach" || (activeRoleDef()?.tabs || []).includes("porteros");
    if (tab === "tacticas") return va === "coach" || va === "goalkeeper_coach" || (activeRoleDef()?.tabs || []).includes("tacticas");
    const list = activeRoleDef()?.tabs || [];
    return list.includes(tab);
  }
  if (isAdmin()) return true;
  if (["mas", "perfil"].includes(tab)) return true;
  if (tab === "porteros") return isGkCoach() || isHeadCoach() || (Array.isArray(me()?.allowedTabs) && me().allowedTabs.includes("porteros"));
  if (tab === "tacticas") {
    if (isCoach()) return true;
    const list = me()?.allowedTabs;
    return Array.isArray(list) && list.includes("tacticas");
  }
  const list = me()?.allowedTabs;
  return !Array.isArray(list) || !list.length || list.includes(tab);
};
function defaultTabForRole(rk) {
  if (rk === "coach") return "cuaderno";
  if (rk === "goalkeeper_coach") return "porteros";
  if (rk === "photographer") return "fotos";
  return "partidos";
}
// Staff = no juegan (entrenador, entrenador de porteros, fotógrafo e invitado): si además es jugador o portero, sigue jugando
const STAFF = ["Entrenador", "Entrenador de porteros", "Fotógrafo", "Invitado"];
const isStaff = (p) => {
  if (!p) return false;
  if (hasRole(p, "player") || hasRole(p, "goalkeeper")) return false;
  if (hasRole(p, "admin") && !STAFF.includes(p.position)) return false;
  return STAFF.includes(p.position) || hasRole(p, "coach") || hasRole(p, "goalkeeper_coach") || hasRole(p, "photographer") || hasRole(p, "guest");
};
const isPhotographer = () => viewAsRole() ? viewAsRole() === "photographer" : (me()?.position === "Fotógrafo" || hasRole(me(), "photographer") || hasPerm("canUploadPhotos"));
const sortedPlayers = () => [...S.players.values()].sort((a, b) =>
  isStaff(a) - isStaff(b) || (a.position === "Fotógrafo") - (b.position === "Fotógrafo") || (parseInt(a.number) || 999) - (parseInt(b.number) || 999));

// Cierre de votación: día/hora configurados de la semana del partido (por defecto miércoles 20:00).
// Si el partido es antes de ese momento, la votación cierra al empezar el partido.
function computeDeadline(d, cfg = S.cfg) {
  if (!d) return null;
  const isoDow = (d.getDay() + 6) % 7; // lunes = 0
  const dl = new Date(d);
  dl.setDate(d.getDate() - isoDow + (Number(cfg.pollWeekday || 3) - 1));
  dl.setHours(Number(cfg.pollHour ?? 20), 0, 0, 0);
  return dl > d ? new Date(d) : dl;
}
function countdown(dl) {
  if (!dl) return "";
  const ms = dl - Date.now();
  if (ms <= 0) return "🔒 Votación cerrada";
  const h = Math.floor(ms / 36e5), d = Math.floor(h / 24), m = Math.floor((ms % 36e5) / 6e4);
  return `⏳ Cierra ${cap(fmtDay(dl))} a las ${fmtTime(dl)} · quedan ${d ? d + "d " : ""}${h % 24}h ${m}m`;
}

// ---------- camiseta SVG (la equipación del equipo) ----------
let jid = 0;
function jersey(p, { size = 200 } = {}) {
  const id = "j" + (++jid);
  const coach = isStaff(p);
  const gk = !coach && (p?.position === "Portero" || p?.role === "goalkeeper" || ["sinuhe-11", "llorens-19"].includes(p?.id));
  const name = String(p.name || "").toUpperCase();
  const num = String(p.number ?? "");
  const nameSize = Math.min(26, 170 / Math.max(4, name.length * 0.56));
  const numSize = num.length > 2 ? 64 : 92;
  const shirt = "M62 12 L38 20 L4 52 L24 88 L44 76 L44 214 L156 214 L156 76 L176 88 L196 52 L162 20 L138 12 Q100 34 62 12 Z";
  const ink = gk ? "#111" : "#fff";
  const strokeInk = coach ? "none" : gk ? "#fff" : "#e6196b";
  return `<svg class="jersey" viewBox="0 0 200 222" width="${size}" role="img" aria-label="Camiseta ${esc(name)} ${esc(num)}">
  <defs>
    <clipPath id="${id}c"><path d="${shirt}"/></clipPath>
    <pattern id="${id}p" width="16" height="16" patternUnits="userSpaceOnUse">
      <rect width="16" height="16" fill="#141416"/>
      <path d="M8 1 L15 8 L8 15 L1 8 Z" fill="none" stroke="#e6196b" stroke-width="1.8"/>
      <path d="M0 0 L16 16 M16 0 L0 16" stroke="#b51153" stroke-width="0.9" opacity=".65"/>
    </pattern>
    <pattern id="${id}web" width="22" height="22" patternUnits="userSpaceOnUse">
      <rect width="22" height="22" fill="#141416"/>
      <path d="M0 11 L7 4 L16 7 L22 0 M7 4 L11 15 L22 18 M0 20 L11 15 L6 22 M16 7 L19 16" fill="none" stroke="#e6196b" stroke-width="1.7" opacity=".9"/>
    </pattern>
  </defs>
  <g clip-path="url(#${id}c)">
    ${coach ? `
      <rect width="200" height="222" fill="#141414"/>
      <rect x="0" y="0" width="200" height="222" fill="url(#${id}p)" opacity=".18"/>
      <path d="M62 12 Q100 34 138 12" stroke="#d4af37" stroke-width="7" fill="none"/>
      <path d="M4 52 L24 88" stroke="#d4af37" stroke-width="7"/><path d="M196 52 L176 88" stroke="#d4af37" stroke-width="7"/>`
    : gk ? `
      <rect width="200" height="222" fill="#f7f5f2"/>
      <rect x="78" y="0" width="44" height="222" fill="url(#${id}p)"/>
      <rect x="44" y="0" width="12" height="222" fill="url(#${id}p)"/>
      <rect x="144" y="0" width="12" height="222" fill="url(#${id}p)"/>
      <path d="M0 0 L44 0 L44 80 L0 80 Z" fill="url(#${id}p)"/><path d="M156 0 L200 0 L200 80 L156 80 Z" fill="url(#${id}p)"/>
      <path d="M62 12 Q100 34 138 12" stroke="#141416" stroke-width="7" fill="none"/>
      <path d="M4 52 L24 88" stroke="#141416" stroke-width="6"/><path d="M196 52 L176 88" stroke="#141416" stroke-width="6"/>`
    : `
      <rect width="200" height="222" fill="#151518"/>
      <path d="M0 0 L54 0 L46 92 L0 92 Z" fill="url(#${id}web)"/>
      <path d="M146 0 L200 0 L200 92 L154 92 Z" fill="url(#${id}web)"/>
      <path d="M62 12 Q100 34 138 12" stroke="#f7f5f2" stroke-width="7" fill="none"/>
      <path d="M4 52 L24 88" stroke="#f7f5f2" stroke-width="6"/><path d="M196 52 L176 88" stroke="#f7f5f2" stroke-width="6"/>`}
  </g>
  <path d="${shirt}" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="2"/>
  <text x="100" y="72" text-anchor="middle" font-family="Bebas Neue, Impact, sans-serif" font-size="${nameSize}" fill="${ink}"
    stroke="${strokeInk}" stroke-width="${gk ? 3 : 2}" paint-order="stroke">${esc(name)}</text>
  <text x="100" y="${coach ? 160 : 168}" text-anchor="middle" font-family="Bebas Neue, Impact, sans-serif" font-size="${numSize}" fill="${ink}"
    stroke="${strokeInk}" stroke-width="${gk ? 5 : 3}" paint-order="stroke">${esc(num)}</text>
  ${coach ? `<text x="100" y="192" text-anchor="middle" font-family="Bebas Neue, sans-serif" font-size="16" fill="#d4af37">${p.position === "Fotógrafo" ? "FOTÓGRAFO" : "ENTRENADOR"}</text>` : ""}
</svg>`;
}

// ---------- arranque ----------
onAuthStateChanged(auth, async (user) => {
  if (!user) { signInAnonymously(auth).catch((e) => fatal("No se pudo conectar: " + e.message)); return; }
  // Limpiar suscripciones anteriores si se cambia de cuenta
  S.unsub.forEach((u) => { try { u(); } catch (_) {} });
  S.unsub = [];
  if (S.coachUnsub) { try { S.coachUnsub(); } catch (_) {} S.coachUnsub = null; }
  S.coachBook = null;
  started = false;
  S.uid = user.uid;
  S.email = user.email || null;
  S.isAnon = !!user.isAnonymous;
  S.me = null;
  registerSW();
  try {
    const u = await getDoc(doc(db, "users", S.uid));
    if (u.exists()) S.me = u.data().playerId;
  } catch (e) { return fatal(e.message); }
  S.unsub.push(onSnapshot(collection(db, "players"), (snap) => {
    S.players = new Map(snap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
    S.loaded.players = true;
    syncCoachBookSubscription();
    if (!S.players.size) $app.innerHTML = `<div class="card empty">Todavía no hay jugadores. El administrador debe ejecutar el paso “Inicializar” de la guía.</div>`;
    route();
  }, (e) => fatal(e.message)));
});

function fatal(msg) { $app.innerHTML = `<div class="card"><h3>Error</h3><p class="muted">${esc(msg)}</p></div>`; }

let started = false;
function route() {
  if (!S.players.size) return;
  if (S.me && !S.players.get(S.me)) S.me = null; // el admin ha borrado el jugador
  const mine = S.me && S.players.get(S.me);
  if (mine && mine.uid === S.uid) S.justClaimed = null; // el servidor ya confirma la elección
  // el admin ha liberado el usuario (si tiene correo vinculado, puede entrar desde varios dispositivos a la vez)
  if (mine && !mine.email && mine.uid !== S.uid && !(S.justClaimed === S.me && !mine.uid)) S.me = null;
  if (!S.me) { started = false; S.entered = false; $tabs.classList.add("hidden"); renderPick(); return; }
  if (!S.entered) { $tabs.classList.add("hidden"); renderWelcome(); return; }
  if (!started) { started = true; startMain(); }
  render();
}

const APP_VERSION = "1.13";
const ICONS_VERSION = "4";
const IS_BETA = /\/beta(\/|$)/.test(location.pathname);
const cmpVer = (a, b) => {
  const pa = String(a || "0").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = String(b || "0").split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
};
let pendingUpdate = null;

async function showPatchNotes(force = false) {
  try {
    if (!isAdmin()) return;
    const seen = localStorage.getItem("gofc-seen-v");
    if (!force && seen === APP_VERSION) return;
    if (!force && ($modal.open || S.uploading)) return;
    const res = await fetch(`./version.json?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return;
    const info = await res.json();
    const list = Array.isArray(info.changes) && info.changes.length ? info.changes : (info.notes ? [info.notes] : []);
    if (!list.length) { localStorage.setItem("gofc-seen-v", APP_VERSION); return; }
    localStorage.setItem("gofc-seen-v", APP_VERSION);
    openModal(`<div class="patch-modal">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
        <span class="tag gold">✨ PARCHE v${esc(info.version || APP_VERSION)}</span>
        <span class="muted small">Game Over FC</span>
      </div>
      <h3 style="margin-top:10px;font-size:26px;color:var(--gold)">¡Novedades de la actualización!</h3>
      <ul class="patch-list">${list.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>
      <div class="acts"><button type="button" class="btn primary block" data-act="close">¡Genial, vamos! ⚽</button></div>
    </div>`);
  } catch (e) { console.warn("patch notes:", e); }
}

async function applyFullUpdate(remote) {
  if ($modal.open || S.uploading) {
    pendingUpdate = remote;
    return;
  }
  const guardKey = `gofc-updated-${remote.version}`;
  if (sessionStorage.getItem(guardKey)) return;
  sessionStorage.setItem(guardKey, "1");
  let ov = document.getElementById("updOverlay");
  if (!ov) {
    ov = document.createElement("div");
    ov.id = "updOverlay";
    ov.className = "upd-overlay";
    ov.innerHTML = `<div class="card hero upd-box">
      <div class="welcome-ring splash-pulse"><img src="icons/logo.png?v=5" alt="Game Over FC" class="welcome-logo"></div>
      <div class="bebas splash-title">ACTUALIZANDO APP</div>
      <div class="splash-sub">Actualizando a la última versión (v${esc(remote.version)}), espere…</div>
      <div class="splash-bar"><i></i></div>
    </div>`;
    document.body.appendChild(ov);
  }
  try {
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== "gofc-fonts").map((k) => caches.delete(k)));
    }
    if (S.swReg) {
      await S.swReg.update().catch(() => {});
      if (S.swReg.waiting) S.swReg.waiting.postMessage("SKIP_WAITING");
    }
  } catch (e) { console.warn("update:", e); }
  setTimeout(() => location.reload(), 900);
}

async function checkForUpdates(manual = false) {
  try {
    S.swReg?.update().catch(() => {});
    const res = await fetch(`./version.json?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return;
    const remote = await res.json();
    if (remote?.version && String(remote.version) !== APP_VERSION) {
      // Si el modo borrador está activo, solo los admins actualizan para probar antes de publicar a todos
      const pubV = S.cfg?.publishedVersion ? String(S.cfg.publishedVersion) : "";
      if (!IS_BETA && S.cfg?.holdUpdates && !isAdmin() && (!pubV || cmpVer(remote.version, pubV) > 0)) {
        if (manual) toast(`✅ Estás en la versión estable (v${APP_VERSION})`);
        return;
      }
      return applyFullUpdate(remote);
    }
    // Aviso puntual en iPhone si cambian los iconos de inicio (en Android Chrome los actualiza solo desde manifest.json)
    const savedIcons = localStorage.getItem("gofc-icons-v");
    const remoteIcons = String(remote?.iconsVersion || ICONS_VERSION);
    if (savedIcons && savedIcons !== remoteIcons && isIOS() && isStandalone()) {
      localStorage.setItem("gofc-icons-v", remoteIcons);
      toast("✨ Hay un icono nuevo: en iPhone borra el acceso directo y vuelve a añadirlo desde Safari (no pierdes tus datos).");
    } else if (!savedIcons) {
      localStorage.setItem("gofc-icons-v", remoteIcons);
    }
    if (manual) toast(`✅ Tienes la última versión (v${APP_VERSION})`);
  } catch (e) {
    if (manual) toast("No se pudo comprobar la versión ahora");
  }
}

async function registerSW() {
  if ("serviceWorker" in navigator) {
    try { S.swReg = await navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }); } catch (e) { console.warn(e); }
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController || reloading || $modal.open || S.uploading) return;
      if (!IS_BETA && S.cfg?.holdUpdates && !isAdmin()) return;
      reloading = true; location.reload();
    });
  }
  checkForUpdates();
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkForUpdates(); });
  window.addEventListener("pageshow", (e) => { if (e.persisted) checkForUpdates(); });
  setInterval(checkForUpdates, 15 * 60 * 1000);
}

// ---------- pantalla de bienvenida / inicio de sesión ----------
function renderWelcome() {
  const p = me();
  if (!p) return;
  const prof = getPlayerProfile(p);
  const hasPhoto = (!isStaff(p) && /^\d+$/.test(String(p.number || "").trim())) || p.id === "toni-dt";
  const sub = isStaff(p)
    ? `${esc(p.position)} · GAME OVER FC`
    : `Dorsal #${esc(p.number)} · ${esc(prof.posFull)} (${esc(prof.pos)}) · GAME OVER FC`;
  const imgJpg = `players/${p.id}.jpg?v=97`;
  const imgWebp = `players/${p.id}.webp`;
  $app.innerHTML = `
    <div class="welcome-screen">
      <div class="card hero welcome-card glow-card">
        <div class="welcome-ring"><img src="icons/logo.png?v=5" alt="Game Over FC" class="welcome-logo"></div>
        <span class="tag gold">PLANTILLA 26/27 · ${esc(prof.pos)}</span>
        ${hasPhoto ? `
          <div class="welcome-stage ${prof.pose}">
            <div class="welcome-rays" aria-hidden="true"></div>
            <img src="${imgJpg}" alt="${esc(p.name)}" class="welcome-portrait fifa-portrait" loading="eager" onerror="if(!this.dataset.fb){this.dataset.fb=1;this.src='${imgWebp}';}else{this.style.display='none';this.nextElementSibling.style.display='block';}">
            <div class="welcome-jersey" style="display:none">${jersey(p, { size: 210 })}</div>
            <div class="welcome-mini-jersey">${jersey(p, { size: 68 })}</div>
          </div>` : `<div class="welcome-jersey">${jersey(p, { size: 224 })}</div>`}
        <h2 class="welcome-name">${esc(p.name)}</h2>
        ${p.fullName && p.fullName.toUpperCase() !== String(p.name).toUpperCase() ? `<div class="welcome-full">${esc(p.fullName)}</div>` : ""}
        <div class="muted small" style="margin-top:4px">${sub}</div>
        ${p.role && p.role !== "player" ? `<div style="margin-top:8px"><span class="tag ${p.role === "admin" ? "wine" : "gold"}">${esc(roleLabel(p.role))}</span></div>` : ""}
        ${p.suspendedMatches > 0 ? `<div class="banner" style="margin-top:10px;border-color:rgba(255,77,109,.55);background:rgba(255,77,109,.15);justify-content:center;text-align:center">🟥 Sancionado: te ${p.suspendedMatches === 1 ? "queda 1 partido" : `quedan ${p.suspendedMatches} partidos`} de suspensión${p.suspendedJornadas?.length ? ` (${p.suspendedJornadas.map((j) => "J" + j).join(", ")})` : ""}.</div>` : ""}
        ${p.email ? `<div class="muted small" style="margin-top:8px">📧 ${esc(p.email)}</div>` : ""}
        <button class="btn primary block welcome-btn" data-act="enter-app">⚽ Iniciar sesión</button>
        <div style="margin-top:10px;display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
          <button type="button" class="btn sm" data-act="link-email">${p.email ? "📧 Cambiar mi correo" : "📧 Añadir mi correo (PC / tablet)"}</button>
          <button type="button" class="btn sm ghost" data-act="logout">🚪 Cambiar de usuario</button>
        </div>
      </div>
    </div>
    <button type="button" class="welcome-version" data-act="check-update" title="Comprobar actualizaciones">v${APP_VERSION}</button>`;
}

// ---------- login / vinculación multidispositivo SOLO con correo (sin contraseña) ----------
function linkEmailModal() {
  const cur = me()?.email || "";
  openModal(`<form data-form="link-email">
    <h3>📧 Tu correo electrónico</h3>
    <p class="muted small">Guarda tu correo en tu perfil y podrás entrar con <b>solo escribir tu correo (sin contraseña)</b> desde el PC, tablet o cualquier móvil.</p>
    <label>Correo electrónico</label><input type="email" name="email" required placeholder="tunombre@gmail.com" autocomplete="email" value="${esc(cur)}">
    <div class="acts"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary" type="submit">Guardar correo</button></div>
  </form>`);
}

function emailLoginModal() {
  openModal(`<form data-form="email-login">
    <h3>📧 Entrar con mi correo</h3>
    <p class="muted small">Escribe el correo electrónico que tienes asignado en tu perfil (no necesitas contraseña).</p>
    <label>Correo electrónico</label><input type="email" name="email" required placeholder="tunombre@gmail.com" autocomplete="email">
    <div class="acts"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary" type="submit">Entrar ⚽</button></div>
  </form>`);
}

// ---------- selección de usuario ----------
function renderPick() {
  const list = sortedPlayers();
  $app.innerHTML = `
    <div class="card hero" style="text-align:center;margin-bottom:14px">
      <div style="font-weight:700;margin-bottom:6px">💻 ¿Entras desde PC, tablet u otro móvil?</div>
      <p class="muted small" style="margin:0 0 10px">Escribe solo tu correo electrónico y entrarás directamente en tu perfil (sin contraseña).</p>
      <button type="button" class="btn primary block" data-act="email-login">📧 Entrar con mi correo</button>
    </div>
    <div class="section-title"><h2>¿Primera vez? ¿Quién eres?</h2></div>
    <p class="muted small">Elige tu camiseta. Después podrás añadir tu correo para entrar desde cualquier dispositivo.</p>
    <div class="pick-grid">
      ${list.map((p) => `
        <div class="pick ${p.uid ? "taken" : ""}" data-act="pick" data-id="${p.id}">
          ${p.uid ? `<span class="lock">🔒 Ocupado</span>` : ""}
          ${jersey(p)}
          <div class="lbl">${esc(p.fullName || p.name)}</div>
        </div>`).join("")}
    </div>
    <button type="button" class="welcome-version" data-act="check-update" title="Comprobar actualizaciones">v${APP_VERSION}</button>`;
}

async function claim(pid) {
  const p = S.players.get(pid);
  if (!p || p.uid) return toast("Ese jugador ya está elegido");
  const ok = await confirmBox(`¿Eres <b>${esc(p.name)}</b> (#${esc(p.number)})?`, "Esta elección es definitiva en este móvil. Solo un administrador puede cambiarla.");
  if (!ok) return;
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, "players", pid);
      const snap = await tx.get(ref);
      if (!snap.exists() || snap.data().uid) throw new Error("taken");
      tx.update(ref, { uid: S.uid, claimedAt: serverTimestamp() });
      tx.set(doc(db, "users", S.uid), { playerId: pid, createdAt: serverTimestamp() });
    });
    S.me = pid;
    S.justClaimed = pid;
    S.entered = true;
    const local = S.players.get(pid);
    if (local) local.uid = S.uid; // actualizar ya la copia local, sin esperar al servidor
    S.tab = "partidos";
    window.scrollTo(0, 0);
    toast(`¡Bienvenido, ${p.name}! ⚽`);
    route();
  } catch (e) {
    toast(e.message === "taken" ? "Alguien ya ha elegido ese jugador" : "No se pudo guardar: " + e.message);
  }
}

// Guardar credenciales mínimas en IndexedDB para votar desde el botón de la notificación sin abrir la app
function syncSwAuth(clear = false) {
  try {
    const req = indexedDB.open("gofc-sw-db", 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains("kv")) req.result.createObjectStore("kv");
    };
    req.onsuccess = () => {
      const idb = req.result;
      try {
        const tx = idb.transaction("kv", "readwrite");
        const st = tx.objectStore("kv");
        if (clear || !S.me || !auth.currentUser?.refreshToken) st.delete("auth");
        else st.put({
          playerId: S.me,
          refreshToken: auth.currentUser.refreshToken,
          apiKey: self.FIREBASE_CONFIG.apiKey,
          projectId: self.FIREBASE_CONFIG.projectId,
        }, "auth");
        tx.oncomplete = () => idb.close();
        tx.onerror = () => idb.close();
      } catch (_) { idb.close(); }
    };
  } catch (_) {}
}

function tryPendingQuickVote() {
  if (!S.pendingQv) return;
  const { kind, id, v } = S.pendingQv;
  const list = kind === "match" ? S.matches : S.trainings;
  if (!list.find((x) => x.id === id)) return;
  S.pendingQv = null;
  vote(kind, id, v);
}

// ---------- pantalla principal ----------
function startMain() {
  syncSwAuth();
  S.unsub.push(onSnapshot(collection(db, "matches"), (s) => {
    S.matches = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) =>
      ((toDate(a.date)?.getTime() ?? 9e15) - (toDate(b.date)?.getTime() ?? 9e15)) || ((a.jornada ?? 999) - (b.jornada ?? 999)));
    S.loaded.matches = true;
    tryPendingQuickVote();
    if ($modal.open) refreshMatchModal();
    render();
  }));
  S.unsub.push(onSnapshot(collection(db, "trainings"), (s) => {
    S.trainings = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (toDate(b.date) ?? 0) - (toDate(a.date) ?? 0));
    tryPendingQuickVote();
    render();
  }));
  S.unsub.push(onSnapshot(doc(db, "config", "app"), (s) => { if (s.exists()) Object.assign(S.cfg, s.data()); render(); }));
  S.unsub.push(onSnapshot(doc(db, "config", "clasificacion"), (s) => { S.clas = s.exists() ? s.data() : null; render(); }));
  S.unsub.push(onSnapshot(doc(db, "config", "calendario_liga"), (s) => { S.leagueCal = s.exists() ? s.data() : null; render(); }));
  S.unsub.push(onSnapshot(doc(db, "config", "goleadores_liga"), (s) => { S.leagueScorers = s.exists() ? s.data() : null; render(); }));
  S.unsub.push(onSnapshot(doc(db, "config", "bet_custom"), (s) => { S.betCustom = s.exists() ? s.data() : null; render(); }));
  S.unsub.push(onSnapshot(doc(db, "config", "sync_request"), (s) => { S.syncReq = s.exists() ? s.data() : null; render(); }));
  S.unsub.push(onSnapshot(doc(db, "config", "tactics"), (s) => { S.tacticsDoc = s.exists() ? s.data() : null; render(); }));
  S.unsub.push(onSnapshot(doc(db, "config", "roles"), (s) => { S.rolesDoc = s.exists() ? s.data() : null; render(); }));
  S.unsub.push(onSnapshot(doc(db, "config", "coach_book_access"), (s) => {
    S.coachAccess = s.exists() ? s.data() : { readers: [] };
    syncCoachBookSubscription();
    render();
  }));
  // Valoraciones ANÓNIMAS: matches/{partido}/ratings/{código aleatorio}. Solo mi móvil sabe cuál es mi código
  // (users/{uid}.ratingKeys, que solo puede leer el propio usuario).
  S.unsub.push(onSnapshot(doc(db, "users", S.uid), (s) => { S.myKeys = s.data()?.ratingKeys || {}; render(); refreshMatchModal(); }));
  S.unsub.push(onSnapshot(collectionGroup(db, "ratings"), (snap) => {
    const map = new Map();
    for (const d of snap.docs) {
      const mid = d.ref.parent.parent.id;
      if (!map.has(mid)) map.set(mid, []);
      map.get(mid).push({ key: d.id, ...d.data() });
    }
    S.ratings = map;
    render(); refreshMatchModal();
  }, (e) => console.warn("valoraciones:", e.message)));
  // Fotos: albums/{partido} = { count, cover, updatedAt } (las fotos se cargan al abrir el álbum)
  S.unsub.push(onSnapshot(collection(db, "albums"), (snap) => {
    S.albums = Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
    for (const id of S.photos.keys()) if ((S.albums[id]?.count || 0) !== S.photos.get(id).length) S.photos.delete(id); // recargar si cambió
    if (S.tab === "fotos" && S.albumOpen && !S.photos.has(S.albumOpen)) loadAlbum(S.albumOpen);
    render();
  }, (e) => console.warn("fotos:", e.message)));
  // Multas
  S.unsub.push(onSnapshot(collection(db, "fines"), (snap) => {
    S.fines = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (toDate(b.date) ?? 0) - (toDate(a.date) ?? 0));
    render();
  }, (e) => console.warn("multas:", e.message)));
  S.unsub.push(onSnapshot(doc(db, "config", "fines"), (d) => { S.fineTypes = d.exists() ? d.data().types || [] : null; S.fineGoal = d.exists() ? d.data().goal : null; render(); }));
  // Fantasy: matches/{partido}/predictions/{jugador}
  S.unsub.push(onSnapshot(collectionGroup(db, "predictions"), (snap) => {
    const map = new Map();
    for (const d of snap.docs) {
      const mid = d.ref.parent.parent.id;
      if (!map.has(mid)) map.set(mid, new Map());
      map.get(mid).set(d.id, d.data());
    }
    S.preds = map;
    render();
  }, (e) => console.warn("fantasy:", e.message)));
  setupForegroundPush();
  setTimeout(() => notifPrompt(), 1500);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") setTimeout(() => notifPrompt(), 800); });
  const qp = new URLSearchParams(location.search);
  const ack = qp.get("ack");
  const qTab = qp.get("tab");
  const qv = qp.get("qv");
  if (ack) updateDoc(doc(db, "pushRequests", ack), { [`acks.${S.me}`]: serverTimestamp() }).catch(() => {});
  if (qTab && ["partidos", "entrenos", "fantasy", "tacticas", "fotos", "clasif", "cuaderno", "porteros"].includes(qTab) && canSeeTab(qTab)) {
    S.tab = qTab;
    S.entered = true;
  }
  if (qv) {
    const [qKind, qId, qVal] = qv.split(":");
    if (["match", "training"].includes(qKind) && qId && ["si", "tarde", "duda", "no"].includes(qVal)) {
      S.tab = qKind === "match" ? "partidos" : "entrenos";
      S.entered = true;
      S.pendingQv = { kind: qKind, id: qId, v: qVal };
      tryPendingQuickVote();
    }
  }
  if (ack || qTab || qv) history.replaceState(null, "", location.pathname);
  if (isAdmin()) {
    S.unsub.push(onSnapshot(collection(db, "tokens"), (snap) => { S.tokens = Object.fromEntries(snap.docs.map((d) => [d.data().playerId, d.data()])); render(); }, () => {}));
    S.unsub.push(onSnapshot(collection(db, "pushRequests"), (snap) => {
      S.pushReqs = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (toDate(b.createdAt) ?? new Date()) - (toDate(a.createdAt) ?? new Date()));
      render();
    }, () => {}));
  }
  clearInterval(S._tick); S._tick = setInterval(() => { if (!["admin"].includes(S.tab)) render(); }, 30000);
}

function renderTabs() {
  const all = [["partidos", "⚽", "Partidos"], ["entrenos", "🏃", "Entrenos"], ["cuaderno", "📓", "Cuaderno"], ["porteros", "🧤", "Porteros"], ["fantasy", "🎯", "Fantasy"], ["tacticas", "📋", "Tácticas"], ["fotos", "📷", "Fotos"], ["clasif", "🏆", "Clasif."], ["mas", "☰", "Más"]];
  const tabs = all.filter(([k]) => k === "mas" || canSeeTab(k));
  const inMore = ["mas", "perfil", "multas", "admin"].includes(S.tab);
  $tabs.classList.remove("hidden");
  morph($tabs, tabs.map(([k, ic, l]) => `<button class="${S.tab === k || (k === "mas" && inMore) ? "on" : ""}" data-act="tab" data-tab="${k}"><span class="ic">${ic}</span>${l}</button>`).join(""));
}

// ---------- pintado sin saltos ----------
// En vez de rehacer toda la pantalla, se compara con la anterior y solo se cambia lo que ha cambiado
// (así no parpadean las imágenes, no salta el scroll y no se cierran los desplegables).
function morph(el, html) {
  const tpl = document.createElement("div");
  tpl.innerHTML = html;
  patchChildren(el, tpl);
}
const nodeKey = (n) => n.nodeType === 1 ? (n.getAttribute("data-id") || "") + "|" + (n.getAttribute("data-act") || "") + "|" + (n.getAttribute("data-form") || "") : "";
function patchChildren(a, b) {
  const an = [...a.childNodes], bn = [...b.childNodes];
  bn.forEach((y, i) => {
    const x = an[i];
    if (!x) a.appendChild(y);
    else if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName || nodeKey(x) !== nodeKey(y)) a.replaceChild(y, x);
    else if (x.nodeType !== 1) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; }
    else {
      for (const { name, value } of [...y.attributes]) if (x.getAttribute(name) !== value) x.setAttribute(name, value);
      for (const { name } of [...x.attributes]) if (!y.hasAttribute(name) && !(name === "open" && x.nodeName === "DETAILS")) x.removeAttribute(name);
      if (x === document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(x.nodeName)) return; // no tocar lo que se está escribiendo
      patchChildren(x, y);
    }
  });
  for (let i = bn.length; i < an.length; i++) a.removeChild(an[i]);
}
let renderQueued = false;
function render() {
  if (renderQueued) return;
  renderQueued = true;
  setTimeout(() => { renderQueued = false; paint(); }, 25); // agrupa varias actualizaciones seguidas en un solo pintado
}
let lastViewKey = "";
function paint() {
  if (!S.me || !S.entered) return;
  if (IS_BETA && !isAdmin()) {
    $tabs.classList.add("hidden");
    morph($app, `<div class="card hero" style="text-align:center;margin-top:24px">
      <div style="font-size:44px;margin-bottom:8px">🧪</div>
      <h2>Entorno Beta (solo admins)</h2>
      <p class="muted">Esta versión es un laboratorio de pruebas para administradores antes de publicar cambios.</p>
      <a class="btn primary block" href="../" style="margin-top:12px">⚽ Ir a la app oficial</a>
    </div>`);
    return;
  }
  if (S.tab === "admin" && !isAdmin()) S.tab = "partidos";
  if (!canSeeTab(S.tab)) {
    const first = ["cuaderno", "porteros", "fotos", "partidos", "entrenos", "fantasy", "tacticas", "clasif", "mas"].find((t) => canSeeTab(t));
    S.tab = first || "mas";
  }
  renderTabs();
  const views = { partidos: viewMatches, entrenos: viewTrainings, cuaderno: viewCoachBook, porteros: viewGoalkeepers, fantasy: viewFantasy, tacticas: viewTactics, fotos: viewPhotos, clasif: viewClas, mas: viewMore, perfil: viewProfile, multas: viewFines, admin: viewAdmin };
  const ready = S.loaded.matches && S.loaded.players;
  const betaBanner = IS_BETA ? `<div class="beta-bar"><span>🧪 <b>ENTORNO BETA</b> · v${APP_VERSION} (solo pruebas)</span><a class="btn sm" href="../">Salir a oficial</a></div>` : "";
  const va = viewAsRole();
  const viewAsBanner = va ? `<div class="viewas-bar">
    <span>👁️ <b>Viendo como:</b> ${esc(roleLabel(va))}</span>
    <div style="display:flex;gap:6px;align-items:center">
      <select data-view-as style="width:auto;padding:4px 8px;font-size:12px">
        ${Object.values(getAllRoles()).map((r) => `<option value="${esc(r.key)}" ${va === r.key ? "selected" : ""}>${esc(r.label)}</option>`).join("")}
      </select>
      <button type="button" class="btn sm" data-act="view-as-clear">✕ Salir</button>
    </div>
  </div>` : "";
  const viewKey = `${S.tab}|${va || ""}|${S.matchTab || "go"}|${S.clasTab || "liga"}|${S.fxTab || "quinteto"}|${S.adminTab || ""}|${S.albumOpen || ""}|${S.leagueJornada || ""}`;
  morph($app, betaBanner + viewAsBanner + (ready ? views[S.tab]() : skeletonView()));
  if (ready && S.tab === "tacticas") bindTacticsBoard({ S, render });
  if (ready && S.tab === "admin" && S.adminTab === "carteles") {
    const cv = document.getElementById("posterCanvas");
    if (cv) renderPosterCanvas(cv, { S, sortedPlayers, isStaff, teamCrest, pname, matchRatings });
  }
  if (ready && viewKey !== lastViewKey) {
    lastViewKey = viewKey;
    $app.classList.remove("view-anim");
    void $app.offsetWidth;
    $app.classList.add("view-anim");
  }
}

function notifBanner() {
  const st = notifState();
  if (st === "on" || st === "unsupported") return "";
  return `<div class="banner">${st === "denied" ? "🔕 Tienes las notificaciones bloqueadas." : st === "ios-install" ? "📲 Instala la app para recibir avisos." : "🔔 Activa los avisos para no perderte nada."}<button class="btn sm primary" data-act="${st === "off" ? "notif" : "notif-help"}">${st === "off" ? "Activar" : "Cómo"}</button></div>`;
}

function suspensionBanner() {
  const p = me();
  if (!p || !(p.suspendedMatches > 0)) return "";
  const n = p.suspendedMatches;
  const js = p.suspendedJornadas?.length ? ` (${p.suspendedJornadas.map((j) => "J" + j).join(", ")})` : "";
  const ret = toDate(p.returnMatchDate);
  const retTxt = ret ? ` Vuelves el ${fmtShort(ret)}.` : "";
  return `<div class="banner" style="border-color:rgba(255,77,109,.55);background:linear-gradient(135deg,rgba(255,77,109,.22),rgba(157,15,81,.16))">🟥 <span><b>Estás sancionado:</b> te ${n === 1 ? "queda 1 partido" : `quedan ${n} partidos`} de suspensión${js}.${retTxt}</span></div>`;
}

// ----- votación (común a partidos y entrenos) -----
const isPollCoach = (p) => isStaff(p) && (p.id === "toni-dt" || ["Entrenador", "Entrenador de porteros"].includes(p.position) || hasRole(p, "coach") || hasRole(p, "goalkeeper_coach"));
const coachVotePill = (v) =>
  v === "si" ? `<span class="pc-pill ok">✅ Va</span>`
  : v === "tarde" ? `<span class="pc-pill late">⏰ Tarde</span>`
  : v === "duda" ? `<span class="pc-pill doubt">❓ Dudoso</span>`
  : v === "no" ? `<span class="pc-pill no">❌ No va</span>`
  : `<span class="pc-pill none">⏳ Sin votar</span>`;
const coachVoteText = (v) =>
  v === "si" ? "✅ Va" : v === "tarde" ? "⏰ Llega tarde" : v === "duda" ? "❓ Dudoso" : v === "no" ? "❌ No va" : "⏳ Sin votar";

function pollGuestsList(item) {
  const guestsMap = item.guests || {};
  const list = [];
  for (const [pid, arr] of Object.entries(guestsMap)) {
    if (!Array.isArray(arr)) continue;
    arr.forEach((gName, idx) => {
      const clean = String(gName || "").trim();
      if (clean) list.push({ pid, host: pname(pid), name: clean, idx });
    });
  }
  return list;
}

function pollBlock(kind, item) {
  const dl = toDate(item.pollDeadline);
  const votes = item.votes || {};
  const open = dl && dl > new Date();
  const mine = votes[S.me];
  const suspSet = new Set(kind === "match" ? (item.suspended || []) : []);
  const amSuspended = kind === "match" && suspSet.has(S.me);
  const mySuspN = me()?.suspendedMatches || 1;
  const eligible = sortedPlayers().filter((p) => p.position !== "Fotógrafo" && p.role !== "photographer" && p.role !== "guest" && p.perms?.canVote !== false && !suspSet.has(p.id));
  const coaches = eligible.filter(isPollCoach);
  const players = eligible.filter((p) => !isPollCoach(p));
  const yes = players.filter((p) => votes[p.id] === "si");
  const late = players.filter((p) => votes[p.id] === "tarde");
  const doubt = players.filter((p) => votes[p.id] === "duda");
  const no = players.filter((p) => votes[p.id] === "no");
  const none = players.filter((p) => !votes[p.id]);
  const suspNames = [...suspSet].filter((pid) => S.players.has(pid)).map((pid) => pname(pid));
  const total = yes.length + late.length + doubt.length + no.length || 1;
  const names = (arr) => arr.map((p) => `<span>${p.id === S.me ? "<b>" : ""}${esc(p.name)}${p.id === S.me ? "</b>" : ""}</span>`).join("") || `<span class="muted">—</span>`;
  const guestList = pollGuestsList(item);
  const canAddGuest = open && canDo("canVote", true) && !amSuspended && !(kind === "training" && item.suspended);
  return `<div class="poll">
    <div class="bebas" style="font-size:20px">${kind === "match" ? "¿Vas al partido?" : "¿Vienes al entreno?"}</div>
    ${amSuspended ? `<div class="banner" style="margin:8px 0;border-color:rgba(255,77,109,.55);background:rgba(255,77,109,.18)">🚫 <span><b>Sancionado para este partido.</b> Te ${mySuspN === 1 ? "queda 1 partido" : `quedan ${mySuspN} partidos`} de suspensión y no puedes votar asistencia.</span></div>`
      : canDo("canVote", true) ? `<div class="btns">
      <button class="btn yes ${mine === "si" ? "sel" : ""}" data-act="vote" data-kind="${kind}" data-id="${item.id}" data-v="si" ${open ? "" : "disabled"}>✅ Voy</button>
      <button class="btn late ${mine === "tarde" ? "sel" : ""}" data-act="vote" data-kind="${kind}" data-id="${item.id}" data-v="tarde" ${open ? "" : "disabled"}>⏰ Llego tarde</button>
      <button class="btn doubt ${mine === "duda" ? "sel" : ""}" data-act="vote" data-kind="${kind}" data-id="${item.id}" data-v="duda" ${open ? "" : "disabled"}>❓ Dudoso</button>
      <button class="btn no ${mine === "no" ? "sel" : ""}" data-act="vote" data-kind="${kind}" data-id="${item.id}" data-v="no" ${open ? "" : "disabled"}>❌ No voy</button>
    </div>` : `<p class="countdown" style="margin:6px 0">👀 Tu rol no tiene permiso para votar asistencia.</p>`}
    ${coaches.length ? `<div class="poll-coach">
      <div class="pc-head">👔 ${coaches.length > 1 ? "Entrenadores" : "Entrenador"}</div>
      <div class="pc-list">${coaches.map((c) => `<div class="pc-row">
        <span>${c.id === S.me ? "<b>" : ""}${esc(c.name)}${c.id === S.me ? "</b>" : ""}${coaches.length > 1 && c.position ? ` <small class="muted">(${esc(c.position)})</small>` : ""}</span>
        ${coachVotePill(votes[c.id])}
      </div>`).join("")}</div>
    </div>` : ""}
    <div class="poll-guests">
      <div class="pg-head">🤝 Amigos / Invitados ${guestList.length ? `<span class="pg-cnt">${guestList.length}</span>` : `<span class="muted small" style="font-weight:400;text-transform:none;letter-spacing:0">ninguno todavía</span>`}</div>
      ${guestList.length ? `<div class="pg-chips">${guestList.map((g) => {
        const canDel = (g.pid === S.me && open && !(kind === "training" && item.suspended)) || isAdmin();
        return `<span class="guest-chip"><span><b>${esc(g.name)}</b> <small class="muted">(con ${esc(g.host)})</small></span>${canDel ? `<button type="button" class="gc-del" title="Quitar amigo" data-act="guest-del" data-kind="${kind}" data-id="${item.id}" data-pid="${esc(g.pid)}" data-idx="${g.idx}">✕</button>` : ""}</span>`;
      }).join("")}</div>` : ""}
      ${canAddGuest ? `<form class="guest-form" data-form="poll-guest" data-kind="${kind}" data-id="${item.id}">
        <input name="guest" type="text" maxlength="40" placeholder="¿Traes algún amigo? Pon su nombre…" autocomplete="off">
        <button type="submit" class="btn sm primary">➕ Añadir</button>
      </form>` : ""}
    </div>
    <div class="bar"><div class="y" style="width:${(yes.length / total) * 100}%"></div><div class="l" style="width:${(late.length / total) * 100}%"></div><div class="d" style="width:${(doubt.length / total) * 100}%"></div><div class="n" style="width:${(no.length / total) * 100}%"></div></div>
    <div class="who">
      <div class="col"><b style="color:var(--ok)">Van (${yes.length})</b>${names(yes)}</div>
      <div class="col"><b style="color:var(--draw)">⏰ Tarde (${late.length})</b>${names(late)}</div>
      <div class="col"><b style="color:#38bdf8">❓ Dudosos (${doubt.length})</b>${names(doubt)}</div>
      <div class="col"><b style="color:var(--ko)">No van (${no.length})</b>${names(no)}</div>
      <div class="col"><b class="muted">Sin votar (${none.length})</b>${names(none)}</div>
    </div>
    ${kind === "match" && late.length ? `<p class="muted small" style="text-align:center;margin:6px 0 0;color:var(--draw)">⏰ Los que llegan tarde no se convocan de inicio (los mete el árbitro al llegar).</p>` : ""}
    ${suspNames.length ? `<p class="muted small" style="text-align:center;margin:8px 0 0;color:var(--ko)">🚫 Sancionados: <b>${esc(suspNames.join(", "))}</b></p>` : ""}
    <p class="countdown">${countdown(dl)}</p>
    ${isAdmin() ? `<button type="button" class="btn sm block wa-poll-btn" style="margin-top:8px" data-act="share-poll-wa" data-kind="${kind}" data-id="${item.id}">📲 Compartir resultado encuesta en WhatsApp</button>` : ""}
  </div>`;
}

function sharePollWhatsApp(kind, id) {
  if (!isAdmin()) return;
  const item = (kind === "match" ? S.matches : S.trainings).find((x) => x.id === id);
  if (!item) return;
  const votes = item.votes || {};
  const suspSet = new Set(kind === "match" ? (item.suspended || []) : []);
  const eligible = sortedPlayers().filter((p) => p.position !== "Fotógrafo" && p.role !== "photographer" && p.role !== "guest" && p.perms?.canVote !== false && !suspSet.has(p.id));
  const coaches = eligible.filter(isPollCoach);
  const players = eligible.filter((p) => !isPollCoach(p));
  const yes = players.filter((p) => votes[p.id] === "si");
  const late = players.filter((p) => votes[p.id] === "tarde");
  const doubt = players.filter((p) => votes[p.id] === "duda");
  const no = players.filter((p) => votes[p.id] === "no");
  const none = players.filter((p) => !votes[p.id]);
  const susp = [...suspSet].map((pid) => S.players.get(pid)).filter(Boolean);
  const guestList = pollGuestsList(item);
  const isGKPlayer = (p) => p.position === "Portero" || hasRole(p, "goalkeeper") || ["sinuhe-11", "llorens-19"].includes(p.id);
  const yesGK = yes.filter(isGKPlayer);
  const yesField = yes.filter((p) => !isGKPlayer(p));
  const d = toDate(item.date);
  const fmtLine = (p) => `• ${isStaff(p) ? p.position : "#" + p.number} ${p.name}`;
  const lines = [];
  if (kind === "match") {
    lines.push(`⚽ *CONVOCATORIA · GAME OVER FC*`);
    lines.push(`🆚 ${item.isHome !== false ? "Game Over FC vs " + item.rival : item.rival + " vs Game Over FC"}`);
    if (d) lines.push(`📅 ${cap(fmtDay(d))}${item.timeKnown ? " · " + fmtTime(d) : ""}`);
    if (item.venue) lines.push(`📍 ${item.venue}`);
  } else {
    lines.push(`🏃 *LISTA ENTRENO · GAME OVER FC*`);
    if (d) lines.push(`📅 ${cap(fmtDay(d))}${item.time ? " · " + item.time : ""}`);
    if (item.place) lines.push(`📍 ${item.place}`);
  }
  if (coaches.length) {
    lines.push("");
    lines.push(`👔 *${coaches.length > 1 ? "ENTRENADORES" : "ENTRENADOR"}:*`);
    lines.push(coaches.map((c) => `• ${c.name}: ${coachVoteText(votes[c.id])}`).join("\n"));
  }
  lines.push("");
  lines.push(`✅ *VAN (${yes.length})* — 🧤 ${yesGK.length} portero${yesGK.length === 1 ? "" : "s"} · ⚽ ${yesField.length} de campo:`);
  if (yesGK.length) lines.push(yesGK.map((p) => `🧤 #${p.number} ${p.name}`).join("\n"));
  if (yesField.length) lines.push(yesField.map(fmtLine).join("\n"));
  if (!yes.length) lines.push("• Nadie todavía");
  if (guestList.length) {
    lines.push("");
    lines.push(`🤝 *AMIGOS (${guestList.length}):*`);
    lines.push(guestList.map((g) => `• ${g.name} (con ${g.host})`).join("\n"));
  }
  if (late.length) {
    lines.push("");
    lines.push(`⏰ *LLEGAN TARDE (${late.length})*${kind === "match" ? " — _(no convocar, los mete el árbitro)_" : ""}:`);
    lines.push(late.map(fmtLine).join("\n"));
  }
  if (doubt.length) {
    lines.push("");
    lines.push(`❓ *DUDOSOS (${doubt.length}):*`);
    lines.push(doubt.map(fmtLine).join("\n"));
  }
  lines.push("");
  lines.push(`❌ *NO VAN (${no.length}):*`);
  lines.push(no.length ? no.map(fmtLine).join("\n") : "• Ninguno");
  if (susp.length) {
    lines.push("");
    lines.push(`🚫 *SANCIONADOS (${susp.length}):*`);
    lines.push(susp.map(fmtLine).join("\n"));
  }
  if (none.length) {
    lines.push("");
    lines.push(`⏳ *SIN RESPONDER (${none.length}):*`);
    lines.push(none.map(fmtLine).join("\n"));
  }
  const text = lines.join("\n");
  navigator.clipboard?.writeText(text).catch(() => {});
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  toast("📲 Lista copiada y lista para pegar en WhatsApp");
}

async function savePollGuest(form) {
  const kind = form.dataset.kind;
  const id = form.dataset.id;
  const col = kind === "match" ? "matches" : "trainings";
  const item = (kind === "match" ? S.matches : S.trainings).find((x) => x.id === id);
  if (!item || !(toDate(item.pollDeadline) > new Date())) return toast("La votación está cerrada");
  if (kind === "training" && item.suspended) return toast("🚫 Este entreno está suspendido");
  if (kind === "match" && (item.suspended || []).includes(S.me)) return toast("🚫 Estás sancionado para este partido");
  const inp = form.querySelector('[name="guest"]');
  const raw = String(inp?.value || "").trim().slice(0, 40);
  if (!raw) return toast("Escribe el nombre del amigo que traes");
  const cur = Array.isArray(item.guests?.[S.me]) ? [...item.guests[S.me]] : [];
  if (cur.length >= 10) return toast("Máximo 10 amigos por jugador");
  if (cur.some((x) => x.toLowerCase() === raw.toLowerCase())) return toast("Ese amigo ya está apuntado");
  cur.push(raw);
  try {
    await updateDoc(doc(db, col, id), { [`guests.${S.me}`]: cur });
    if (inp) inp.value = "";
    toast(`🤝 Amigo añadido: ${raw}`);
  } catch (e) { toast("No se pudo añadir: " + e.message); }
}

async function deletePollGuest(kind, id, pid, idx) {
  const col = kind === "match" ? "matches" : "trainings";
  const item = (kind === "match" ? S.matches : S.trainings).find((x) => x.id === id);
  if (!item) return;
  if (pid !== S.me && !isAdmin()) return toast("Solo puedes quitar tus propios invitados");
  if (!isAdmin() && !(toDate(item.pollDeadline) > new Date())) return toast("La votación ya está cerrada");
  const cur = Array.isArray(item.guests?.[pid]) ? [...item.guests[pid]] : [];
  if (idx < 0 || idx >= cur.length) return;
  const [removed] = cur.splice(idx, 1);
  try {
    await updateDoc(doc(db, col, id), { [`guests.${pid}`]: cur });
    toast(`Amigo quitado: ${removed}`);
  } catch (e) { toast("No se pudo quitar: " + e.message); }
}

async function vote(kind, id, v) {
  const col = kind === "match" ? "matches" : "trainings";
  const item = (kind === "match" ? S.matches : S.trainings).find((x) => x.id === id);
  if (!item || !(toDate(item.pollDeadline) > new Date())) return toast("La votación está cerrada");
  if (kind === "training" && item.suspended) return toast("🚫 Este entreno está suspendido");
  if (kind === "match" && (item.suspended || []).includes(S.me)) {
    const n = me()?.suspendedMatches || 1;
    return toast(`🚫 Estás sancionado (te ${n === 1 ? "queda 1 partido" : `quedan ${n} partidos`} de suspensión)`);
  }
  try {
    await updateDoc(doc(db, col, id), { [`votes.${S.me}`]: v });
    toast(v === "si" ? "¡Apuntado! 💪" : v === "tarde" ? "⏰ Apuntado como llegas tarde (no entras en convocatoria inicial)" : v === "duda" ? "❓ Apuntado como dudoso" : "Anotado, ¡otra vez será!");
  } catch (e) { toast("No se pudo votar: " + e.message); }
}

// ----- partidos -----
const resultOf = (m) => {
  if (m.golesGO == null || m.golesRival == null || m.golesGO === "" || m.golesRival === "") return null;
  const a = +m.golesGO, b = +m.golesRival;
  return a > b ? "W" : a < b ? "L" : "D";
};
const teams = (m) => m.isHome !== false ? ["GAME OVER FC", m.rival] : [m.rival, "GAME OVER FC"];
const GO_CREST = "crests/game-over-fc.png?v=5";
const CRESTS = {
  "atletico-salesiano": "Atlético Salesiano", "bar-ferrocarril-fs": "Bar Ferrocarril FS", "birrarreal-fs": "Birrarreal FS",
  "buena-onda-fs-b": 'Buena Onda FS "B"', "cd-santa-rosa-copisan": "C.D. Santa Rosa Copisan", "colpet-fs": "Colpet FS",
  "dkv-brownsea-fs": "DKV-Brownsea FS", "fc-racing-alcoy": "FC Racing Alcoy", "la-cuina-de-jairo": "La Cuina de Jairo",
  "pd-juan-xxiii-b": "PD Juan XXIII B", "sercomac-fc": "Sercomac FC", "tex-textiles-fs": "Tex-Textiles FS",
};
const crestImg = (src, cls = "") => {
  if (!src) return `<span class="crest-img ph ${cls}">⚽</span>`;
  const url = /^crests\//.test(src) && !src.includes("?v=") ? `${src}?v=5` : src;
  return `<img class="crest-img ${cls}" src="${esc(url)}" alt="" loading="lazy">`;
};
const crests = (m) => m.isHome !== false ? [GO_CREST, m.crest] : [m.crest, GO_CREST];
const score = (m) => resultOf(m) ? (m.isHome !== false ? `${m.golesGO} - ${m.golesRival}` : `${m.golesRival} - ${m.golesGO}`) : "vs";

// ----- goleadores -----
const goalsOf = (m) => Object.entries(m.goals || {}).filter(([, n]) => n > 0);
function scorersLine(m) {
  const g = goalsOf(m).sort((a, b) => b[1] - a[1]);
  if (!g.length) return "";
  return `<div class="scorers">⚽ ${g.map(([pid, n]) => `${esc(pname(pid))}${n > 1 ? ` <b>×${n}</b>` : ""}`).join(" · ")}</div>`;
}
// Clasificación de goleadores de la temporada
function scorersTable() {
  const out = {};
  for (const m of S.matches) for (const [pid, n] of goalsOf(m)) {
    (out[pid] ||= { goals: 0, matches: 0, base: 0 }); out[pid].goals += n; out[pid].matches++;
  }
  for (const p of S.players.values()) if (+p.goalsBase > 0) {
    (out[p.id] ||= { goals: 0, matches: 0, base: 0 }); out[p.id].goals += +p.goalsBase; out[p.id].base = +p.goalsBase;
  }
  return Object.entries(out).filter(([pid]) => S.players.has(pid))
    .sort((a, b) => b[1].goals - a[1].goals || a[1].matches - b[1].matches);
}
function playerAvatarHtml(pid, cls = "sc-av") {
  const p = S.players.get(pid);
  const num = esc(p?.number ?? "");
  return `<span class="${cls}"><img src="players/${esc(pid)}.jpg?v=1.13" alt="${esc(p?.name || "")}" loading="lazy" onerror="if(!this.dataset.fb){this.dataset.fb=1;this.src='players/${esc(pid)}.webp';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}"><span class="sc-av-fb" style="display:none">${num}</span></span>`;
}
function viewScorers() {
  const t = scorersTable();
  const total = S.matches.reduce((a, m) => a + (+m.golesGO || 0), 0);
  const assigned = t.reduce((a, [, v]) => a + v.goals, 0);
  if (!t.length) return `<div class="card empty">⚽ Todavía no hay goles apuntados.${isAdmin() ? "<br>Apúntalos al poner el resultado de cada partido (📝 Resultado y goleadores)." : ""}</div>`;
  const maxG = Math.max(1, t[0][1].goals);
  const podium = t.slice(0, 3);
  return `<div class="card podium podium-pro">${[1, 0, 2].filter((i) => podium[i]).map((i) => {
      const [pid, v] = podium[i]; const p = S.players.get(pid);
      const medal = ["🥇", "🥈", "🥉"][i];
      return `<div class="pod p${i + 1}" data-act="player" data-id="${pid}">
        <div class="pod-medal">${medal}</div>
        <div class="pod-photo">
          <img src="players/${esc(pid)}.jpg?v=1.13" alt="${esc(p?.name || "")}" loading="eager" onerror="if(!this.dataset.fb){this.dataset.fb=1;this.src='players/${esc(pid)}.webp';}else{this.style.display='none';}">
          <span class="pod-num bebas">#${esc(p?.number ?? "")}</span>
        </div>
        <div class="pod-name bebas">${esc(p?.name || "")}</div>
        <div class="pg">${v.goals}</div>
        <div class="small muted">${v.goals === 1 ? "gol" : "goles"}${v.matches ? ` · ${v.matches}p` : ""}</div>
      </div>`;
    }).join("")}</div>
    <div class="card" style="padding:6px 12px">
      ${t.map(([pid, v], i) => {
        const pct = Math.max(12, Math.round((v.goals / maxG) * 100));
        return `<div class="sc-row ${pid === S.me ? "meRow" : ""}" data-act="player" data-id="${pid}">
          <span class="rk">${["🥇", "🥈", "🥉"][i] || i + 1}</span>
          ${playerAvatarHtml(pid)}
          <div class="sc-mid">
            <div class="sc-top">
              <b>${esc(pname(pid))}</b> <span class="muted small">#${esc(S.players.get(pid)?.number ?? "")}</span>
              <span class="muted small" style="margin-left:auto">${v.matches ? `${v.matches} ${v.matches === 1 ? "partido" : "partidos"}` : ""}</span>
            </div>
            <div class="sc-bar"><div class="sc-bar-fill ${i === 0 ? "top" : ""}" style="width:${pct}%"></div></div>
          </div>
          <span class="avg hi">${v.goals}</span>
        </div>`;
      }).join("")}
    </div>
    <p class="muted small" style="text-align:center">${assigned} de ${total} goles del equipo apuntados</p>`;
}
function scorersInputs(m) {
  const list = sortedPlayers().filter((p) => !isStaff(p))
    .sort((a, b) => (m.votes?.[b.id] === "si") - (m.votes?.[a.id] === "si"));
  return `<div class="bebas" style="font-size:20px;margin-top:14px">⚽ ¿Quién ha marcado?</div>
    ${list.map((p) => `<div class="goal-edit"><span><b>${esc(p.name)}</b> <span class="muted small">#${esc(p.number)}</span>${m.votes?.[p.id] === "si" ? ` <span class="tag ok">fue</span>` : ""}</span>
      <span class="stepper"><button type="button" class="btn sm" data-act="g-minus">−</button><input type="number" name="g_${p.id}" min="0" max="30" value="${m.goals?.[p.id] || 0}"><button type="button" class="btn sm" data-act="g-plus">+</button></span></div>`).join("")}
    <p class="muted small" id="gsum"></p>`;
}
function goalsForm(mid) {
  const m = S.matches.find((x) => x.id === mid);
  openModal(`<form data-form="goals" data-id="${mid}">
    <h3>📝 Resultado · ${m.isHome !== false ? "vs" : "@"} ${esc(m.rival)}</h3>
    <div class="row2"><div><label>Goles Game Over</label><input type="number" min="0" name="golesGO" value="${esc(m.golesGO ?? "")}"></div>
      <div><label>Goles ${esc(m.rival)}</label><input type="number" min="0" name="golesRival" value="${esc(m.golesRival ?? "")}"></div></div>
    ${lineupInputs(m)}
    ${scorersInputs(m)}
    <div class="acts"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary" type="submit">Guardar</button></div>
  </form>`);
  drawCourt();
  updateGoalSum();
}
function updateGoalSum() {
  const f = $modal.querySelector("form"); const el = f?.querySelector("#gsum"); if (!el) return;
  const sum = [...f.querySelectorAll('input[name^="g_"]')].reduce((a, i) => a + (+i.value || 0), 0);
  const go = f.querySelector('input[name="golesGO"]');
  const exp = go && go.value !== "" ? +go.value : null;
  el.textContent = `Goles apuntados: ${sum}${exp != null ? ` de ${exp}` : ""}${exp != null && sum > exp ? " ⚠️ hay más goles que en el marcador" : ""}`;
}
const readGoals = (form) => {
  const goals = {};
  for (const [k, v] of new FormData(form).entries()) if (k.startsWith("g_") && +v > 0) goals[k.slice(2)] = Math.min(30, Math.floor(+v));
  return goals;
};
async function saveGoals(form) {
  const f = Object.fromEntries(new FormData(form));
  await updateDoc(doc(db, "matches", form.dataset.id), {
    golesGO: f.golesGO === "" ? null : +f.golesGO, golesRival: f.golesRival === "" ? null : +f.golesRival,
    goals: readGoals(form), lineup: readLineup(), votes: readAttendance(form, S.matches.find((x) => x.id === form.dataset.id)), updatedAt: serverTimestamp(),
  });
  toast("Resultado, asistentes, alineación y goleadores guardados ⚽");
}

function nextMatch() {
  const now = Date.now();
  return S.matches.find((m) => !resultOf(m) && (!toDate(m.date) || toDate(m.date).getTime() > now - 3 * 36e5));
}

function matchCountdownHtml(m) {
  const d = toDate(m.date);
  if (!d || resultOf(m)) return "";
  const target = m.timeKnown ? d.getTime() : new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0).getTime();
  const diff = target - Date.now();
  if (diff <= 0) return "";
  const s = Math.floor(diff / 1000);
  const days = Math.floor(s / 86400);
  const hrs = Math.floor((s % 86400) / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `<div class="cd-grid" data-cd="${target}">
    <div class="cd-box"><b data-u="d">${pad(days)}</b><span>DÍAS</span></div>
    <div class="cd-box"><b data-u="h">${pad(hrs)}</b><span>HRS</span></div>
    <div class="cd-box"><b data-u="m">${pad(mins)}</b><span>MIN</span></div>
    <div class="cd-box"><b data-u="s">${pad(secs)}</b><span>SEG</span></div>
  </div>`;
}

function clubHudHtml() {
  const go = (S.clas?.teams || []).find((t) => /game\s*over/i.test(t.name));
  const played = S.matches.filter(resultOf);
  const gf = played.reduce((a, m) => a + (+m.golesGO || 0), 0);
  if (!go && !played.length) return "";
  const form = (go?.form || "").slice(-5);
  return `<div class="club-hud" data-act="tab" data-tab="clasif">
    <div class="hud-item"><b>${go ? "#" + go.pos : "—"}</b><span>POSICIÓN</span></div>
    <div class="hud-item"><b>${go ? go.pts : "—"}</b><span>PUNTOS</span></div>
    <div class="hud-item"><b>${gf}</b><span>GOLES</span></div>
    <div class="hud-item"><div class="hud-form">${form ? [...form].map((x) => `<i class="f${x}">${x}</i>`).join("") : "—"}</div><span>RACHA</span></div>
  </div>`;
}

function matchCard(m, hero) {
  const d = toDate(m.date);
  const [h, a] = teams(m);
  const [ch, ca] = crests(m);
  const r = resultOf(m);
  return `<div class="card ${hero ? "hero glow-card" : ""}">
    <div style="display:flex;justify-content:space-between;align-items:center">
      <span class="tag ${hero ? "gold" : ""}">${hero ? "PRÓXIMO PARTIDO" : "PARTIDO"}${m.jornada ? " · JORNADA " + m.jornada : ""}</span>
      <span class="tag">${m.isHome !== false ? "🏠 Local" : "🚌 Visitante"}</span>
    </div>
    <div class="vs">
      <div class="team ${m.isHome !== false ? "go" : ""}">${crestImg(ch, "lg")}${esc(h)}</div>
      <div class="score ${r ? "res " + r : ""}">${score(m)}</div>
      <div class="team ${m.isHome === false ? "go" : ""}">${crestImg(ca, "lg")}${esc(a)}</div>
    </div>
    ${scorersLine(m)}
    ${cardsLine(m)}
    <div class="when">
      ${d ? `<div class="big">${cap(fmtDay(d))}</div>${m.timeKnown ? `<div>🕘 ${fmtTime(d)} h</div>` : `<div class="muted">Hora pendiente de publicar</div>`}` : `<div class="muted">Fecha por confirmar</div>`}
      ${m.venue ? `<div class="muted small">📍 ${esc(m.venue)}</div>` : ""}
      ${hero ? matchCountdownHtml(m) : ""}
      ${hero && d && !r ? `<button type="button" class="btn sm" style="margin-top:10px" data-act="add-cal" data-id="${m.id}">📅 Añadir a mi calendario</button>` : ""}
      ${isAdmin() ? `<button class="btn sm" style="margin-top:10px" data-act="date-edit" data-id="${m.id}">📅 Cambiar fecha y hora</button>${matchStarted(m) ? ` <button class="btn sm wine" style="margin-top:10px" data-act="goals" data-id="${m.id}">📝 Resultado</button>` : ""}` : ""}
    </div>
    ${m.pollDeadline ? pollBlock("match", m) : (!r ? `<p class="countdown">La votación de asistencia se abrirá cuando se publique la hora del partido.</p>` : "")}
  </div>`;
}

function viewMatches() {
  const mt = S.matchTab || "go";
  const toggle = `<div class="subtabs" style="margin-top:4px">${[["go", "⚽ Game Over"], ["liga", "📅 Toda la liga"]].map(([k, l]) => `<button class="btn sm ${mt === k ? "on" : ""}" data-act="mtab" data-tab="${k}">${l}</button>`).join("")}</div>`;
  if (mt === "liga") return `${notifBanner()}${toggle}${viewLeagueCalendar()}`;
  const nx = nextMatch();
  const played = S.matches.filter(resultOf);
  const W = played.filter((m) => resultOf(m) === "W").length, D = played.filter((m) => resultOf(m) === "D").length, L = played.length - W - D;
  const lp = lastPlayed();
  const lpRated = lp && !!myRating(lp.id);
  const syncUpd = S.leagueCal?.updatedAt || S.clas?.updatedAt;
  const latestTotw = getPublishedTotwWeeks(profileCtx())[0];
  const totwRecent = latestTotw && (!toDate(latestTotw.match.date) || (Date.now() - toDate(latestTotw.match.date).getTime()) < 7 * 86400000);
  const totwBanner = totwRecent ? `<button type="button" class="banner totw-banner ev-${latestTotw.event.theme}" data-act="go-totw" style="width:100%;text-align:left;cursor:pointer;margin-bottom:10px">
    <span style="font-size:24px">${latestTotw.event.icon}</span>
    <span style="flex:1"><b>¡Plantilla de la Semana (${esc(latestTotw.jLabel)} · ${esc(latestTotw.event.name)})!</b><br><span class="muted small">Entra a ver el 5 Ideal y las cartas especiales desbloqueadas →</span></span>
  </button>` : "";
  return `${notifBanner()}${totwBanner}
    ${toggle}
    ${syncUpd ? `<div style="text-align:center"><span class="sync-pill"><i></i>Liga sincronizada ${timeAgo(syncUpd)}</span></div>` : ""}
    ${clubHudHtml()}
    <div class="quick-strip">
      ${canSeeTab("fantasy") ? `<button type="button" class="qbtn" data-act="go-bet"><span>🎰</span>Over 365</button>` : ""}
      ${canSeeTab("entrenos") ? `<button type="button" class="qbtn" data-act="tab" data-tab="entrenos"><span>🏃</span>Entreno</button>` : ""}
      ${canSeeTab("clasif") ? `<button type="button" class="qbtn" data-act="tab" data-tab="clasif"><span>🏆</span>Clasif.</button>` : ""}
      ${canSeeTab("multas") ? `<button type="button" class="qbtn" data-act="tab" data-tab="multas"><span>🐷</span>Hucha</button>` : ""}
    </div>
    ${suspensionBanner()}
    ${canSeeTab("multas") ? pendingFinesBanner(S, finesOf) : ""}
    ${lp && !lpRated && wentTo(lp, S.me) ? `<div class="banner">⭐ ¿Qué tal fue contra ${esc(lp.rival)}? Valora a tus compañeros.<button class="btn sm primary" data-act="rate" data-id="${lp.id}">Valorar</button></div>` : ""}
    <div class="desktop-grid">
      <div>
        ${nx ? matchCard(nx, true) : `<div class="card empty">No hay partidos pendientes ahora mismo.</div>`}
      </div>
      <div>
        <div class="section-title" style="margin-top:4px"><h2>Temporada 26/27</h2><span class="muted small">${W}V · ${D}E · ${L}D</span></div>
        ${isAdmin() ? `<button class="btn primary block" style="margin-bottom:10px" data-act="match-edit">➕ Crear partido</button>` : ""}
        <div class="card" style="padding:4px 12px">
          ${S.matches.length ? S.matches.map((m) => {
            const d = toDate(m.date), r = resultOf(m);
            return `<div class="match-row" data-act="match" data-id="${m.id}">
              <div class="j">${d ? fmtShort(d) : "–"}<small>${m.jornada ? "J" + m.jornada : d ? fmt(d, { weekday: "short" }) : ""}</small></div>
              <div class="t"><span class="rowteam">${crestImg(m.crest)}<span>${m.isHome !== false ? "vs " : "@ "}${esc(m.rival)}</span></span><small>${d && m.timeKnown ? fmtTime(d) + " h" : d ? (resultOf(m) ? "" : "Hora por publicar") : ""}${m.venue ? " · " + esc(m.venue) : ""}</small></div>
              <div class="res ${r || ""}">${r ? `${m.golesGO}-${m.golesRival}` : m.id === nx?.id ? "Próx." : "—"}${(S.ratings.get(m.id) || []).length ? `<small class="star">⭐ ${(S.ratings.get(m.id) || []).length}</small>` : ""}</div>
            </div>`;
          }).join("") : `<div class="empty">Aún no hay partidos.</div>`}
        </div>
      </div>
    </div>`;
}

function viewLeagueCalendar() {
  const cal = S.leagueCal;
  const link = `<a class="btn block" style="display:block;text-align:center;text-decoration:none;margin-top:8px" href="${esc(cal?.url || leagueUrl().replace(/\/clasificacion$/, "/calendario"))}" target="_blank" rel="noopener">🌐 Ver calendario en ligacomarcal.com</a>`;
  if (!cal?.jornadas?.length) {
    return `<div class="section-title"><h2>Calendario de la liga</h2></div>
      <div class="card empty">Todavía no se ha sincronizado el calendario de la liga.<br><span class="muted small">Se actualiza automáticamente desde ligacomarcal.com.</span></div>${link}`;
  }
  const jornadas = cal.jornadas;
  const nums = jornadas.map((j) => j.numero);
  const selNum = S.leagueJornada ?? cal.currentJornada ?? nums[0];
  const idx = Math.max(0, jornadas.findIndex((j) => j.numero === selNum));
  const cur = jornadas[idx] || jornadas[0];
  const prevNum = idx > 0 ? jornadas[idx - 1].numero : null;
  const nextNum = idx < jornadas.length - 1 ? jornadas[idx + 1].numero : null;
  const upd = toDate(cal.updatedAt);

  return `<div class="section-title"><h2>Calendario de la liga</h2><span class="muted small">Cuarta División 26/27</span></div>
    <div class="jbar">
      <button class="btn sm" data-act="jgo" data-j="${prevNum ?? ""}" ${prevNum == null ? "disabled" : ""} aria-label="Jornada anterior">◀</button>
      <select data-jsel aria-label="Seleccionar jornada">
        ${jornadas.map((j) => `<option value="${j.numero}" ${j.numero === cur.numero ? "selected" : ""}>Jornada ${j.numero} / ${cal.totalJornadas || jornadas.length}${j.numero === cal.currentJornada ? " · actual" : ""}</option>`).join("")}
      </select>
      <button class="btn sm" data-act="jgo" data-j="${nextNum ?? ""}" ${nextNum == null ? "disabled" : ""} aria-label="Jornada siguiente">▶</button>
    </div>
    <div class="card" style="padding:4px 12px">
      ${(cur.matches || []).length ? cur.matches.map((m, mi) => {
        const played = m.golesHome != null && m.golesAway != null;
        const go = m.isGameOver || /game\s*over/i.test(m.home) || /game\s*over/i.test(m.away);
        const dt = m.date ? toDate(m.date) : null;
        const when = dt ? `${fmtShort(dt)}${m.timeKnown && m.time ? " · " + m.time + " h" : ""}` : (m.dateLabel || (m.status === "Aplazado" ? "Aplazado" : "Sin fecha"));
        return `<div class="lmatch ${go ? "me" : ""}" data-act="lmatch" data-j="${cur.numero}" data-i="${mi}">
          <div class="lteams">
            <div class="lside home"><span>${esc(m.home)}</span>${crestImg(teamCrest(m.home))}</div>
            <div class="lscore ${played ? "played" : ""}">${played ? `${m.golesHome}-${m.golesAway}` : (m.timeKnown && m.time ? m.time : "—")}</div>
            <div class="lside away">${crestImg(teamCrest(m.away))}<span>${esc(m.away)}</span></div>
          </div>
          <div class="lmeta">
            <span>${esc(when)}${m.venue ? " · 📍 " + esc(m.venue) : ""}</span>
            <span class="lstatus ${esc(String(m.status || "").toLowerCase())}">${esc(m.status || (played ? "Final" : "Programado"))}</span>
          </div>
        </div>`;
      }).join("") : `<div class="empty">Sin partidos en esta jornada.</div>`}
      ${cur.descansa ? `<div class="lbye">💤 Descansa: <b>${esc(cur.descansa)}</b></div>` : ""}
    </div>
    ${upd ? `<p class="muted small" style="text-align:center">Actualizado ${fmt(upd, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</p>` : ""}`;
}

function openLeagueMatchModal(jNum, idx) {
  const j = (S.leagueCal?.jornadas || []).find((x) => x.numero === jNum);
  const m = j?.matches?.[idx];
  if (!m) return;
  const go = m.isGameOver || /game\s*over/i.test(m.home) || /game\s*over/i.test(m.away);
  if (go) {
    const rival = /game\s*over/i.test(m.home) ? m.away : m.home;
    const found = S.matches.find((x) => x.jornada === jNum)
      || S.matches.find((x) => slug(String(x.rival).replace(/\./g, "")) === slug(String(rival).replace(/\./g, "")));
    if (found) return openMatchModal(found.id);
  }
  const played = m.golesHome != null && m.golesAway != null;
  const dt = m.date ? toDate(m.date) : null;
  openModal(`<div style="display:flex;justify-content:space-between;align-items:center">
      <span class="tag gold">JORNADA ${jNum} · CUARTA DIVISIÓN</span>
      <span class="tag">${esc(m.status || (played ? "Final" : "Programado"))}</span>
    </div>
    <div class="vs" style="margin-top:14px">
      <div class="team">${crestImg(teamCrest(m.home), "lg")}${esc(m.home)}</div>
      <div class="score ${played ? "res" : ""}">${played ? `${m.golesHome} - ${m.golesAway}` : "vs"}</div>
      <div class="team">${crestImg(teamCrest(m.away), "lg")}${esc(m.away)}</div>
    </div>
    <div class="when">
      ${dt ? `<div class="big">${cap(fmtDay(dt))}</div>${m.timeKnown && m.time ? `<div>🕘 ${esc(m.time)} h</div>` : `<div class="muted">Hora pendiente de publicar</div>`}` : `<div class="muted">${esc(m.dateLabel || (m.status === "Aplazado" ? "Partido aplazado" : "Fecha por confirmar"))}</div>`}
      ${m.venue ? `<div class="muted small">📍 ${esc(m.venue)}</div>` : ""}
    </div>
    ${renderLeagueActaHtml(m)}
    <div class="acts"><button class="btn primary block" data-act="close">Cerrar</button></div>`);
}

// ----- entrenos -----
function viewTrainings() {
  const now = new Date();
  const current = S.trainings.filter((t) => toDate(t.pollDeadline) > now || toDate(t.date) > new Date(now - 36e5 * 6));
  const past = S.trainings.filter((t) => !current.includes(t)).slice(0, 10);
  const fmtDDMM = (d) => d ? `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}` : "";
  const card = (t) => {
    const d = toDate(t.date);
    const isSusp = !!t.suspended;
    return `<div class="card ${!isSusp && toDate(t.pollDeadline) > now ? "hero" : ""}" ${isSusp ? `style="border-color:rgba(255,77,109,.5)"` : ""}>
      <div class="row-between">
        <span class="tag ${isSusp ? "ko" : "wine"}">${isSusp ? "🚫 ENTRENO SUSPENDIDO" : "ENTRENO"}</span>
        ${isAdmin() ? `<button type="button" class="btn sm ${isSusp ? "primary" : ""}" data-act="train-suspend" data-id="${t.id}">${isSusp ? "✅ Reactivar entreno" : "🚫 Suspender entreno"}</button>` : ""}
      </div>
      <div class="when" style="margin-top:10px"><div class="big">${d ? cap(fmtDay(d)) : ""}</div>
      ${t.time ? `<div>🕘 ${esc(t.time)} h</div>` : ""}${t.place ? `<div class="muted small">📍 ${esc(t.place)}</div>` : ""}
      ${t.note ? `<div class="small" style="margin-top:6px">${esc(t.note)}</div>` : ""}</div>
      ${isSusp
        ? `<div class="banner" style="margin-top:12px;border-color:rgba(255,77,109,.55);background:rgba(255,77,109,.15)">🚫 <span><b>${fmtDDMM(d)} · Entreno suspendido.</b> No se realiza y no cuenta para asistencia ni estadísticas.</span></div>`
        : pollBlock("training", t)}
    </div>`;
  };
  return `${notifBanner()}
    <div class="section-title"><h2>Entrenos</h2></div>
    ${current.length ? current.map(card).join("") : `<div class="card empty">La encuesta del entreno se abre el lunes a las ${S.cfg.trainingOpenHour ?? 21}:00 y se cierra el miércoles a las ${S.cfg.trainingDeadlineHour ?? 14}:00. 💪</div>`}
    ${past.length ? `<div class="section-title"><h3>Anteriores</h3></div><div class="card" style="padding:4px 12px">${past.map((t) => {
      const d = toDate(t.date);
      if (t.suspended) {
        return `<div class="admin-item"><span>${fmtDDMM(d)} · ${cap(fmtDay(d))}</span><span class="tag ko">🚫 Suspendido</span></div>`;
      }
      const y = Object.values(t.votes || {}).filter((v) => v === "si").length;
      return `<div class="admin-item"><span>${cap(fmtDay(d))}</span><span class="tag ok">${y} fueron</span></div>`;
    }).join("")}</div>` : ""}`;
}

// ----- clasificación -----
const LEAGUE_URL = "https://ligacomarcal.com/competicion/lc-cuarta-division-26-27-mtizb4nd/clasificacion";
const leagueUrl = () => S.cfg.leagueUrl || LEAGUE_URL;
const teamCrest = (name) => {
  const k = slug(String(name).replace(/\./g, ""));
  return k === "game-over-fc" ? GO_CREST : CRESTS[k] ? `crests/${k}.png` : null;
};
// Lee el texto copiado de la clasificación de ligacomarcal.com
function parseStandings(text) {
  const re = /(?:^|\s)(\d{1,2})\s+(.+?)\s+(\d{1,3})\s+PTS\s+PJ\s*(\d+)\s+G\s*(\d+)\s+E\s*(\d+)\s+P\s*(\d+)\s+DG\s*([+\-−]?\d+)((?:\s+[GEP](?=\s|$))*)/g;
  const out = [];
  for (const m of text.matchAll(re)) {
    out.push({ pos: +m[1], name: m[2].replace(/\s+/g, " ").trim(), pts: +m[3], pj: +m[4], g: +m[5], e: +m[6], p: +m[7],
      dg: +m[8].replace("−", "-"), form: m[9].replace(/\s+/g, "") });
  }
  return out;
}
function profileCtx() {
  return { S, resultOf, seasonRatings, matchRatings, playerGoals, cardsTable, playerWallet, isStaff, isAdmin, teamCrest };
}
function viewClas() {
  const ct = S.clasTab || "liga";
  const toggle = `<div class="subtabs" style="margin-top:4px">${[["liga", "🏆 Liga"], ["totw", "⭐ Equipo Semana"], ["goles", "⚽ Goleadores"], ["pichichi", "🔥 Pichichi 4ª"], ["tarjetas", "🟨 Tarjetas"]].map(([k, l]) => `<button class="btn sm ${ct === k ? "on" : ""}" data-act="ctab" data-tab="${k}">${l}</button>`).join("")}</div>`;
  if (ct === "totw") return `<div class="section-title"><h2>Equipo de la Semana</h2><span class="muted small">5 Ideal · Cartas Especiales</span></div>${toggle}${viewTotw(profileCtx())}`;
  if (ct === "tarjetas") return `<div class="section-title"><h2>Tarjetas</h2><span class="muted small">Game Over FC 26/27</span></div>${toggle}${viewCards()}`;
  if (ct === "goles") return `<div class="section-title"><h2>Goleadores</h2><span class="muted small">Game Over FC 26/27</span></div>${toggle}${viewScorers()}`;
  if (ct === "pichichi") return `<div class="section-title"><h2>Pichichi 4ª División</h2><span class="muted small">Toda la liga</span></div>${toggle}${viewLeaguePichichi(S, { crestImg, teamCrest })}`;
  return toggle.replace('style="margin-top:4px"', 'style="margin-top:16px"') + viewClasLiga();
}
function viewClasLiga() {
  const c = S.clas;
  const link = `<a class="btn block" style="display:block;text-align:center;text-decoration:none;margin-top:4px" href="${esc(leagueUrl())}" target="_blank" rel="noopener">🌐 Ver en ligacomarcal.com</a>`;
  if (!c || !(c.teams?.length || c.rows?.length)) return `<div class="section-title"><h2>Clasificación</h2></div><div class="card empty">Todavía no hay clasificación cargada.</div>${link}`;
  if (!c.teams) { // formato antiguo
    return `<div class="section-title"><h2>Clasificación</h2></div><div class="card tbl-wrap"><table class="clas">
      ${(c.headers || []).length ? `<tr>${c.headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr>` : ""}
      ${c.rows.map((r) => `<tr class="${r.join(" ").toUpperCase().includes("GAME OVER") ? "me" : ""}">${r.map((x) => `<td>${esc(x)}</td>`).join("")}</tr>`).join("")}
    </table></div>${link}`;
  }
  const upd = toDate(c.updatedAt);
  const total = c.teams.length;
  // Fallback de GF/GC desde el calendario si algún equipo no los trajera aún
  const calGoals = {};
  for (const j of S.leagueCal?.jornadas || []) {
    for (const m of j.matches || []) {
      if (m.golesHome == null || m.golesAway == null) continue;
      const hk = slug(m.home), ak = slug(m.away);
      (calGoals[hk] ||= { gf: 0, gc: 0 }); (calGoals[ak] ||= { gf: 0, gc: 0 });
      calGoals[hk].gf += +m.golesHome; calGoals[hk].gc += +m.golesAway;
      calGoals[ak].gf += +m.golesAway; calGoals[ak].gc += +m.golesHome;
    }
  }
  const rows = c.teams.map((t) => {
    const cg = calGoals[slug(t.name)];
    const gf = t.gf != null ? t.gf : (cg ? cg.gf : null);
    const gc = t.gc != null ? t.gc : (cg ? cg.gc : null);
    return { ...t, gf, gc };
  });
  const go = rows.find((t) => /game\s*over/i.test(t.name));
  const leader = rows[0];
  const goCard = go ? `<div class="card hero clas-hero">
    <div class="clas-hero-top">
      <div style="display:flex;align-items:center;gap:10px">
        ${crestImg("crests/game-over-fc.png")}
        <div>
          <div class="bebas" style="font-size:24px;line-height:1;letter-spacing:.8px">GAME OVER FC</div>
          <div class="muted small">Posición #${go.pos} de ${total}${leader && go.pos > 1 ? ` · a ${leader.pts - go.pts} pts del líder` : " · ¡Líderes!"}</div>
        </div>
      </div>
      <div class="clas-hero-pts bebas">${go.pts}<span>PTS</span></div>
    </div>
    <div class="clas-hero-grid">
      <div><b>${go.pj}</b><span>PJ</span></div>
      <div><b>${go.g}-${go.e}-${go.p}</b><span>G-E-P</span></div>
      <div><b>${go.gf ?? "–"}</b><span>GF</span></div>
      <div><b>${go.gc ?? "–"}</b><span>GC</span></div>
      <div><b class="${go.dg > 0 ? "dg-pos" : go.dg < 0 ? "dg-neg" : ""}">${go.dg > 0 ? "+" : ""}${go.dg}</b><span>DG</span></div>
    </div>
  </div>` : "";

  return `<div class="section-title"><h2>Clasificación</h2><span class="muted small">Cuarta División 26/27</span></div>
    ${goCard}
    <!-- Vista PC / Tablet: tabla completa ancha sin recortes -->
    <div class="card clas-desktop">
      <table class="clas clas-pro">
        <thead>
          <tr>
            <th>#</th>
            <th>Equipo</th>
            <th class="n">PTS</th>
            <th class="n">PJ</th>
            <th class="n">G</th>
            <th class="n">E</th>
            <th class="n">P</th>
            <th class="n">GF</th>
            <th class="n">GC</th>
            <th class="n">DG</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((t) => {
            const cls = [
              /game\s*over/i.test(t.name) ? "me" : "",
              t.pos <= 2 ? "pos-up" : "",
              total >= 10 && t.pos >= total - 1 ? "pos-down" : "",
            ].filter(Boolean).join(" ");
            const dgCls = t.dg > 0 ? "dg-pos" : t.dg < 0 ? "dg-neg" : "";
            return `<tr class="${cls}">
              <td class="pos">${t.pos}</td>
              <td>
                <div class="rowteam">${crestImg(teamCrest(t.name))}
                  <div>
                    <div class="tname">${esc(t.name)}</div>
                    <div class="form">${[...(t.form || "")].map((x) => `<i class="f${x}">${x}</i>`).join("")}</div>
                  </div>
                </div>
              </td>
              <td class="n pts">${t.pts}</td>
              <td class="n">${t.pj}</td>
              <td class="n">${t.g}</td>
              <td class="n">${t.e}</td>
              <td class="n">${t.p}</td>
              <td class="n gf">${t.gf ?? "–"}</td>
              <td class="n gc">${t.gc ?? "–"}</td>
              <td class="n ${dgCls}">${t.dg > 0 ? "+" : ""}${t.dg}</td>
            </tr>`;
          }).join("")}
        </tbody>
      </table>
    </div>
    <!-- Vista Móvil: todos los datos visibles sin scroll horizontal -->
    <div class="card clas-mobile">
      ${rows.map((t) => {
        const cls = [
          "cm-row",
          /game\s*over/i.test(t.name) ? "me" : "",
          t.pos <= 2 ? "pos-up" : "",
          total >= 10 && t.pos >= total - 1 ? "pos-down" : "",
        ].filter(Boolean).join(" ");
        const dgCls = t.dg > 0 ? "dg-pos" : t.dg < 0 ? "dg-neg" : "";
        return `<div class="${cls}">
          <div class="cm-top">
            <span class="cm-pos">${t.pos}</span>
            ${crestImg(teamCrest(t.name))}
            <span class="cm-name">${esc(t.name)}</span>
            <span class="cm-pts">${t.pts}<small>pts</small></span>
          </div>
          <div class="cm-bot">
            <div class="cm-nums">
              <span>PJ <b>${t.pj}</b></span>
              <span><b>${t.g}</b>G <b>${t.e}</b>E <b>${t.p}</b>P</span>
              <span class="gf">GF <b>${t.gf ?? "–"}</b></span>
              <span class="gc">GC <b>${t.gc ?? "–"}</b></span>
              <span class="${dgCls}">DG ${t.dg > 0 ? "+" : ""}${t.dg}</span>
            </div>
            <div class="form">${[...(t.form || "")].map((x) => `<i class="f${x}">${x}</i>`).join("")}</div>
          </div>
        </div>`;
      }).join("")}
    </div>
    <div class="clas-legend">
      <span><i class="lg-up"></i>Ascenso (1º–2º)</span>
      <span><i class="lg-down"></i>Descenso</span>
      <span><i class="lg-me"></i>Game Over FC</span>
    </div>
    ${upd ? `<p class="muted small" style="text-align:center">🔄 Sincronizada automáticamente · ${fmt(upd, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</p>` : ""}`;
}

// ----- valoraciones (anónimas) -----
const myRating = (mid) => S.myKeys[mid] && (S.ratings.get(mid) || []).find((x) => x.key === S.myKeys[mid]);
const fmtAvg = (x) => x == null ? "–" : x.toFixed(1).replace(".", ",");
const matchStarted = (m) => !!resultOf(m) || (toDate(m.date) && toDate(m.date).getTime() <= Date.now());
// Medias de un partido: { playerId: { avg, n, comments: [{ by, text }] } }
function matchRatings(mid) {
  const out = {};
  for (const r of S.ratings.get(mid) || []) {
    for (const [pid, v] of Object.entries(r.scores || {})) {
      if (!(v >= 1 && v <= 10)) continue;
      (out[pid] ||= { sum: 0, n: 0, comments: [] }); out[pid].sum += v; out[pid].n++;
    }
    for (const [pid, t] of Object.entries(r.comments || {})) {
      if (!String(t).trim()) continue;
      (out[pid] ||= { sum: 0, n: 0, comments: [] }); out[pid].comments.push({ text: t, score: r.scores?.[pid] });
    }
  }
  for (const k in out) out[k].avg = out[k].n ? out[k].sum / out[k].n : null;
  return out;
}
// Media de temporada de cada jugador (media de todas sus notas en todos los partidos)
function seasonRatings() {
  const ids = new Set(S.matches.map((m) => m.id));
  const out = {};
  for (const [mid, list] of S.ratings) {
    if (!ids.has(mid)) continue;
    for (const r of list) for (const [pid, v] of Object.entries(r.scores || {})) {
      if (!(v >= 1 && v <= 10)) continue;
      (out[pid] ||= { sum: 0, n: 0, matches: new Set() }); out[pid].sum += v; out[pid].n++; out[pid].matches.add(mid);
    }
  }
  for (const k in out) out[k].avg = out[k].sum / out[k].n;
  return out;
}
// Jugadores a valorar: los que dijeron "Voy" (si nadie votó, toda la plantilla)
// Solo valoran los que están en el acta oficial del árbitro (o si aún no hay acta, los que votaron "Voy")
const wentTo = (m, pid) => Array.isArray(m.actaPlayers) && m.actaPlayers.length
  ? m.actaPlayers.includes(pid)
  : m.votes?.[pid] === "si";
function ratablePlayers(m) {
  return sortedPlayers().filter((p) => !isStaff(p) && p.id !== S.me && wentTo(m, p.id));
}
const pname = (id) => S.players.get(id)?.name || "Ex-jugador";

function ratingsBlock(m) {
  if (!matchStarted(m)) return "";
  const r = matchRatings(m.id);
  const mine = myRating(m.id);
  const rated = Object.entries(r).filter(([, v]) => v.n || v.comments.length)
    .sort((a, b) => (b[1].avg ?? 0) - (a[1].avg ?? 0));
  const raters = (S.ratings.get(m.id) || []).length;
  return `<div class="ratings">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
      <div class="bebas" style="font-size:22px">⭐ Valoraciones</div>
      ${(() => {
        const rOpen = isRatingOpen(m);
        if (!rOpen) return `<span class="tag">🔒 Valoraciones cerradas</span>`;
        if (wentTo(m, S.me) && canDo("canRate", true)) return `<button class="btn sm ${mine ? "" : "primary"}" data-act="rate" data-id="${m.id}">${mine ? "✏️ Editar mis notas" : "⭐ Valorar"}</button>`;
        return `<span class="muted small">${canDo("canRate", true) ? "Solo valoran los que fueron" : "Sin permiso de valoración"}</span>`;
      })()}
    </div>
    <p class="muted small" style="margin:4px 0 8px">${raters ? `${raters} ${raters === 1 ? "persona ha" : "personas han"} valorado` : "Nadie ha valorado todavía. ¡Sé el primero!"}${m.actaPlayers?.length ? ` · 📋 Según acta oficial (${m.actaPlayers.length} convocados)` : ""}${(() => {
      const close = ratingCloseDate(m);
      if (!close) return "";
      if (!isRatingOpen(m)) return ` · ⭐ Quinteto oficial publicado`;
      return ` · ⏳ Cierran el ${close.toLocaleString("es-ES", { weekday: "short", hour: "2-digit", minute: "2-digit" })} (10 min antes del TOTW)`;
    })()}</p>
    ${rated.map(([pid, v], i) => `<details class="rate-row">
      <summary><span class="rk">${i === 0 && v.avg ? "🏅" : i + 1}</span><span class="nm">${esc(pname(pid))}${pid === S.me ? " (tú)" : ""}</span>
        <span class="muted small">${v.n} ${v.n === 1 ? "nota" : "notas"}${v.comments.length ? ` · 💬 ${v.comments.length}` : ""}</span>
        <span class="avg ${v.avg >= 7 ? "hi" : v.avg && v.avg < 5 ? "lo" : ""}">${fmtAvg(v.avg)}</span></summary>
      ${v.comments.length ? v.comments.map((c) => `<div class="cmt"><b>🕶️ Anónimo</b>${c.score ? ` <span class="muted">(${c.score})</span>` : ""}: ${esc(c.text)}</div>`).join("") : `<div class="cmt muted">Sin comentarios</div>`}
    </details>`).join("")}
  </div>`;
}

function rateForm(mid, all = false) {
  const m = S.matches.find((x) => x.id === mid);
  const mine = myRating(mid) || {};
  if (!isRatingOpen(m)) return toast("🔒 Las valoraciones cerraron 10 min antes del Quinteto Oficial (13:50)");
  if (!wentTo(m, S.me)) return toast("Solo pueden valorar los que fueron al partido");
  const list = ratablePlayers(m);
  openModal(`<form data-form="rate" data-id="${mid}">
    <h3>⭐ Valorar · ${m.isHome !== false ? "vs" : "@"} ${esc(m.rival)}</h3>
    <p class="muted small">Pon nota del 1 al 10 a cada compañero (deja “–” si no quieres valorarlo) y, si quieres, un comentario. <b>🕶️ Es anónimo:</b> nadie verá quién ha puesto cada nota. Puedes cambiarlo cuando quieras.</p>
    ${list.map((p) => {
      const v = mine.scores?.[p.id] ?? "";
      return `<div class="rate-edit">
        <div class="re-head"><b>${esc(p.name)}</b> <span class="muted small">#${esc(p.number)}</span>
          <select name="s_${p.id}">${["", 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `<option value="${n}" ${String(v) === String(n) ? "selected" : ""}>${n === "" ? "–" : n}</option>`).join("")}</select></div>
        <input name="c_${p.id}" maxlength="200" placeholder="Comentario (opcional)" value="${esc(mine.comments?.[p.id] || "")}">
      </div>`;
    }).join("")}
    ${list.length ? "" : `<p class="muted">No hay más compañeros marcados como asistentes en este partido.</p>`}
    <div class="acts"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary" type="submit">Guardar notas</button></div>
  </form>`);
}

async function saveRatings(form) {
  const mid = form.dataset.id;
  const mObj = S.matches.find((x) => x.id === mid);
  if (!isRatingOpen(mObj)) return toast("🔒 Las valoraciones ya han cerrado (10 min antes del TOTW)");
  const f = new FormData(form);
  const scores = {}, comments = {};
  for (const [k, v] of f.entries()) {
    if (k.startsWith("s_") && v) scores[k.slice(2)] = +v;
    if (k.startsWith("c_") && v.trim()) comments[k.slice(2)] = v.trim().slice(0, 200);
  }
  // conservar notas de jugadores que no aparecían en el formulario
  const prev = myRating(mid) || {};
  const shown = new Set([...f.keys()].map((k) => k.slice(2)));
  for (const [pid, v] of Object.entries(prev.scores || {})) if (!shown.has(pid)) scores[pid] = v;
  for (const [pid, v] of Object.entries(prev.comments || {})) if (!shown.has(pid)) comments[pid] = v;
  const data = { scores, comments, updatedAt: serverTimestamp() };
  const key = S.myKeys[mid];
  if (key) {
    await setDoc(doc(db, "matches", mid, "ratings", key), data);
  } else {
    // primera vez: código aleatorio + guardarlo en mi apartado privado, en la misma operación
    const ref = doc(collection(db, "matches", mid, "ratings"));
    const b = writeBatch(db);
    b.set(ref, data);
    b.set(doc(db, "users", S.uid), { ratingKeys: { [mid]: ref.id } }, { merge: true });
    await b.commit();
    S.myKeys = { ...S.myKeys, [mid]: ref.id };
  }
  toast("¡Notas guardadas! Son anónimas 🕶️");
}

function buildWhatsAppSummary(m) {
  const r = resultOf(m);
  const head = r === "W" ? "🏆 *¡VICTORIA DE GAME OVER FC!*" : r === "D" ? "🤝 *EMPATE DE GAME OVER FC*" : "💪 *FINAL DEL PARTIDO · GAME OVER FC*";
  const marcador = m.isHome !== false
    ? `*Game Over FC ${m.golesGO} - ${m.golesRival} ${m.rival}*`
    : `*${m.rival} ${m.golesRival} - ${m.golesGO} Game Over FC*`;
  const lines = [head, `${m.jornada ? `Jornada ${m.jornada} · ` : ""}${marcador}`];
  if (m.venue) lines.push(`📍 ${m.venue}`);

  const gs = goalsOf(m);
  if (gs.length) {
    lines.push(`⚽ *Goles:* ${gs.map(([pid, n]) => `${pname(pid)}${n > 1 ? ` (${n})` : ""}`).join(", ")}`);
  }
  const cs = Object.entries(m.cards || {}).filter(([, c]) => (c?.y || 0) + (c?.r || 0) > 0);
  if (cs.length) {
    lines.push(`🟨 *Tarjetas:* ${cs.map(([pid, c]) => `${pname(pid)} ${"🟨".repeat(c.y || 0)}${"🟥".repeat(c.r || 0)}`).join(", ")}`);
  }

  // MVP de las valoraciones anónimas
  const rats = Object.entries(matchRatings(m.id)).filter(([, v]) => v.avg != null).sort((a, b) => b[1].avg - a[1].avg);
  if (rats.length) {
    const topAvg = rats[0][1].avg;
    const mvps = rats.filter(([, v]) => v.avg >= topAvg - 1e-6).map(([pid]) => pname(pid));
    lines.push(`🌟 *MVP:* ${mvps.join(" & ")} (${fmtAvg(topAvg)} ⭐)`);
  }

  // Ganadores de Over 365 en este partido
  const preds = S.preds.get(m.id);
  if (preds?.size) {
    const betWinners = [];
    const fxRows = [];
    for (const [pid, pr] of preds) {
      const slip = parseBetSlip(m, pr);
      if (slip.won && slip.payout > 0) betWinners.push({ name: pname(pid), payout: slip.payout, mult: slip.mult });
      const fp = predPoints(m, pr);
      if (fp && fp.total > 0) fxRows.push({ name: pname(pid), pts: fp.total });
    }
    if (betWinners.length) {
      betWinners.sort((a, b) => b.payout - a.payout);
      lines.push(`🎰 *Over 365:* ${betWinners.map((w) => `${w.name} (+${w.payout} pts · @${w.mult.toFixed(2)}x)`).join(", ")}`);
    }
    if (fxRows.length) {
      fxRows.sort((a, b) => b.pts - a.pts);
      const topFx = fxRows[0].pts;
      const fxWin = fxRows.filter((x) => x.pts === topFx).map((x) => x.name);
      lines.push(`🎯 *Fantasy:* ${fxWin.join(" & ")} (+${topFx} pts)`);
    }
  }
  lines.push("", "📲 App Game Over FC");
  return lines.join("\n");
}

function shareMatchWhatsApp(mid) {
  const m = S.matches.find((x) => x.id === mid);
  if (!m || !resultOf(m)) return;
  const text = buildWhatsAppSummary(m);
  navigator.clipboard?.writeText(text).catch(() => {});
  const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(waUrl, "_blank", "noopener");
  toast("📲 Resumen copiado y listo para WhatsApp");
}

function openMatchModal(id, refresh = false) {
  const m = S.matches.find((x) => x.id === id);
  if (!m) return;
  S.openMatch = id;
  (refresh ? updateModal : openModal)(`${matchCard(m, false).replace('class="card ', 'class="card-plain ')}
    ${ratingsBlock(m)}
    ${resultOf(m) ? `<button type="button" class="btn bet-submit block" style="margin-top:12px" data-act="share-wa" data-id="${id}">📲 Compartir resumen en WhatsApp</button>` : ""}
    <div class="acts"><button class="btn" data-act="close">Cerrar</button>${isAdmin() ? `${matchStarted(m) ? `<button class="btn wine" data-act="goals" data-id="${id}">📝 Resultado</button><button class="btn" data-act="cards" data-id="${id}">🟨🟥</button>` : ""}<button class="btn primary" data-act="match-edit" data-id="${id}">Editar</button>` : ""}</div>`);
}
function refreshMatchModal() {
  // solo si lo que está abierto es la ficha del partido (no un formulario)
  if ($modal.open && S.openMatch && !$modal.querySelector("form") && $modal.querySelector(".card-plain")) openMatchModal(S.openMatch, true);
}
// Último partido jugado (para animar a valorar)
function lastPlayed() {
  const past = S.matches.filter((m) => matchStarted(m) && toDate(m.date) && Date.now() - toDate(m.date) < 10 * 864e5);
  return past[past.length - 1];
}

// =====================================================================
//  FANTASY: predicciones de portero, cuarteto inicial y goleadores
// =====================================================================
// Puntos configurables por el admin (Admin → Fantasy). Valores por defecto:
const PTS_DEF = { scorer: 3, starter: 1, gk: 1, maxScorers: 6 };
const PTS = new Proxy({}, { get: (_, k) => +(S.cfg.fantasyPts?.[k] ?? PTS_DEF[k]) });
const fieldPlayers = () => sortedPlayers().filter((p) => !isStaff(p));
// Abierto hasta que empieza el partido (si no hay hora, hasta el final del día del partido)
const fxStatus = (m) => m.fantasy?.status || "auto";
const FX_LOCK_MS = 3 * 36e5; // Cierra 3 horas antes de empezar el partido (anti-trampas)
function autoOpen(m) {
  if (resultOf(m)) return false;
  const d = toDate(m.date);
  if (!d) return true;
  return Date.now() < (m.timeKnown ? d.getTime() - FX_LOCK_MS : d.getTime() + 864e5);
}
function predOpen(m) {
  const st = fxStatus(m);
  if (st === "open") { const c = toDate(m.fantasy.closesAt); return !c || Date.now() < c.getTime(); }
  if (st === "auto") return autoOpen(m);
  return false; // closed u off
}
const FX_LABEL = { auto: "Automático", open: "Abierto (manual)", closed: "Cerrado", off: "Desactivado" };
function fxState(m) {
  const st = fxStatus(m);
  if (st === "off") return ["off", "Desactivado"];
  if (predOpen(m)) return ["open", "Abierto"];
  if (resultOf(m)) return ["done", "Terminado"];
  return ["closed", "Cerrado"];
}
function predDeadlineText(m) {
  if (fxStatus(m) === "open") {
    const c = toDate(m.fantasy.closesAt);
    return c ? `Se cierra el ${fmtDay(c)} a las ${fmtTime(c)}` : "Abierto hasta que el admin lo cierre";
  }
  const d = toDate(m.date);
  if (!d) return "Se cierra 3 h antes de empezar el partido";
  if (m.timeKnown) {
    const c = new Date(d.getTime() - FX_LOCK_MS);
    return `Se cierra 3 h antes: ${fmtDay(c)} a las ${fmtTime(c)}`;
  }
  return `Se cierra 3 h antes del partido (${fmtDay(d)})`;
}
// Motor estadístico y cartera de puntos de Over 365 (modularizado en ./js/over365.js)
const {
  computeMatchOdds, playerPropOdds, betSpecials, betCodeLabel,
  betOddForCode, parseBetSlip, playerWallet, betLeaderboard,
} = createOver365Engine({
  S, resultOf, fxStatus, predPoints, playerGoals, cardsTable, seasonRatings, matchRatings, pname, isStaff,
});

function betAdminForm() {
  const list = S.betCustom?.specials ?? DEFAULT_CUSTOM_SPECIALS;
  const row = (c = {}) => {
    const parsed = parseSpecialCount(c.label || "");
    const nVal = parsed ? parsed.n : "";
    return `<div class="bet-ed-row" style="background:rgba(255,255,255,.04);border:1px solid var(--card-b);border-radius:12px;padding:8px;margin-bottom:8px">
      <div style="display:flex;gap:6px;align-items:center">
        <input name="bl" placeholder="Ej: 🤸 Valero se cae al suelo +3 veces" value="${esc(c.label || "")}" style="flex:1;min-width:0">
        <input type="hidden" name="bi" value="${esc(c.id || "")}">
        <button type="button" class="btn sm" data-act="ft-del">✕</button>
      </div>
      <div style="display:flex;gap:8px;align-items:center;margin-top:6px;flex-wrap:wrap">
        <span class="muted small">Veces:</span>
        <span class="stepper">
          <button type="button" class="btn sm" data-act="bet-n-step" data-d="-1">−</button>
          <input type="number" name="bn" min="1" max="20" value="${nVal}" placeholder="3" style="width:46px;text-align:center" readonly>
          <button type="button" class="btn sm" data-act="bet-n-step" data-d="1">+</button>
        </span>
        <span class="muted small" style="margin-left:auto">Cuota @</span>
        <input name="bo" type="text" inputmode="decimal" placeholder="2.00" value="${esc(c.odd ?? "")}" style="width:74px;text-align:center">
      </div>
    </div>`;
  };
  openModal(`<form data-form="betcustom">
    <h3>⚙️ Cuotas especiales Over 365</h3>
    <p class="muted small">Crea o edita cuotas del vestuario. Usa <b>− / +</b> en «Veces» para cambiar el número (+3, -3, al menos 1…) y la app <b>recalcula la cuota automáticamente</b> (también puedes ajustarla a mano).</p>
    <div id="ftRows">${list.map(row).join("")}</div>
    <button type="button" class="btn sm" data-act="ft-add">➕ Añadir cuota nueva</button>
    <template id="ftTpl">${row()}</template>
    <div class="acts"><button type="button" class="btn" data-act="close">Cancelar</button><button type="submit" class="btn primary">Guardar cuotas</button></div>
  </form>`);
}

async function saveBetCustom(form) {
  const fd = new FormData(form);
  const labels = fd.getAll("bl"), odds = fd.getAll("bo"), ids = fd.getAll("bi");
  const specials = labels.map((l, i) => ({
    id: (ids[i] || slug(l).slice(0, 24) || "cuota-" + i),
    label: l.trim(),
    odd: Math.max(1.05, Math.round((parseFloat(String(odds[i] || "2").replace(",", ".")) || 2) * 100) / 100),
    bonus: true,
  })).filter((x) => x.label);
  await setDoc(doc(db, "config", "bet_custom"), { specials, updatedAt: serverTimestamp() });
  toast("🎰 Cuotas especiales guardadas");
}

function betResolveForm(mid) {
  const m = S.matches.find((x) => x.id === mid);
  if (!m) return;
  const customs = betSpecials().filter((s) => s.custom);
  const hits = m.customHits || {};
  openModal(`<form data-form="betresolve" data-id="${mid}">
    <h3>✅ Resolver cuotas especiales · ${esc(m.rival)}</h3>
    <p class="muted small">Marca las cuotas especiales que SÍ se cumplieron en este partido para calcular los puntos de Over 365:</p>
    ${customs.map((c) => `<label class="check"><input type="checkbox" name="ch_${esc(c.id)}" ${hits[c.id] === true ? "checked" : ""}> ${esc(c.label)} (@${c.odd.toFixed(2)})</label>`).join("") || `<p class="muted small">No hay cuotas personalizadas.</p>`}
    <div class="acts"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary" type="submit">Guardar resolución</button></div>
  </form>`);
}

async function saveBetResolve(form) {
  const mid = form.dataset.id;
  const fd = new FormData(form);
  const customs = betSpecials().filter((s) => s.custom);
  const customHits = {};
  for (const c of customs) customHits[c.id] = fd.has(`ch_${c.id}`);
  await updateDoc(doc(db, "matches", mid), { customHits, updatedAt: serverTimestamp() });
  toast("✅ Cuotas especiales resueltas");
}

// Funciones de evaluación y saldo movidas a ./js/over365.js

function predPoints(m, pr) {
  if (!pr || !resultOf(m)) return null;
  const scored = new Set(goalsOf(m).map(([pid]) => pid));
  const lu = m.lineup || {};
  const st = new Set(lu.starters || []);
  const hitsScorers = realScorers(pr.scorers).filter((x) => scored.has(x));
  const hitsStarters = lu.starters?.length ? (pr.starters || []).filter((x) => st.has(x)) : [];
  const hitGk = !!(lu.gk && pr.gk && pr.gk === lu.gk);
  return {
    total: hitsScorers.length * PTS.scorer + hitsStarters.length * PTS.starter + (hitGk ? PTS.gk : 0),
    hitsScorers, hitsStarters, hitGk, lineupSet: !!lu.starters?.length,
  };
}
function fantasyTable() {
  const out = {};
  for (const m of S.matches) {
    if (!resultOf(m) || fxStatus(m) === "off") continue;
    for (const [pid, pr] of S.preds.get(m.id) || []) {
      const r = predPoints(m, pr); if (!r) continue;
      (out[pid] ||= { pts: 0, n: 0, sc: 0 }); out[pid].pts += r.total; out[pid].n++; out[pid].sc += r.hitsScorers.length;
    }
  }
  return Object.entries(out).filter(([pid]) => S.players.has(pid)).sort((a, b) => b[1].pts - a[1].pts || b[1].sc - a[1].sc);
}
const chipNames = (ids, hits) => (ids || []).map((id) => `<span class="chip-s ${hits ? (hits.includes(id) ? "ok" : "ko") : ""}">${esc(pname(id))}</span>`).join("") || `<span class="muted small">—</span>`;

function fantasyOpenCard(nx) {
  {
    const mine = S.preds.get(nx.id)?.get(S.me);
    const n = S.preds.get(nx.id)?.size || 0;
    const [ch, ca] = crests(nx); const [h, a] = teams(nx);
    return `<div class="card hero">
      <span class="tag gold">🎯 FANTASY ABIERTO</span>
      <div class="vs"><div class="team ${nx.isHome !== false ? "go" : ""}">${crestImg(ch, "lg")}${esc(h)}</div><div class="score">vs</div><div class="team ${nx.isHome === false ? "go" : ""}">${crestImg(ca, "lg")}${esc(a)}</div></div>
      <p class="countdown">⏳ ${predDeadlineText(nx)} · ${n} ${n === 1 ? "predicción" : "predicciones"}</p>
      ${mine && (mine.gk || mine.starters?.length || realScorers(mine.scorers).length) ? `<div class="pred-sum">
          <div><b>🧤 Portero</b>${chipNames([mine.gk].filter(Boolean))}</div>
          <div><b>👟 Cuarteto inicial</b>${chipNames(mine.starters)}</div>
          <div><b>⚽ Goleadores</b>${chipNames(realScorers(mine.scorers))}</div>
        </div>` : `<p class="muted small" style="text-align:center">Aún no has hecho tu predicción.</p>`}
      <button class="btn ${mine ? "" : "primary"} block" data-act="predict" data-id="${nx.id}">${mine ? "✏️ Cambiar mi predicción" : "🎯 Hacer mi predicción"}</button>
      ${isAdmin() ? `<button class="btn sm ghost block" style="margin-top:6px" data-act="fxadmin" data-id="${nx.id}">⚙️ Gestionar este Fantasy</button>` : ""}
    </div>`;
  }
}
function viewBet365(open, played) {
  const lb = betLeaderboard();
  const fp = fieldPlayers();
  const myW = playerWallet(S.me);
  const walletBar = `<div class="card bet-wallet">
    <div class="bw-top">
      <div>
        <div class="muted small">💰 Tu saldo Over 365</div>
        <div class="bw-bal">${myW.balance} <span>pts</span></div>
      </div>
      <div class="bw-break">
        <span>🎁 Base: <b>${myW.base}</b></span>
        <span>🎯 Fantasy: <b>+${myW.fantasyPts}</b></span>
        <span>🏆 Ganados: <b>+${myW.wonPts}</b></span>
        <span>🎟️ Apostados: <b>-${myW.staked}</b></span>
      </div>
    </div>
    ${myW.balance === 0 ? `<p class="muted small" style="margin:8px 0 0;color:var(--ko)">😅 Sin saldo disponible. ¡Suma puntos en <b>🎯 Quinteto (Fantasy)</b> para volver a apostar!</p>` : ""}
  </div>`;
  const cards = open.map((m) => {
    const mine = S.preds.get(m.id)?.get(S.me);
    const saved = parseBetSlip(m, mine);
    const avail = playerWallet(S.me, m.id).balance;
    const csSaved = saved.picks.find((p) => p.startsWith("bet:cs:"));
    const [csG0, csR0] = csSaved ? csSaved.slice(7).split("-").map(Number) : [3, 2];
    const defStake = Math.min(avail, saved.picks.length ? saved.stake : Math.min(25, avail || 10));
    const draft = (S.betDraft ||= {})[m.id] || { picks: [...saved.picks], stake: defStake, csG: csG0, csR: csR0, cat: "partido", propKind: "gol" };
    if (draft.stake > avail && avail > 0) draft.stake = avail;
    S.betDraft[m.id] = draft;
    const cat = draft.cat || "partido";
    const propKind = draft.propKind || "gol";
    const odds = computeMatchOdds(m);
    const selDetailed = draft.picks.map((c) => ({ code: c, label: betCodeLabel(c, m), odd: betOddForCode(c, odds) }));
    const boost = comboBoostFor(selDetailed.length);
    const mult = Math.round(selDetailed.reduce((a, o) => a * o.odd, 1) * boost * 100) / 100;
    const stakeVal = Math.min(avail, Math.max(0, draft.stake || 0));
    const pot = selDetailed.length && stakeVal > 0 ? Math.round(stakeVal * mult) : 0;
    const [ch, ca] = crests(m); const [h, a] = teams(m);
    const csCode = `bet:cs:${draft.csG}-${draft.csR}`;
    const csOn = draft.picks.includes(csCode);
    const csOdd = odds.exactOdd(draft.csG, draft.csR);

    const catBar = `<div class="bet-cats">
      ${[["partido", "⚽ Partido"], ["jugadores", "👟 Jugadores"], ["especiales", "🔥 Especiales"]].map(([k, l]) =>
        `<button type="button" class="bet-cat ${cat === k ? "on" : ""}" data-act="bet-cat" data-id="${m.id}" data-cat="${k}">${l}</button>`).join("")}
    </div>`;

    const matchMarketsHtml = `${odds.markets.map((mk) => `
      <div class="bet-mk">
        <div class="bet-mk-t">${esc(mk.title)}</div>
        <div class="bet-opts" style="grid-template-columns:repeat(${mk.opts.length},1fr)">
          ${mk.opts.map((o) => {
            const on = draft.picks.includes(o.code);
            return `<button type="button" class="bet-opt ${on ? "on" : ""}" data-act="bet-pick" data-id="${m.id}" data-g="${mk.group}" data-c="${o.code}">
              <span class="bo-l">${esc(o.label)}</span>
              <b class="bo-o">${o.odd.toFixed(2)}</b>
              ${o.bonus ? `<span class="bo-b">🔥 BONUS</span>` : ""}
            </button>`;
          }).join("")}
        </div>
      </div>`).join("")}
      <div class="bet-mk">
        <div class="bet-mk-t">🎯 Crea tu marcador exacto (cuota especial)</div>
        <div class="bet-cs">
          <div class="bet-cs-side">
            <span>Game Over</span>
            <div class="stepper">
              <button type="button" class="btn sm" data-act="bet-cs-step" data-id="${m.id}" data-side="g" data-d="-1">−</button>
              <b>${draft.csG}</b>
              <button type="button" class="btn sm" data-act="bet-cs-step" data-id="${m.id}" data-side="g" data-d="1">+</button>
            </div>
          </div>
          <div class="bet-cs-side">
            <span>${esc(m.rival)}</span>
            <div class="stepper">
              <button type="button" class="btn sm" data-act="bet-cs-step" data-id="${m.id}" data-side="r" data-d="-1">−</button>
              <b>${draft.csR}</b>
              <button type="button" class="btn sm" data-act="bet-cs-step" data-id="${m.id}" data-side="r" data-d="1">+</button>
            </div>
          </div>
          <button type="button" class="bet-opt ${csOn ? "on" : ""}" data-act="bet-pick" data-id="${m.id}" data-g="cs" data-c="${csCode}">
            <span class="bo-l">Añadir ${draft.csG}-${draft.csR}</span>
            <b class="bo-o">${csOdd.toFixed(2)}</b>
            <span class="bo-b">⚡ EXACTA</span>
          </button>
        </div>
      </div>`;

    const propTabs = [
      ["gol", "⚽ Marca gol"],
      ["dob", "🔥 Doblete 2+"],
      ["tar", "🟨 Tarjeta"],
      ["tit", "👟 Titular"],
      ["mvp", "🌟 MVP"],
    ];
    const playerMarketsHtml = `
      <div class="bet-prop-tabs">
        ${propTabs.map(([k, l]) => `<button type="button" class="btn sm ${propKind === k ? "primary" : ""}" data-act="bet-pk" data-id="${m.id}" data-k="${k}">${l}</button>`).join("")}
      </div>
      <div class="bet-pgrid">
        ${fp.map((p) => {
          const po = playerPropOdds(p.id, odds);
          const odd = po[propKind];
          const code = `bet:p:${propKind}:${p.id}`;
          const on = draft.picks.includes(code);
          return `<button type="button" class="bet-opt ${on ? "on" : ""}" data-act="bet-pick" data-id="${m.id}" data-g="p-${propKind}-${p.id}" data-c="${code}">
            <span class="bo-l">#${esc(p.number)} ${esc(p.name)}</span>
            <b class="bo-o">${odd.toFixed(2)}</b>
          </button>`;
        }).join("")}
      </div>`;

    const specialsHtml = `<div class="bet-mk">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">
        <div class="bet-mk-t" style="margin:0">🔥 Especiales Game Over FC</div>
        ${hasPerm("canManageBet") ? `<button type="button" class="btn sm" data-act="bet-admin">⚙️ Poner cuotas</button>` : ""}
      </div>
      <div class="bet-opts" style="grid-template-columns:1fr 1fr">
        ${betSpecials(odds).map((s) => {
          const on = draft.picks.includes(s.code);
          return `<button type="button" class="bet-opt ${on ? "on" : ""}" data-act="bet-pick" data-id="${m.id}" data-g="sp-${s.code}" data-c="${s.code}">
            <span class="bo-l">${esc(s.label)}</span>
            <b class="bo-o">${s.odd.toFixed(2)}</b>
            ${s.bonus ? `<span class="bo-b">🔥 ESPECIAL</span>` : ""}
          </button>`;
        }).join("")}
      </div>
    </div>`;

    return `<div class="card bet-card">
      <div class="bet-head">
        <div class="bet-brand">over<b>365</b> <span>CREAR APUESTA · PUNTOS VIRTUALES</span></div>
        <span class="tag ok">ABIERTO</span>
      </div>
      <div class="vs" style="margin:10px 0">
        <div class="team ${m.isHome !== false ? "go" : ""}">${crestImg(ch, "lg")}${esc(h)}</div>
        <div class="score">vs</div>
        <div class="team ${m.isHome === false ? "go" : ""}">${crestImg(ca, "lg")}${esc(a)}</div>
      </div>
      <div class="bet-stats">
        <span>📊 <b>GO (#${odds.go.pos} · ${odds.go.pts}pts):</b> ${odds.go.gfAvg.toFixed(1)} GF · ${odds.go.gcAvg.toFixed(1)} GC · 🟨 ${odds.cardsAvg.toFixed(1)}/p</span>
        <span><b>${esc(m.rival)} (#${odds.rv.pos} · ${odds.rv.pts}pts):</b> ${odds.rv.gfAvg.toFixed(1)} GF · ${odds.rv.gcAvg.toFixed(1)} GC</span>
      </div>
      <p class="countdown" style="margin-bottom:10px">⏳ ${predDeadlineText(m)}</p>
      ${catBar}
      ${cat === "partido" ? matchMarketsHtml : cat === "jugadores" ? playerMarketsHtml : specialsHtml}
      <div class="bet-slip">
        <div class="bet-slip-top">
          <span>🎟️ Tu apuesta (${selDetailed.length}/5)</span>
          <b>${selDetailed.length ? `Cuota ${mult.toFixed(2)}x` : "Elige hasta 5 cuotas"}</b>
        </div>
        ${selDetailed.length ? `<div class="bet-picked">${selDetailed.map((x) => `<button type="button" class="bet-chip" data-act="bet-rem" data-id="${m.id}" data-c="${x.code}">${esc(x.label)} <b>@${x.odd.toFixed(2)}</b> ✕</button>`).join("")}</div>` : ""}
        ${boost > 1 ? `<div class="bet-boost">🚀 Bonus combinada aplicado: <b>+${Math.round((boost - 1) * 100)}%</b> extra</div>` : ""}
        <div class="bet-stakes">
          ${[5, 10, 25, 50].map((st) => `<button type="button" class="btn sm ${stakeVal === st ? "primary" : ""}" data-act="bet-stake" data-id="${m.id}" data-s="${st}" ${st > avail ? "disabled" : ""}>${st} pts</button>`).join("")}
        </div>
        ${avail > 0 ? `<button type="button" class="btn sm ghost block" style="margin-bottom:8px" data-act="bet-stake" data-id="${m.id}" data-s="${avail}">🔥 All-in (${avail} pts disponibles)</button>` : ""}
        <div class="bet-pot">
          <span>Ganancia potencial (saldo disp.: ${avail} pts)</span>
          <b>+${pot} pts</b>
        </div>
        <button type="button" class="btn bet-submit block" data-act="bet-save" data-id="${m.id}" data-odd="${mult.toFixed(2)}" ${selDetailed.length && stakeVal > 0 && stakeVal <= avail ? "" : "disabled"}>
          ${avail <= 0 ? "😅 Sin puntos (juega al Fantasy)" : saved.picks.length ? `♻️ Actualizar (${stakeVal} pts)` : `🎟️ Apostar ${stakeVal} pts`}
        </button>
      </div>
    </div>`;
  }).join("") || `<div class="card empty">No hay partidos abiertos para apostar ahora mismo.</div>`;

  const hist = played.map((m) => {
    const mine = S.preds.get(m.id)?.get(S.me);
    const slip = parseBetSlip(m, mine);
    if (!slip.picks.length) return "";
    return `<div class="card bet-hist">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
        <b>${m.isHome !== false ? "vs" : "@"} ${esc(m.rival)} (${m.golesGO}-${m.golesRival})</b>
        <span class="tag ${slip.won ? "ok" : "ko"}">${slip.won ? `+${slip.payout} pts ✅` : "Fallado ❌"}</span>
      </div>
      <div class="chips">${slip.detailed.map((x) => `<span class="chip-s ${x.hit === true ? "ok" : x.hit === false ? "ko" : ""}">${esc(x.label)} @${x.odd.toFixed(2)}</span>`).join("")}</div>
      ${hasPerm("canManageBet") && slip.detailed.some((x) => x.code.startsWith("bet:cu:")) ? `<button type="button" class="btn sm" style="margin-top:8px" data-act="bet-resolve" data-id="${m.id}">✅ Resolver cuotas especiales</button>` : ""}
    </div>`;
  }).filter(Boolean).join("");

  return `${walletBar}${cards}
    <div class="section-title"><h3>🏆 Puntos de cada jugador (Over 365)</h3></div>
    <div class="card" style="padding:4px 12px">${lb.length ? lb.map(([pid, v], i) => `<div class="rate-row flat ${pid === S.me ? "meRow" : ""}" data-act="player" data-id="${pid}">
      <span class="rk">${["🥇", "🥈", "🥉"][i] || i + 1}</span><span class="nm">${esc(pname(pid))}</span>
      <span class="muted small">${v.betsN ? `${v.betsWon}/${v.betsN} ganados` : `Fantasy +${v.fantasyPts}`}</span><span class="avg hi">${v.balance}</span></div>`).join("")
    : `<div class="empty">Todavía no hay jugadores.</div>`}</div>
    ${hist ? `<div class="section-title"><h3>🎟️ Mis apuestas anteriores</h3></div>${hist}` : ""}`;
}

async function saveBetSlip(mid, lockedOdd) {
  const m = S.matches.find((x) => x.id === mid);
  if (!m || !predOpen(m)) return toast("Las apuestas de este partido ya están cerradas");
  const draft = S.betDraft?.[mid];
  if (!draft?.picks?.length) return toast("Elige al menos una cuota");
  const avail = playerWallet(S.me, mid).balance;
  const stake = Math.min(avail, Math.max(1, +draft.stake || 0));
  if (avail <= 0 || stake <= 0) return toast("😅 No tienes puntos disponibles. ¡Gana puntos en Fantasy!");
  const prev = S.preds.get(mid)?.get(S.me) || {};
  const picks = draft.picks.slice(0, 5);
  const keepScorers = realScorers(prev.scorers).slice(0, Math.max(0, 10 - picks.length));
  const scorers = [...keepScorers, ...picks, `bet:stake:${stake}`, `bet:odd:${lockedOdd || "1.50"}`];
  await setDoc(doc(db, "matches", mid, "predictions", S.me), {
    gk: prev.gk || "",
    starters: Array.isArray(prev.starters) ? prev.starters.slice(0, 4) : [],
    pos: prev.pos && typeof prev.pos === "object" ? prev.pos : {},
    scorers,
    updatedAt: serverTimestamp(),
  });
  if (navigator.vibrate) navigator.vibrate(15);
  toast("🎟️ ¡Apuesta confirmada!");
}

function viewFantasy() {
  const ft = S.fxTab || "quinteto";
  const toggle = `<div class="subtabs" style="margin-top:4px">${[["quinteto", "🎯 Quinteto"], ["bet365", "🎰 Over 365"]].map(([k, l]) => `<button class="btn sm ${ft === k ? "on" : ""}" data-act="ftab" data-tab="${k}">${l}</button>`).join("")}</div>`;
  // abiertos a mano + el siguiente partido en automático
  const manual = S.matches.filter((m) => fxStatus(m) === "open" && predOpen(m));
  const auto = S.matches.find((m) => fxStatus(m) === "auto" && autoOpen(m) && toDate(m.date));
  const open = [...manual, ...(auto && !manual.includes(auto) ? [auto] : [])].sort((a, b) => (toDate(a.date)?.getTime() ?? 9e15) - (toDate(b.date)?.getTime() ?? 9e15));
  const t = fantasyTable();
  const played = S.matches.filter((m) => resultOf(m) && fxStatus(m) !== "off" && S.preds.get(m.id)?.size).reverse();
  if (ft === "bet365") return `<div class="section-title"><h2>🎰 Over 365</h2><span class="muted small">Juego virtual</span></div>${toggle}${viewBet365(open, played)}`;
  const next = open.length ? open.map(fantasyOpenCard).join("")
    : `<div class="card empty">No hay ningún Fantasy abierto ahora mismo.${isAdmin() ? `<br><button class="btn sm primary" style="margin-top:10px" data-act="atab-fx">⚙️ Abrir uno (Admin → Fantasy)</button>` : ""}</div>`;
  return `<div class="section-title"><h2>🎯 Fantasy</h2></div>
    ${toggle}
    ${next}
    <details class="card rules"><summary><b>📋 Cómo se puntúa</b></summary>
      <p class="small">Antes de cada partido predice el <b>portero</b>, el <b>cuarteto inicial</b> (los 4 de campo) y <b>quién marcará</b>. Al terminar, el admin pone la alineación y los goleadores reales:</p>
      <ul class="small"><li>⚽ <b>+${PTS.scorer}</b> por cada goleador acertado (con que marque uno, cuenta)</li><li>👟 <b>+${PTS.starter}</b> por cada jugador del cuarteto inicial acertado</li><li>🧤 <b>+${PTS.gk}</b> si aciertas el portero</li></ul>
      <p class="small muted">Las predicciones de los demás se ven cuando empieza el partido.</p>
    </details>
    <div class="section-title"><h3>🏆 Clasificación Fantasy</h3></div>
    <div class="card" style="padding:4px 12px">${t.length ? t.map(([pid, v], i) => `<div class="rate-row flat ${pid === S.me ? "meRow" : ""}" data-act="player" data-id="${pid}">
        <span class="rk">${["🥇", "🥈", "🥉"][i] || i + 1}</span><span class="nm">${esc(pname(pid))}</span>
        <span class="muted small">${v.n} ${v.n === 1 ? "partido" : "partidos"}</span><span class="avg hi">${v.pts}</span></div>`).join("")
      : `<div class="empty">Todavía no hay puntos. ¡Haz tu predicción para el próximo partido!</div>`}</div>
    ${played.length ? `<div class="section-title"><h3>Jornadas</h3></div>${played.map((m) => {
      const r = predPoints(m, S.preds.get(m.id).get(S.me));
      return `<div class="card match-row" style="grid-template-columns:36px 1fr auto" data-act="fx" data-id="${m.id}">
        ${crestImg(m.crest)}<div class="t">${m.isHome !== false ? "vs" : "@"} ${esc(m.rival)}<small>${m.golesGO}-${m.golesRival} · ${S.preds.get(m.id).size} predicciones${m.lineup?.starters?.length ? "" : " · falta la alineación"}</small></div>
        <div class="res ${r ? "W" : ""}">${r ? `+${r.total}` : "—"}</div></div>`;
    }).join("")}` : ""}`;
}

// Detalle de un partido: alineación real y puntos de cada uno
function fantasyMatchModal(mid) {
  const m = S.matches.find((x) => x.id === mid);
  const lu = m.lineup || {};
  const scorers = goalsOf(m).map(([pid]) => pid);
  const rows = [...(S.preds.get(mid) || [])].filter(([pid]) => !predOpen(m) || isAdmin() || pid === S.me).map(([pid, pr]) => [pid, pr, predPoints(m, pr)])
    .sort((a, b) => (b[2]?.total ?? -1) - (a[2]?.total ?? -1));
  openModal(`<h3>🎯 ${m.isHome !== false ? "vs" : "@"} ${esc(m.rival)} · ${m.golesGO ?? "?"}-${m.golesRival ?? "?"}</h3>
    <div class="pred-sum">
      <div><b>🧤 Portero real</b>${chipNames([lu.gk].filter(Boolean))}</div>
      <div><b>👟 Cuarteto real</b>${chipNames(lu.starters)}</div>
      <div><b>⚽ Goleadores</b>${chipNames(scorers)}</div>
    </div>
    ${rows.map(([pid, pr, r]) => `<details class="rate-row"><summary><span class="rk">${pid === S.me ? "⭐" : ""}</span><span class="nm">${esc(pname(pid))}</span><span></span><span class="avg hi">${r ? `+${r.total}` : "—"}</span></summary>
      <div class="pred-sum small">
        <div><b>🧤</b>${chipNames([pr.gk].filter(Boolean), r ? (r.hitGk ? [pr.gk] : []) : null)}</div>
        <div><b>👟</b>${chipNames(pr.starters, r ? r.hitsStarters : null)}</div>
        <div><b>⚽</b>${chipNames(realScorers(pr.scorers), r ? r.hitsScorers : null)}</div>
        ${isAdmin() ? `<div><button class="btn sm" data-act="fxdel" data-id="${mid}" data-pid="${pid}">🗑️ Borrar la predicción de ${esc(pname(pid))}</button></div>` : ""}
      </div></details>`).join("") || `<p class="muted">Nadie hizo predicción.</p>`}
    <div class="acts">${isAdmin() ? `<button class="btn" data-act="fxadmin" data-id="${mid}">⚙️ Gestionar</button><button class="btn wine" data-act="goals" data-id="${mid}">📝 Resultado</button>` : ""}<button class="btn primary" data-act="close">Cerrar</button></div>`);
}

// ----- Pista de fútbol sala: portero + rombo (cierre, alas, pívot) -----
const POS = [
  ["pivot", "Pívot", 50, 13], ["alaI", "Ala izq.", 17, 37], ["alaD", "Ala der.", 83, 37],
  ["cierre", "Cierre", 50, 59], ["gk", "Portero", 50, 85],
];
function courtHtml() {
  const c = S.court;
  return `<div class="pitch">
    <span class="pl-mid"></span><span class="pl-circle"></span><span class="pl-area top"></span><span class="pl-area bot"></span>
    ${POS.map(([k, label, x, y]) => {
      const p = S.players.get(c.pos[k]);
      return `<button type="button" class="slot ${p ? "full" : ""}" style="left:${x}%;top:${y}%" data-act="slot" data-pos="${k}">
        ${p ? jersey(p) : `<span class="slot-empty">+</span>`}<span class="slot-l">${p ? esc(p.name) : label}</span></button>`;
    }).join("")}
  </div>`;
}
function pickerHtml(pos) {
  const label = POS.find((x) => x[0] === pos)[1];
  return `<div class="picker"><div class="bebas" style="font-size:20px">Elige ${label.toLowerCase()}</div>
    <div class="pick-grid">${fieldPlayers().map((p) => {
      const where = Object.entries(S.court.pos).find(([, v]) => v === p.id)?.[0];
      return `<div class="pick ${where === pos ? "sel" : ""}" data-act="slotpick" data-id="${p.id}">${jersey(p)}<div class="lbl">${esc(p.name)}${where && where !== pos ? ` · ${POS.find((x) => x[0] === where)[1]}` : ""}</div></div>`;
    }).join("")}</div>
    <div class="acts"><button type="button" class="btn" data-act="slotclear">Quitar</button><button type="button" class="btn primary" data-act="slotcancel">Volver</button></div></div>`;
}
const drawCourt = () => { const box = $modal.querySelector("#courtBox"); if (box) box.innerHTML = S.court.picking ? pickerHtml(S.court.picking) : courtHtml(); };
function courtFrom(obj) {
  const pos = { ...(obj?.pos || {}) };
  if (obj?.gk) pos.gk = obj.gk;
  // datos antiguos sin posiciones: repartir el cuarteto en el rombo
  if (!obj?.pos && obj?.starters) ["cierre", "alaI", "alaD", "pivot"].forEach((k, i) => { if (obj.starters[i]) pos[k] = obj.starters[i]; });
  return { pos, picking: null };
}
function courtValue() {
  const p = S.court.pos;
  const four = ["cierre", "alaI", "alaD", "pivot"];
  return { gk: p.gk || null, starters: four.map((k) => p[k]).filter(Boolean), pos: Object.fromEntries(four.filter((k) => p[k]).map((k) => [k, p[k]])) };
}

// Formulario de predicción
const chip = (name, id, checked, type = "checkbox") =>
  `<label class="chip"><input type="${type}" name="${name}" value="${id}" ${checked ? "checked" : ""}><span>${esc(pname(id))}</span></label>`;
function predictForm(mid) {
  const m = S.matches.find((x) => x.id === mid);
  if (!predOpen(m)) return toast("Las predicciones de este partido ya están cerradas");
  const pr = S.preds.get(mid)?.get(S.me) || {};
  S.court = courtFrom(pr);
  openModal(`<form data-form="predict" data-id="${mid}">
    <h3>🎯 Predicción · ${m.isHome !== false ? "vs" : "@"} ${esc(m.rival)}</h3>
    <p class="muted small">${predDeadlineText(m)}. Toca cada posición y elige la camiseta. Si aciertas un titular cuenta aunque juegue en otra posición.</p>
    <div id="courtBox"></div>
    <div class="bebas fx-h">⚽ ¿Quién marcará? <span class="muted small">(hasta ${PTS.maxScorers} · +${PTS.scorer} por acierto)</span></div>
    <div class="chips" data-max="${PTS.maxScorers}">${fieldPlayers().map((p) => chip("sc", p.id, pr.scorers?.includes(p.id))).join("")}</div>
    <div class="acts"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary" type="submit">Guardar predicción</button></div>
  </form>`);
  drawCourt();
}
async function savePrediction(form) {
  const v = courtValue();
  if (!v.gk) throw new Error("Elige el portero");
  if (v.starters.length !== 4) throw new Error("Rellena las 4 posiciones del rombo (cierre, alas y pívot)");
  const prev = S.preds.get(form.dataset.id)?.get(S.me);
  const keepBets = betTokens(prev?.scorers);
  const scorers = [...new FormData(form).getAll("sc"), ...keepBets].slice(0, 12);
  await setDoc(doc(db, "matches", form.dataset.id, "predictions", S.me), { ...v, scorers, updatedAt: serverTimestamp() });
  toast("¡Predicción guardada! 🎯");
}
// Alineación real (admin, en el formulario de resultado): asistentes + pista
function lineupInputs(m) {
  S.court = courtFrom(m.lineup);
  return `<div class="bebas fx-h">✅ ¿Quién fue al partido? <span class="muted small">(pueden valorar y ser valorados)</span></div>
    <div class="chips">${fieldPlayers().map((p) => chip("att", p.id, wentTo(m, p.id))).join("")}</div>
    <div class="bebas fx-h">🏟️ Quinteto inicial</div>
    <div id="courtBox"></div>`;
}
function readLineup() { return courtValue(); }
function readAttendance(form, m) {
  const went = new Set(new FormData(form).getAll("att"));
  const votes = { ...(m.votes || {}) };
  for (const p of fieldPlayers()) {
    if (went.has(p.id)) votes[p.id] = "si";
    else if (votes[p.id] === "si") votes[p.id] = "no";
  }
  return votes;
}

// ----- tarjetas -----
const cardsOf = (m) => Object.entries(m.cards || {}).filter(([, c]) => (c.y || 0) + (c.r || 0) > 0);
function cardsLine(m) {
  const c = cardsOf(m);
  if (!c.length) return "";
  return `<div class="scorers">${c.map(([pid, v]) => `${"🟨".repeat(v.y || 0)}${"🟥".repeat(v.r || 0)} ${esc(pname(pid))}`).join(" · ")}</div>`;
}
function cardsTable() {
  const out = {};
  for (const m of S.matches) for (const [pid, c] of cardsOf(m)) {
    (out[pid] ||= { y: 0, r: 0 }); out[pid].y += c.y || 0; out[pid].r += c.r || 0;
  }
  for (const p of S.players.values()) {
    const b = p.cardsBase || {};
    if ((+b.y || 0) + (+b.r || 0) > 0) { (out[p.id] ||= { y: 0, r: 0 }); out[p.id].y += +b.y || 0; out[p.id].r += +b.r || 0; }
  }
  return Object.entries(out).filter(([pid]) => S.players.has(pid)).sort((a, b) => b[1].r - a[1].r || b[1].y - a[1].y);
}
function viewCards() {
  const t = cardsTable();
  if (!t.length) return `<div class="card empty">🟨 Ninguna tarjeta esta temporada. ¡Así da gusto!</div>`;
  return `<div class="card" style="padding:4px 12px">
    <div class="rate-row flat head"><span></span><span class="muted small">Jugador</span><span class="muted small">🟨</span><span class="muted small" style="text-align:center">🟥</span></div>
    ${t.map(([pid, v], i) => `<div class="rate-row flat ${pid === S.me ? "meRow" : ""}" data-act="player" data-id="${pid}">
      <span class="rk">${i + 1}</span><span class="nm">${esc(pname(pid))} <span class="muted small">#${esc(S.players.get(pid)?.number ?? "")}</span></span>
      <span class="cardn y">${v.y}</span><span class="cardn r">${v.r}</span></div>`).join("")}</div>`;
}
function cardsForm(mid) {
  const m = S.matches.find((x) => x.id === mid);
  const list = fieldPlayers().sort((a, b) => wentTo(m, b.id) - wentTo(m, a.id));
  const st = (name, v) => `<span class="stepper"><button type="button" class="btn sm" data-act="g-minus">−</button><input type="number" name="${name}" min="0" max="5" value="${v || 0}"><button type="button" class="btn sm" data-act="g-plus">+</button></span>`;
  openModal(`<form data-form="cards" data-id="${mid}">
    <h3>🟨🟥 Tarjetas · ${m.isHome !== false ? "vs" : "@"} ${esc(m.rival)}</h3>
    <p class="muted small">Se actualiza al momento en el móvil de todos.</p>
    ${list.map((p) => `<div class="goal-edit"><span><b>${esc(p.name)}</b> <span class="muted small">#${esc(p.number)}</span></span>
      <span style="display:flex;gap:10px;align-items:center">🟨${st("y_" + p.id, m.cards?.[p.id]?.y)} 🟥${st("r_" + p.id, m.cards?.[p.id]?.r)}</span></div>`).join("")}
    <div class="acts"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary" type="submit">Guardar</button></div>
  </form>`);
}
async function saveCards(form) {
  const cards = {};
  for (const [k, v] of new FormData(form).entries()) {
    const [t, ...rest] = k.split("_"); const pid = rest.join("_");
    if (!["y", "r"].includes(t) || !(+v > 0)) continue;
    (cards[pid] ||= { y: 0, r: 0 })[t] = Math.min(5, Math.floor(+v));
  }
  await updateDoc(doc(db, "matches", form.dataset.id), { cards, updatedAt: serverTimestamp() });
  toast("Tarjetas guardadas 🟨");
}

// =====================================================================
//  MÁS (perfil, multas, administración)
// =====================================================================
function syncCoachBookSubscription() {
  if (canReadCoachBook()) {
    if (!S.coachUnsub) {
      S.coachUnsub = onSnapshot(doc(db, "coachBook", "main"), (s) => {
        S.coachBook = s.exists() ? s.data() : { trainings: [], matches: [] };
        render();
      }, () => { S.coachBook = null; });
    }
  } else if (S.coachUnsub) {
    S.coachUnsub(); S.coachUnsub = null; S.coachBook = null;
  }
}
function coachBookCtx() {
  const effectiveBook = viewAsRole() === "coach"
    ? (S.coachBookPreview ||= { trainings: [...(S.coachBook?.trainings || [])], matches: [...(S.coachBook?.matches || [])] })
    : (S.coachBook || { trainings: [], matches: [] });
  return { S: { ...S, coachBook: effectiveBook }, sortedPlayers, isStaff, isHeadCoach, isAdmin, canEditCoachBook };
}
function viewCoachBook() {
  if (!canReadCoachBook()) return `<div class="card empty">🔒 Este cuaderno es privado del entrenador.</div>`;
  const previewNotice = viewAsRole() ? `<div class="banner" style="margin-bottom:10px;border-color:rgba(56,189,248,.5);background:rgba(56,189,248,.12)">👁️ <span><b>Modo vista previa del Entrenador:</b> así ve Toni su Cuaderno Privado.${!S.coachBook ? " (Sus notas privadas reales permanecen ocultas salvo que te dé permiso de lectura)." : ""}</span></div>` : "";
  return previewNotice + renderCoachBookView(coachBookCtx());
}
function viewGoalkeepers() {
  const gks = sortedPlayers().filter((p) => !isStaff(p) && (p.position === "Portero" || hasRole(p, "goalkeeper") || ["sinuhe-11", "llorens-19"].includes(p.id)));
  const played = S.matches.filter(resultOf);
  const nxM = nextMatch();
  const nxT = S.trainings.find((t) => !t.suspended && toDate(t.pollDeadline) > new Date());
  const closedT = S.trainings.filter((t) => !t.suspended && toDate(t.pollDeadline) && toDate(t.pollDeadline) < new Date());
  const voteTag = (v) => v === "si" ? `<span class="tag ok">✅ Voy</span>` : v === "tarde" ? `<span class="tag gold">⏰ Tarde</span>` : v === "duda" ? `<span class="tag" style="color:#38bdf8">❓ Duda</span>` : v === "no" ? `<span class="tag ko">❌ No voy</span>` : `<span class="tag">⏳ Sin votar</span>`;

  return `<div class="section-title"><h2>🧤 Zona Porteros</h2><span class="muted small">Seguimiento de portería</span></div>
    <div class="card hero" style="margin-bottom:10px">
      <div class="row-between">
        <div>
          <h3 style="margin:0">🧤 Panel Entrenador de Porteros</h3>
          <div class="muted small" style="margin-top:2px">Estadísticas, disponibilidad para el próximo partido/entreno y media FIFA de los porteros.</div>
        </div>
        <span class="tag gold">${gks.length} porteros</span>
      </div>
      ${nxM ? `<div class="lab-meta" style="margin-top:10px"><div>⚽ <b>Próximo partido:</b> ${nxM.isHome !== false ? "vs" : "@"} ${esc(nxM.rival)} ${toDate(nxM.date) ? `(${fmtShort(toDate(nxM.date))}${nxM.timeKnown ? " " + fmtTime(toDate(nxM.date)) : ""})` : ""}</div></div>` : ""}
    </div>
    ${gks.map((p) => {
      const f = computeFifaStats(profileCtx(), p.id);
      const myM = played.filter((m) => (m.actaPlayers?.length ? m.actaPlayers.includes(p.id) : m.votes?.[p.id] === "si"));
      const gcTot = myM.reduce((a, m) => a + (+m.golesRival || 0), 0);
      const gcAvg = myM.length ? (gcTot / myM.length).toFixed(1) : "—";
      const tYes = closedT.filter((t) => t.votes?.[p.id] === "si").length;
      return `<div class="card gk-card" style="margin-bottom:10px">
        <div style="display:flex;gap:12px;align-items:center">
          <div class="gk-photo" data-act="player" data-id="${esc(p.id)}">
            <img src="players/${esc(p.id)}.jpg?v=1.13" alt="${esc(p.name)}" onerror="if(!this.dataset.fb){this.dataset.fb=1;this.src='players/${esc(p.id)}.webp';}">
            <span class="pod-num bebas">#${esc(p.number)}</span>
          </div>
          <div style="flex:1;min-width:0">
            <div class="row-between">
              <b style="font-size:17px">${esc(p.name)}</b>
              <span class="tag gold bebas" style="font-size:16px">OVR ${f?.ovr ?? "—"}</span>
            </div>
            <div class="muted small" style="margin:2px 0 6px">${myM.length} partidos · ${gcAvg} GC/part. · 🏃 ${tYes}/${closedT.length} entrenos</div>
            <div class="cb-chips">
              ${(f?.stats || []).map(([k, v]) => `<span class="cb-tag"><b style="color:var(--gold)">${v}</b> ${k}</span>`).join("")}
            </div>
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;padding-top:8px;border-top:1px dashed var(--card-b);align-items:center">
          ${nxM ? `<span class="muted small">Partido:</span> ${voteTag(nxM.votes?.[p.id])}` : ""}
          ${nxT ? `<span class="muted small" style="margin-left:6px">Entreno:</span> ${voteTag(nxT.votes?.[p.id])}` : ""}
          <button type="button" class="btn sm" style="margin-left:auto" data-act="player" data-id="${esc(p.id)}">Ver carta FIFA ›</button>
        </div>
      </div>`;
    }).join("") || `<div class="card empty">No hay porteros asignados todavía.</div>`}`;
}
function viewTactics() {
  return renderTacticsView({ S, sortedPlayers, isStaff, canEdit: isCoach() });
}

function viewMore() {
  const p = me();
  const pend = finesOf(S.me).filter((f) => !f.paid).reduce((a, f) => a + (+f.price || 0), 0);
  const item = (tab, ic, title, sub) => `<div class="card more-item" data-act="tab" data-tab="${tab}"><span class="mi-ic">${ic}</span><div><b>${title}</b><div class="muted small">${sub}</div></div><span class="mi-go">›</span></div>`;
  const roles = getAllRoles();
  const curVa = viewAsRole();
  const viewAsCard = isRealAdmin() ? `<div class="card" style="margin-bottom:10px;border-color:rgba(56,189,248,.4)">
    <div class="row-between" style="margin-bottom:6px">
      <h3 style="margin:0">👁️ Ver app como otro rol</h3>
      ${curVa ? `<button type="button" class="btn sm primary" data-act="view-as-clear">Volver a Admin</button>` : `<span class="tag">Solo admins</span>`}
    </div>
    <p class="muted small" style="margin:0 0 8px">Comprueba exactamente qué barra, pestañas y pantallas ve cada perfil del club:</p>
    <div class="perm-chips">
      <button type="button" class="perm-chip ${!curVa ? "on" : ""}" data-act="view-as-clear">${!curVa ? "✓ " : ""}👑 Admin (normal)</button>
      ${Object.values(roles).filter((r) => r.key !== "admin").map((r) => `<button type="button" class="perm-chip ${curVa === r.key ? "on" : ""}" data-act="view-as" data-k="${esc(r.key)}">${curVa === r.key ? "✓ " : ""}${esc(r.label)}</button>`).join("")}
    </div>
  </div>` : "";
  return `<div class="section-title"><h2>Más</h2></div>
    ${viewAsCard}
    ${canSeeTab("multas") ? `<div data-act="tab" data-tab="multas" class="piggy-link">${piggyBank()}</div>` : ""}
    ${item("perfil", "👕", "Mi perfil", `${esc(p.fullName || p.name)} · ${isStaff(p) ? esc(p.position) : "Dorsal " + esc(p.number)}`)}
    ${canSeeTab("cuaderno") ? item("cuaderno", "📓", "Cuaderno del Míster", "Historial de entrenos (30 días), jugadas y vestuario") : ""}
    ${canSeeTab("porteros") ? item("porteros", "🧤", "Zona Porteros", "Estadísticas, disponibilidad y cartas de portería") : ""}
    ${canSeeTab("tacticas") ? item("tacticas", "📋", "Pizarra Táctica", "Campo, jugadores, balón, flechas y jugadas guardadas") : ""}
    ${canSeeTab("multas") ? item("multas", "🐷", "Multas y hucha de la cena", `Hucha: ${money(S.fines.reduce((a, f) => a + (+f.price || 0), 0))} · ${pend ? `debes ${money(pend)}` : "estás al día 👍"}`) : ""}
    ${isAdmin() ? item("admin", "🛠️", "Administración", "Partidos, Fantasy, entrenos, jugadores, ajustes") : ""}`;
}
const backToMore = () => `<button class="btn sm ghost" style="margin-top:10px" data-act="tab" data-tab="mas">‹ Más</button>`;

// =====================================================================
//  FOTOS Y VÍDEOS: un álbum por partido. Los sube el fotógrafo (o un admin).
//  Se guardan en la base de datos (gratis, 1 GB en total): miniatura en photos/{id} y el archivo
//  (foto de 2048 px o vídeo comprimido) troceado en photos/{id}/chunks/{n}.
// =====================================================================
const CHUNK = 700000;               // caracteres por trozo (cabe de sobra en un documento)
const FREE_BYTES = 1024 * 1024 * 1024; // espacio gratis de la base de datos
const VIDEO_MAX_SECONDS = 120;
const VIDEO_MAX_BYTES = 30 * 1024 * 1024;
const photoEvents = () => S.matches.filter((m) => matchStarted(m) || S.albums[m.id]?.count).slice().reverse();
const mediaLabel = (a) => {
  const v = a?.videos || 0, f = (a?.count || 0) - v;
  const parts = [];
  if (f) parts.push(`${f} ${f === 1 ? "foto" : "fotos"}`);
  if (v) parts.push(`${v} ${v === 1 ? "vídeo" : "vídeos"}`);
  return parts.join(" · ") || "sin fotos";
};
const usedBytes = () => Object.values(S.albums).reduce((t, a) => t + (a.bytes || (a.count || 0) * 450000), 0);
const mb = (n) => `${Math.round(n / 1048576)} MB`;
const fmtDur = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
function viewPhotos() {
  if (S.albumOpen) return viewAlbum(S.albumOpen);
  const ev = photoEvents();
  const all = Object.values(S.albums);
  const nxM = nextMatch();
  const photoHero = isPhotographer() ? `<div class="card hero" style="margin-bottom:10px">
    <div class="row-between">
      <div>
        <h3 style="margin:0">📸 Panel de Fotógrafo</h3>
        <div class="muted small" style="margin-top:2px">Sube fotos y vídeos a cualquier partido y se avisará automáticamente al equipo.</div>
      </div>
      <span class="tag gold">${all.reduce((a, x) => a + (x.count || 0), 0)} archivos</span>
    </div>
    ${nxM ? `<div class="lab-meta" style="margin-top:10px"><div>📅 <b>Próxima sesión (partido):</b> ${nxM.isHome !== false ? "vs" : "@"} ${esc(nxM.rival)} · ${toDate(nxM.date) ? `${cap(fmtDay(toDate(nxM.date)))}${nxM.timeKnown ? " · " + fmtTime(toDate(nxM.date)) : ""}` : "Por confirmar"}${nxM.venue ? ` · 📍 ${esc(nxM.venue)}` : ""}</div></div>` : ""}
    <div style="margin-top:8px">${storageBar()}</div>
  </div>` : "";
  return `<div class="section-title"><h2>📷 Fotos y vídeos</h2><span class="muted small">${mediaLabel({ count: all.reduce((a, x) => a + (x.count || 0), 0), videos: all.reduce((a, x) => a + (x.videos || 0), 0) })}</span></div>
    ${photoHero}
    ${ev.length ? `<div class="albums">${ev.map((m) => {
      const a = S.albums[m.id]; const d = toDate(m.date);
      return `<div class="album" data-act="album" data-id="${m.id}">
        <div class="album-cover">${a?.cover ? `<img src="${a.cover}" alt="">` : crestImg(m.crest, "lg")}${a?.videos ? `<span class="vbadge">▶ ${a.videos}</span>` : ""}</div>
        <div class="album-info"><b>${m.isHome !== false ? "vs" : "@"} ${esc(m.rival)}</b>
        <span class="muted small">${d ? fmtShort(d) : ""}${resultOf(m) ? ` · ${m.golesGO}-${m.golesRival}` : ""} · ${mediaLabel(a)}</span></div>
      </div>`;
    }).join("")}</div>` : `<div class="card empty">Todavía no hay partidos jugados.</div>`}`;
}
function storageBar() {
  const used = usedBytes(), pct = Math.min(100, (used / FREE_BYTES) * 100);
  return `<div class="storage"><div class="small">💾 Espacio usado: <b>${mb(used)}</b> de ${mb(FREE_BYTES)} gratis</div>
    <div class="goal-bar"><div class="goal-paid" style="width:${pct}%;${pct > 85 ? "background:var(--ko)" : ""}"></div></div></div>`;
}
function viewAlbum(mid) {
  const m = S.matches.find((x) => x.id === mid);
  if (!m) { S.albumOpen = null; return viewPhotos(); }
  const list = S.photos.get(mid);
  if (!list) loadAlbum(mid);
  const up = S.uploading;
  return `<button class="btn sm ghost" style="margin-top:10px" data-act="album-back">‹ Eventos</button>
    <div class="section-title"><h2>${m.isHome !== false ? "vs" : "@"} ${esc(m.rival)}</h2><span class="muted small">${toDate(m.date) ? fmtShort(toDate(m.date)) : ""}</span></div>
    ${isPhotographer() ? `<label class="btn primary block upl ${up ? "busy" : ""}">${up ? `⏳ ${esc(up.label || `Subiendo ${up.done}/${up.total}…`)}` : "📤 Subir fotos y vídeos"}
      <input type="file" accept="image/*,video/*" multiple data-upload="${mid}" ${up ? "disabled" : ""} hidden></label>
      ${up ? `<p class="muted small" style="text-align:center">No cierres la app ni cambies de pantalla hasta que termine.</p>` : `<p class="muted small">Vídeos de hasta ${VIDEO_MAX_SECONDS / 60} minutos. Si son grandes se comprimen en el móvil (tarda lo que dura el vídeo).</p>`}` : ""}
    ${!list ? `<div class="loading"><div class="ball"></div>Cargando…</div>`
      : list.length ? `<p class="muted small">Toca una foto o un vídeo para verlo en grande y descargarlo.</p><div class="photo-grid">${list.map((ph, i) => `<button class="ph" data-act="photo" data-id="${mid}" data-i="${i}"><img src="${ph.thumb}" alt="${ph.type === "video" ? "Vídeo" : "Foto"} ${i + 1}" loading="lazy">${ph.type === "video" ? `<span class="play">▶</span><span class="dur">${fmtDur(ph.duration || 0)}</span>` : ""}</button>`).join("")}</div>`
      : `<div class="card empty">Aún no hay fotos ni vídeos de este partido.</div>`}`;
}
async function loadAlbum(mid) {
  if (S.loadingAlbum === mid) return;
  S.loadingAlbum = mid;
  try {
    const snap = await getDocs(query(collection(db, "photos"), where("matchId", "==", mid)));
    S.photos.set(mid, snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (toDate(a.createdAt) ?? 0) - (toDate(b.createdAt) ?? 0)));
  } catch (e) { toast("No se pudieron cargar las fotos: " + e.message); S.photos.set(mid, []); }
  S.loadingAlbum = null;
  render();
}
// Reducir la foto en el móvil antes de subirla
async function toJpeg(file, max, quality) {
  let src;
  try { src = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch { src = await new Promise((ok, ko) => { const im = new Image(); im.onload = () => ok(im); im.onerror = ko; im.src = URL.createObjectURL(file); }); }
  const w0 = src.width, h0 = src.height, k = Math.min(1, max / Math.max(w0, h0));
  const c = document.createElement("canvas"); c.width = Math.round(w0 * k); c.height = Math.round(h0 * k);
  c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
  return { url: c.toDataURL("image/jpeg", quality), w: c.width, h: c.height };
}
// ---- vídeo ----
function loadVideo(file) {
  return new Promise((ok, ko) => {
    const v = document.createElement("video");
    v.preload = "auto"; v.playsInline = true; v.setAttribute("playsinline", ""); v.src = URL.createObjectURL(file);
    v.onloadedmetadata = async () => {
      // algunos vídeos (WebM de Android) no traen la duración: saltar al final para que el navegador la calcule
      if (!isFinite(v.duration)) {
        await new Promise((r) => { v.ondurationchange = () => { if (isFinite(v.duration)) r(); }; v.currentTime = 1e7; setTimeout(r, 5000); });
        v.ondurationchange = null;
        v.currentTime = 0;
      }
      ok(v);
    };
    v.onerror = () => ko(new Error("este formato de vídeo no se puede leer en este móvil"));
  });
}
async function videoThumb(v) {
  await new Promise((ok) => { v.onseeked = ok; v.currentTime = Math.min(0.5, (v.duration || 1) / 2); setTimeout(ok, 3000); });
  const k = Math.min(1, 480 / Math.max(v.videoWidth, v.videoHeight));
  const c = document.createElement("canvas"); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
  c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.7);
}
const canCompress = () => typeof MediaRecorder !== "undefined" && !!HTMLCanvasElement.prototype.captureStream;
// Comprime el vídeo reproduciéndolo dentro de la app y grabándolo a 720p (tarda lo que dura el vídeo)
async function compressVideo(v, onProgress) {
  const k = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
  const c = document.createElement("canvas");
  c.width = Math.max(2, Math.round((v.videoWidth * k) / 2) * 2); c.height = Math.max(2, Math.round((v.videoHeight * k) / 2) * 2);
  const ctx = c.getContext("2d");
  const stream = c.captureStream(30);
  let ac = null;
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    await ac.resume();
    const dest = ac.createMediaStreamDestination();
    ac.createMediaElementSource(v).connect(dest); // el sonido va a la grabación, no a los altavoces
    dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
  } catch { v.muted = true; }
  const mime = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp8,opus", "video/webm"].find((t) => MediaRecorder.isTypeSupported?.(t)) || "";
  const rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 1800000, audioBitsPerSecond: 96000 });
  const parts = [];
  rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  const stopped = new Promise((ok) => { rec.onstop = ok; });
  v.currentTime = 0;
  await new Promise((ok) => { v.onseeked = ok; setTimeout(ok, 1500); });
  rec.start(1000);
  try { await v.play(); } catch { v.muted = true; await v.play(); }
  const timer = setInterval(() => { ctx.drawImage(v, 0, 0, c.width, c.height); onProgress(v.currentTime / v.duration); }, 33);
  await new Promise((ok) => { v.onended = ok; });
  clearInterval(timer); rec.stop(); await stopped;
  ac?.close?.();
  return new Blob(parts, { type: (rec.mimeType || mime || "video/webm").split(";")[0] });
}
const blobToB64 = (blob) => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = ko; r.readAsDataURL(blob); });
// Guarda un archivo troceado: primero los trozos (en tandas) y al final la ficha, para que no aparezca a medias
async function saveMedia(mid, b64, meta, onProgress) {
  const parts = []; for (let i = 0; i < b64.length; i += CHUNK) parts.push(b64.slice(i, i + CHUNK));
  const ref = doc(collection(db, "photos"));
  try {
    for (let i = 0; i < parts.length; i += 10) {
      const bt = writeBatch(db);
      parts.slice(i, i + 10).forEach((d, j) => bt.set(doc(db, "photos", ref.id, "chunks", String(i + j)), { d }));
      await bt.commit();
      onProgress?.(Math.min(1, (i + 10) / parts.length));
    }
    const bt = writeBatch(db);
    bt.set(ref, { matchId: mid, ...meta, n: parts.length, bytes: b64.length, by: S.me, createdAt: serverTimestamp() });
    bt.set(doc(db, "albums", mid), { count: increment(1), bytes: increment(b64.length), updatedAt: serverTimestamp(),
      ...(meta.type === "video" ? { videos: increment(1) } : {}), ...(S.albums[mid]?.cover ? {} : { cover: meta.thumb }) }, { merge: true });
    await bt.commit();
  } catch (e) {
    // limpiar trozos sueltos si algo falló
    const bt = writeBatch(db); parts.forEach((_, k) => bt.delete(doc(db, "photos", ref.id, "chunks", String(k)))); bt.commit().catch(() => {});
    throw e;
  }
}
async function uploadPhotos(mid, files) {
  files = [...files].filter((f) => f.type.startsWith("image/") || f.type.startsWith("video/"));
  if (!files.length) return;
  S.uploading = { done: 0, total: files.length }; render();
  let okF = 0, okV = 0;
  const setLabel = (t) => { S.uploading.label = t; render(); };
  for (const f of files) {
    const n = `${S.uploading.done + 1}/${files.length}`;
    try {
      if (f.type.startsWith("image/")) {
        setLabel(`Subiendo ${n}…`);
        const big = await toJpeg(f, 2048, 0.85);
        const thumb = await toJpeg(f, 480, 0.7);
        await saveMedia(mid, big.url.split(",")[1], { type: "photo", mime: "image/jpeg", thumb: thumb.url, w: big.w, h: big.h });
        okF++;
      } else {
        setLabel(`Preparando vídeo ${n}…`);
        const v = await loadVideo(f);
        if (isFinite(v.duration) && v.duration > VIDEO_MAX_SECONDS + 1) throw new Error(`dura ${fmtDur(v.duration)}; el máximo son ${VIDEO_MAX_SECONDS / 60} minutos. Recórtalo en la galería del móvil.`);
        const thumb = await videoThumb(v);
        let blob = f;
        if (f.size > 8 * 1024 * 1024 && canCompress()) {
          blob = await compressVideo(v, (p) => setLabel(`Comprimiendo vídeo ${n}… ${Math.round(p * 100)}%`));
        }
        if (blob.size > VIDEO_MAX_BYTES) throw new Error(`es demasiado grande (${mb(blob.size)}). Recórtalo o grábalo en menos calidad.`);
        if (usedBytes() + blob.size * 1.37 > FREE_BYTES) throw new Error("no queda espacio gratis. Borra fotos o vídeos antiguos.");
        const b64 = await blobToB64(blob);
        await saveMedia(mid, b64, { type: "video", mime: blob.type || f.type || "video/mp4", thumb, w: v.videoWidth, h: v.videoHeight, duration: isFinite(v.duration) ? Math.round(v.duration) : 0 },
          (p) => setLabel(`Subiendo vídeo ${n}… ${Math.round(p * 100)}%`));
        okV++;
      }
    } catch (e) { toast(`No se pudo subir ${f.name}: ${e.message}`); }
    S.uploading.done++; render();
  }
  S.uploading = null; S.photos.delete(mid);
  const msg = [okF && `${okF} ${okF === 1 ? "foto" : "fotos"}`, okV && `${okV} ${okV === 1 ? "vídeo" : "vídeos"}`].filter(Boolean).join(" y ");
  if (msg) toast(`📷 Subido: ${msg}. Se avisará al equipo.`);
  loadAlbum(mid);
}
async function fullPhotoUrl(ph) {
  if (S.fullCache.has(ph.id)) return S.fullCache.get(ph.id);
  const snap = await getDocs(collection(db, "photos", ph.id, "chunks"));
  const b64 = snap.docs.sort((a, b) => +a.id - +b.id).map((d) => d.data().d).join("");
  const bin = atob(b64); const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: ph.mime || "image/jpeg" }));
  S.fullCache.set(ph.id, url);
  return url;
}
async function openPhoto(mid, i) {
  const list = S.photos.get(mid) || []; const ph = list[i]; if (!ph) return;
  S.viewer = { mid, i };
  const isV = ph.type === "video";
  openModal(`<div class="viewer">
    <div class="viewer-img">${isV ? `<video id="vvid" controls playsinline poster="${ph.thumb}"></video>` : `<img src="${ph.thumb}" alt="" id="vimg">`}
      <div class="viewer-load">${isV ? `Cargando vídeo (${mb(ph.bytes * 0.75 || 0)})…` : "Cargando foto…"}</div></div>
    <div class="viewer-bar">
      <button class="btn sm" data-act="photo" data-id="${mid}" data-i="${(i - 1 + list.length) % list.length}" ${list.length < 2 ? "disabled" : ""}>‹</button>
      <span class="muted small">${i + 1} / ${list.length}</span>
      <button class="btn sm" data-act="photo" data-id="${mid}" data-i="${(i + 1) % list.length}" ${list.length < 2 ? "disabled" : ""}>›</button>
    </div>
    <div class="acts">
      ${isPhotographer() ? `<button class="btn" data-act="photo-del" data-id="${mid}" data-i="${i}">🗑️</button>` : ""}
      <button class="btn" data-act="close">Cerrar</button>
      <button class="btn primary" data-act="photo-dl" data-id="${mid}" data-i="${i}">⬇️ Descargar</button>
    </div></div>`);
  try {
    const url = await fullPhotoUrl(ph);
    if (S.viewer?.mid === mid && S.viewer?.i === i) {
      const el = $modal.querySelector(isV ? "#vvid" : "#vimg"); if (el) el.src = url;
      $modal.querySelector(".viewer-load")?.remove();
    }
  } catch (e) { toast("No se pudo cargar: " + e.message); }
}
const extOf = (mime) => ({ "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" }[mime] || (String(mime).startsWith("video/") ? "mp4" : "jpg"));
async function downloadPhoto(mid, i) {
  const ph = (S.photos.get(mid) || [])[i]; const m = S.matches.find((x) => x.id === mid);
  toast("Preparando descarga…");
  const url = await fullPhotoUrl(ph);
  const blob = await (await fetch(url)).blob();
  const mime = ph.mime || "image/jpeg";
  const name = `GameOverFC_${slug(m?.rival || "partido")}_${i + 1}.${extOf(mime)}`;
  const file = new File([blob], name, { type: mime });
  // iPhone: menú de compartir → "Guardar imagen/vídeo". Android/ordenador: descarga directa.
  if (/iphone|ipad|ipod/i.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: "Game Over FC" }); return; } catch (e) { if (e.name === "AbortError") return; }
  }
  const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  toast(ph.type === "video" ? "⬇️ Vídeo descargado" : "⬇️ Foto descargada");
}
async function deletePhoto(mid, i) {
  const list = S.photos.get(mid) || []; const ph = list[i]; if (!ph) return;
  const isV = ph.type === "video";
  if (!(await confirmBox(isV ? "¿Borrar este vídeo?" : "¿Borrar esta foto?", "Desaparecerá del álbum para todos."))) return;
  const keys = Array.from({ length: ph.n || 1 }, (_, k) => k);
  for (let i0 = 0; i0 < keys.length; i0 += 400) {
    const bt = writeBatch(db); keys.slice(i0, i0 + 400).forEach((k) => bt.delete(doc(db, "photos", ph.id, "chunks", String(k)))); await bt.commit();
  }
  const bt = writeBatch(db);
  bt.delete(doc(db, "photos", ph.id));
  const rest = list.filter((x) => x.id !== ph.id);
  if (!rest.length) bt.delete(doc(db, "albums", mid));
  else bt.set(doc(db, "albums", mid), { count: increment(-1), bytes: increment(-(ph.bytes || 0)), ...(isV ? { videos: increment(-1) } : {}),
    ...(S.albums[mid]?.cover === ph.thumb ? { cover: rest[0].thumb } : {}) }, { merge: true });
  await bt.commit();
  S.photos.set(mid, rest);
  toast(isV ? "Vídeo borrado" : "Foto borrada");
  render();
}

// =====================================================================
//  MULTAS
// =====================================================================
const DEFAULT_FINE_TYPES = [
  { id: "retraso-entreno", name: "Retraso sin avisar en el entreno", price: 3 },
  { id: "retraso-partido", name: "Retraso sin avisar en el partido", price: 5 },
  { id: "amarilla", name: "Tarjeta amarilla (mal comportamiento)", price: 8 },
  { id: "roja", name: "Tarjeta roja", price: 10 },
];
const fineTypes = () => S.fineTypes ?? DEFAULT_FINE_TYPES;
const dinnerGoal = () => +(S.fineGoal || 200);
// Hucha virtual para la cena del equipo: se llena con el dinero de las multas
function piggyBank() {
  const total = S.fines.reduce((a, f) => a + (+f.price || 0), 0);
  const paid = S.fines.filter((f) => f.paid).reduce((a, f) => a + (+f.price || 0), 0);
  const goal = dinnerGoal();
  const lvl = (x) => Math.max(0, Math.min(1, x / goal));
  const top = 43, h = 124, yPaid = top + h * (1 - lvl(paid)), yTotal = top + h * (1 - lvl(total));
  const pct = Math.round(lvl(total) * 100);
  return `<div class="card piggy">
    <div class="piggy-title">🐷 Hucha de la cena del equipo</div>
    <svg class="pig" viewBox="0 0 240 200" role="img" aria-label="Hucha con ${money(total)}">
      <defs>
        <linearGradient id="pigG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffc1d9"/><stop offset="1" stop-color="#ec5f95"/></linearGradient>
        <linearGradient id="goldG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff1a8"/><stop offset=".5" stop-color="#f2c544"/><stop offset="1" stop-color="#c8920e"/></linearGradient>
        <pattern id="pendP" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="#f2c544" opacity=".25"/><rect width="4" height="8" fill="#f2c544" opacity=".55"/></pattern>
        <clipPath id="pigClip"><ellipse cx="125" cy="105" rx="85" ry="62"/></clipPath>
        <radialGradient id="shine" cx=".35" cy=".3" r=".6"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
      </defs>
      <ellipse cx="125" cy="188" rx="80" ry="7" fill="rgba(0,0,0,.25)"/>
      <rect x="62" y="150" width="20" height="34" rx="8" fill="#e2508a"/><rect x="92" y="156" width="20" height="30" rx="8" fill="#d94680"/>
      <rect x="140" y="156" width="20" height="30" rx="8" fill="#d94680"/><rect x="168" y="150" width="20" height="34" rx="8" fill="#e2508a"/>
      <path d="M207 98 q18 -6 14 8 q-4 12 -14 4 q-6 -6 4 -10" fill="none" stroke="#e2508a" stroke-width="5" stroke-linecap="round"/>
      <ellipse cx="125" cy="105" rx="85" ry="62" fill="url(#pigG)"/>
      <g clip-path="url(#pigClip)">
        <rect x="30" y="${yTotal.toFixed(1)}" width="200" height="200" fill="url(#pendP)"/>
        <rect x="30" y="${yPaid.toFixed(1)}" width="200" height="200" fill="url(#goldG)"/>
        ${paid > 0 ? `<path d="M30 ${yPaid.toFixed(1)} q25 -6 50 0 t50 0 t50 0 t50 0 v6 h-200 z" fill="#fff6c4" opacity=".55"/>` : ""}
        ${[[70, 150], [105, 158], [150, 152], [180, 160], [125, 140], [88, 132], [162, 136]].filter(([, y]) => y > yPaid + 8).map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9" fill="#ffd95a" stroke="#b8860b" stroke-width="2"/><text x="${x}" y="${y + 4}" text-anchor="middle" font-size="11" font-weight="800" fill="#8a6100">€</text>`).join("")}
      </g>
      <ellipse cx="125" cy="105" rx="85" ry="62" fill="url(#shine)"/>
      <ellipse cx="125" cy="105" rx="85" ry="62" fill="none" stroke="#c43c75" stroke-width="3"/>
      <path d="M78 52 l-8 -30 l30 18 z" fill="#ec5f95" stroke="#c43c75" stroke-width="3" stroke-linejoin="round"/>
      <path d="M150 48 l14 -26 l10 30 z" fill="#ec5f95" stroke="#c43c75" stroke-width="3" stroke-linejoin="round"/>
      <ellipse cx="44" cy="112" rx="20" ry="16" fill="#f47aa8" stroke="#c43c75" stroke-width="3"/>
      <ellipse cx="38" cy="112" rx="3.5" ry="5" fill="#a52a5c"/><ellipse cx="50" cy="112" rx="3.5" ry="5" fill="#a52a5c"/>
      <circle cx="74" cy="88" r="6" fill="#3b1027"/><circle cx="76" cy="86" r="2" fill="#fff"/>
      <rect x="108" y="46" width="40" height="8" rx="4" fill="#7a1f45"/>
      <g class="coin-drop"><circle cx="128" cy="30" r="12" fill="url(#goldG)" stroke="#b8860b" stroke-width="2"/><text x="128" y="35" text-anchor="middle" font-size="14" font-weight="900" fill="#8a6100">€</text></g>
    </svg>
    <div class="piggy-amount">${money(total)}</div>
    <div class="muted small">Cobrado <b class="txt-ok">${money(paid)}</b> · Por cobrar <b class="txt-ko">${money(total - paid)}</b></div>
    <div class="goal-bar"><div class="goal-paid" style="width:${lvl(paid) * 100}%"></div><div class="goal-pend" style="width:${(lvl(total) - lvl(paid)) * 100}%"></div></div>
    <div class="small">${total >= goal ? `🎉 ¡Objetivo conseguido! ${money(total)} de ${money(goal)}` : `${pct}% del objetivo · faltan <b>${money(goal - total)}</b> para los ${money(goal)}`}</div>
  </div>`;
}
// parsePrice y money importados desde ./js/utils.js
const finesOf = (pid) => S.fines.filter((f) => f.playerId === pid);
function fineRow(f, showName = true) {
  const d = toDate(f.date);
  return `<div class="fine ${f.paid ? "paid" : ""}">
    <div class="fine-main"><b>${showName ? esc(pname(f.playerId)) + " · " : ""}${esc(f.name)}</b>
      <span class="muted small">${d ? fmtShort(d) : ""}${f.note ? " · " + esc(f.note) : ""}</span></div>
    <div class="fine-side"><span class="fine-price">${money(f.price)}</span><span class="tag ${f.paid ? "ok" : "ko"}">${f.paid ? "Pagada" : "Pendiente"}</span></div>
    ${isAdmin() ? `<div class="fine-acts"><button class="btn sm" data-act="fine-paid" data-id="${f.id}">${f.paid ? "↩︎ Pendiente" : "✓ Pagada"}</button><button class="btn sm" data-act="fine-edit" data-id="${f.id}">Editar</button></div>` : ""}
  </div>`;
}
function finesSummaryHtml(pid) {
  const list = finesOf(pid);
  if (!list.length) return `<p class="muted small">Sin multas. ¡Ejemplar! 😇</p>`;
  const pend = list.filter((f) => !f.paid).reduce((a, f) => a + (+f.price || 0), 0);
  return `<p class="small">Pendiente: <b class="${pend ? "txt-ko" : "txt-ok"}">${money(pend)}</b> · Total: ${money(list.reduce((a, f) => a + (+f.price || 0), 0))}</p>${list.map((f) => fineRow(f, false)).join("")}`;
}
function viewFines() {
  return renderFinesView({ S, backToMore, piggyBank, hasPerm, fineTypes, finesSummaryHtml, fineRow, pname, sortedPlayers });
}
function fineForm(fid) {
  const f = S.fines.find((x) => x.id === fid) || {};
  const types = fineTypes();
  const t0 = types.find((t) => t.id === f.typeId) || types[0] || {};
  openModal(`<form data-form="fine" data-id="${fid || ""}">
    <h3>${fid ? "Editar multa" : "➕ Poner multa"}</h3>
    <label>Jugador</label><select name="playerId" required>${sortedPlayers().map((p) => `<option value="${p.id}" ${f.playerId === p.id ? "selected" : ""}>${esc(p.name)}${isStaff(p) ? "" : " #" + esc(p.number)}</option>`).join("")}</select>
    <label>Motivo</label><select name="typeId" data-fine-type>${types.map((t) => `<option value="${t.id}" data-price="${t.price}" ${(f.typeId || t0.id) === t.id ? "selected" : ""}>${esc(t.name)} (${money(t.price)})</option>`).join("")}<option value="otra" ${f.typeId === "otra" ? "selected" : ""}>Otra…</option></select>
    <label>Descripción (si es “Otra”)</label><input name="custom" value="${f.typeId === "otra" ? esc(f.name) : ""}" placeholder="Ej: no traer la equipación">
    <div class="row2"><div><label>Precio (€)</label><input type="text" inputmode="decimal" name="price" required placeholder="Ej: 0,20" value="${esc(f.price ?? t0.price ?? 0)}"></div>
      <div><label>Fecha</label><input type="date" name="date" required value="${toDateInput(toDate(f.date) || new Date())}"></div></div>
    <label>Nota (opcional)</label><input name="note" maxlength="120" value="${esc(f.note || "")}">
    <label class="check"><input type="checkbox" name="paid" ${f.paid ? "checked" : ""}> Ya está pagada</label>
    <div class="acts">${fid ? `<button type="button" class="btn" data-act="fine-del" data-id="${fid}">🗑️ Quitar</button>` : ""}<button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary" type="submit">Guardar</button></div>
  </form>`);
}
async function saveFine(form) {
  const f = Object.fromEntries(new FormData(form));
  const t = fineTypes().find((x) => x.id === f.typeId);
  const name = f.typeId === "otra" ? (f.custom.trim() || "Otra multa") : t?.name || "Multa";
  const data = { playerId: f.playerId, typeId: f.typeId, name, price: parsePrice(f.price), date: Timestamp.fromDate(new Date(f.date + "T12:00")), note: f.note.trim(), paid: !!f.paid };
  if (form.dataset.id) await updateDoc(doc(db, "fines", form.dataset.id), data);
  else await setDoc(doc(collection(db, "fines")), { ...data, createdAt: serverTimestamp() });
  toast("Multa guardada 💸");
}
function fineTypesForm() {
  const row = (t = {}) => `<div class="ft-row"><input name="tn" placeholder="Motivo" value="${esc(t.name || "")}"><input name="tp" type="text" inputmode="decimal" placeholder="€" value="${esc(t.price ?? "")}"><input type="hidden" name="ti" value="${esc(t.id || "")}"><button type="button" class="btn sm" data-act="ft-del">✕</button></div>`;
  openModal(`<form data-form="finetypes">
    <h3>⚙️ Tipos de multa, precios y hucha</h3>
    <p class="muted small">Cambia el motivo o el precio, quita (✕) o añade tipos nuevos.</p>
    <div id="ftRows">${fineTypes().map(row).join("")}</div>
    <button type="button" class="btn sm" data-act="ft-add">➕ Añadir tipo</button>
    <label class="check"><input type="checkbox" name="applyUnpaid"> Aplicar los precios nuevos también a las multas que aún no se han pagado</label>
    <label>🍽️ Objetivo de la hucha para la cena (€)</label><input type="text" inputmode="decimal" name="goal" value="${dinnerGoal()}">
    <template id="ftTpl">${row()}</template>
    <div class="acts"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary" type="submit">Guardar</button></div>
  </form>`);
}
async function saveFineTypes(form) {
  const fd = new FormData(form);
  const names = fd.getAll("tn"), prices = fd.getAll("tp"), ids = fd.getAll("ti");
  const types = names.map((n, i) => ({ id: ids[i] || slug(n) || "tipo-" + i, name: n.trim(), price: parsePrice(prices[i]) })).filter((t) => t.name);
  await setDoc(doc(db, "config", "fines"), { types, goal: Math.max(1, +fd.get("goal") || 200) });
  if (fd.get("applyUnpaid")) {
    const bt = writeBatch(db); let n = 0;
    for (const f of S.fines) {
      const t = types.find((x) => x.id === f.typeId);
      if (!f.paid && t && (+f.price !== t.price || f.name !== t.name)) { bt.update(doc(db, "fines", f.id), { price: t.price, name: t.name }); n++; }
    }
    if (n) await bt.commit();
    toast(`Precios guardados · ${n} multas sin pagar actualizadas`);
  } else toast("Precios guardados");
}

// ----- perfil de un jugador (cualquiera) -----
function playerGoals(pid) {
  const list = S.matches.filter((m) => m.goals?.[pid] > 0).map((m) => ({ m, n: m.goals[pid] }));
  const base = +S.players.get(pid)?.goalsBase || 0;
  return { list, base, total: base + list.reduce((a, x) => a + x.n, 0) };
}
function goalsListHtml(pid) {
  const g = playerGoals(pid);
  if (!g.total) return `<p class="muted small">Todavía sin goles esta temporada.</p>`;
  return `${g.list.map(({ m, n }) => `<div class="rate-row flat" data-act="match" data-id="${m.id}"><span class="rk">${crestImg(m.crest)}</span>
      <span class="nm">${m.isHome !== false ? "vs" : "@"} ${esc(m.rival)} <span class="muted small">${toDate(m.date) ? fmtShort(toDate(m.date)) : ""}${resultOf(m) ? ` · ${m.golesGO}-${m.golesRival}` : ""}</span></span>
      <span></span><span class="avg hi">${n}</span></div>`).join("")}
    ${g.base ? `<div class="rate-row flat"><span class="rk">⚽</span><span class="nm">Goles anteriores <span class="muted small">(sin partido asignado)</span></span><span></span><span class="avg hi">${g.base}</span></div>` : ""}`;
}
function playerModal(pid, selectedCardId = null) {
  const p = S.players.get(pid); if (!p) return;
  const g = playerGoals(pid);
  const r = seasonRatings()[pid];
  const att = S.matches.filter((m) => toDate(m.pollDeadline) && toDate(m.pollDeadline) < new Date());
  const went = att.filter((m) => m.votes?.[pid] === "si").length;
  const pctx = profileCtx();
  const fifa = (!isStaff(p) || pid === "toni-dt") ? fifaCardHtml(pctx, pid, { selectedCardId }) : "";
  openModal(`<div class="modal-topbar"><button type="button" class="btn sm" data-act="close">‹ Atrás</button><button type="button" class="btn sm ghost" data-act="close" aria-label="Cerrar">✕</button></div>
    <div class="profile">${fifa || jersey(p)}
    <h2 style="margin-top:6px">${esc(p.fullName || p.name)}</h2>
    <div class="muted">${isStaff(p) ? esc(p.position) : "Dorsal " + esc(p.number)} · GAME OVER FC</div>
    ${(() => { const c = cardsTable().find(([x]) => x === pid)?.[1]; return c ? `<div style="margin-top:6px">🟨 ${c.y} · 🟥 ${c.r}</div>` : ""; })()}
    ${!isStaff(p) ? `<div class="stats">
      <div class="stat"><div class="v">⚽ ${g.total}</div><div class="l">Goles</div></div>
      <div class="stat"><div class="v">⭐ ${fmtAvg(r?.avg)}</div><div class="l">Valoración</div></div>
      <div class="stat"><div class="v">${went}/${att.length}</div><div class="l">Partidos</div></div>
    </div>` : ""}</div>
    ${!isStaff(p) ? achievementsCardHtml(pctx, pid) : ""}
    ${!isStaff(p) ? `<h3 style="margin-top:16px">⚽ Goles</h3>${goalsListHtml(pid)}` : ""}
    <h3 style="margin-top:16px">💸 Multas</h3>${finesSummaryHtml(pid)}
    <div class="acts">${isAdmin() ? `<button class="btn" data-act="player-edit" data-id="${pid}">Editar</button>` : ""}<button class="btn primary" data-act="close">Cerrar</button></div>`);
}

// ----- perfil -----
function attendance(list) {
  const closed = list.filter((x) => !x.suspended && toDate(x.pollDeadline) && toDate(x.pollDeadline) < new Date());
  const yes = closed.filter((x) => x.votes?.[S.me] === "si").length;
  return { yes, total: closed.length, pct: closed.length ? Math.round((yes / closed.length) * 100) : 0 };
}
function viewProfile() {
  const p = me();
  const back = backToMore();
  const am = attendance(S.matches), at = attendance(S.trainings);
  const season = seasonRatings();
  const my = season[S.me];
  const ranking = Object.entries(season).filter(([pid]) => S.players.has(pid)).sort((a, b) => b[1].avg - a[1].avg);
  const myComments = S.matches.filter((m) => S.ratings.has(m.id)).reverse().flatMap((m) =>
    (S.ratings.get(m.id) || []).filter((r) => r.comments?.[S.me]).map((r) => ({ m, text: r.comments[S.me], score: r.scores?.[S.me] }))).slice(0, 15);
  const pctx = profileCtx();
  return `${back}${notifBanner()}
    <div class="card profile hero">
      ${(!isStaff(p) || S.me === "toni-dt") ? fifaCardHtml(pctx, S.me, { selectedCardId: S.myCardVer || null }) : jersey(p)}
      <h2 style="margin-top:8px">${esc(p.fullName || p.name)}</h2>
      <div class="muted">${isStaff(p) ? esc(p.position) : "Dorsal " + esc(p.number)} · GAME OVER FC ${isAdmin() ? ` · <span class="tag gold">ADMIN</span>` : ""}</div>
      <div class="stats">
        <div class="stat"><div class="v">${am.yes}/${am.total}</div><div class="l">Partidos</div></div>
        <div class="stat"><div class="v">${at.yes}/${at.total}</div><div class="l">Entrenos</div></div>
        <div class="stat"><div class="v">${Math.round((am.pct + at.pct) / ((am.total ? 1 : 0) + (at.total ? 1 : 0) || 1))}%</div><div class="l">Asistencia</div></div>
      </div>
      ${!isStaff(p) ? (() => { const g = scorersTable().find(([pid]) => pid === S.me); return `<div class="stat" style="margin-top:10px"><div class="v">⚽ ${g ? g[1].goals : 0}</div><div class="l">Goles esta temporada${g ? ` · en ${g[1].matches} ${g[1].matches === 1 ? "partido" : "partidos"}` : ""}</div></div>`; })() : ""}
      ${!isStaff(p) ? `<div class="stat" style="margin-top:10px"><div class="v">⭐ ${fmtAvg(my?.avg)}</div><div class="l">Media de valoraciones${my ? ` · ${my.n} notas en ${my.matches.size} ${my.matches.size === 1 ? "partido" : "partidos"}` : ""}</div></div>` : ""}
    </div>
    ${!isStaff(p) ? playerEvolutionCard(pctx, S.me) : ""}
    ${!isStaff(p) ? achievementsCardHtml(pctx, S.me) : ""}
    ${!isStaff(p) ? `<div class="card"><h3>⚽ Mis goles</h3>${goalsListHtml(S.me)}</div>` : ""}
    <div class="card"><h3>💸 Mis multas</h3>${finesSummaryHtml(S.me)}</div>
    ${myComments.length ? `<div class="card"><h3>💬 Lo que dicen de ti</h3>${myComments.map((c) => `<div class="cmt"><b>🕶️ Anónimo</b>${c.score ? ` <span class="muted">(${c.score})</span>` : ""} · <span class="muted small">${c.m.isHome !== false ? "vs" : "@"} ${esc(c.m.rival)}</span><br>${esc(c.text)}</div>`).join("")}</div>` : ""}
    <div class="card"><h3>🏆 Ranking de valoraciones</h3>
      ${ranking.length ? ranking.map(([pid, v], i) => `<div class="rate-row flat ${pid === S.me ? "meRow" : ""}" data-act="player" data-id="${pid}"><span class="rk">${["🥇", "🥈", "🥉"][i] || i + 1}</span><span class="nm">${esc(pname(pid))}</span><span class="muted small">${v.matches.size} ${v.matches.size === 1 ? "partido" : "partidos"}</span><span class="avg ${v.avg >= 7 ? "hi" : v.avg < 5 ? "lo" : ""}">${fmtAvg(v.avg)}</span></div>`).join("")
        : `<p class="muted small">Aún no hay valoraciones. Después de cada partido, valorad a los compañeros desde el partido.</p>`}
    </div>
    <div class="card">
      <h3>Notificaciones</h3>
      <p class="muted small">Te avisamos cuando se publique la hora del partido y cuando se abra la encuesta del entreno.</p>
      <button class="btn primary block" data-act="notif">🔔 ${("Notification" in window) && Notification.permission === "granted" ? "Volver a registrar este móvil" : "Activar notificaciones"}</button>
    </div>
    <div class="section-title"><h3>Plantilla</h3></div>
    <p class="muted small">Toca una camiseta para ver el perfil del jugador.</p>
    <div class="pick-grid">${sortedPlayers().map((x) => `<div class="pick" data-act="player" data-id="${x.id}">${jersey(x)}<div class="lbl">${esc(x.name)}${playerGoals(x.id).total ? ` · ⚽ ${playerGoals(x.id).total}` : ""}</div></div>`).join("")}</div>`;
}

// ---------- notificaciones push ----------
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = () => window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true;
const platform = () => isIOS() ? "iPhone" : /android/i.test(navigator.userAgent) ? "Android" : "Ordenador";
// on | off | denied | ios-install | unsupported
function notifState() {
  if (!("Notification" in window) || !("serviceWorker" in navigator)) return isIOS() && !isStandalone() ? "ios-install" : "unsupported";
  if (Notification.permission === "granted") return "on";
  if (Notification.permission === "denied") return "denied";
  return "off";
}
async function saveToken(reg) {
  const token = await getToken(getMessaging(fb), { vapidKey: self.VAPID_KEY, serviceWorkerRegistration: reg });
  await setDoc(doc(db, "tokens", S.uid), { token, playerId: S.me, updatedAt: serverTimestamp(), platform: platform(), ua: navigator.userAgent.slice(0, 200) });
}
// Ventana que aparece al abrir la app si no tiene las notificaciones activadas
function notifPrompt(force = false) {
  const st = notifState();
  if (st === "on" || st === "unsupported") return;
  // Sale cada vez que se entra en la app (al abrirla o al volver tras un rato fuera); se puede cerrar
  if (!force && Date.now() - (S.notifAskedAt || 0) < 10 * 60 * 1000) return;
  if ($modal.open) return;
  S.notifAskedAt = Date.now();
  const why = `<p class="muted small">Te avisaremos cuando se publique la <b>hora del partido</b>, se abra la <b>encuesta del entreno</b> o el <b>Fantasy</b>, y cuando haya <b>fotos nuevas</b>.</p>`;
  const body = {
    off: `<h3>🔔 Activa las notificaciones</h3>${why}<p class="small">Pulsa <b>Activar</b> y luego <b>Permitir</b>.</p>
      <div class="acts"><button class="btn" data-act="close">Ahora no</button><button class="btn primary" data-act="notif">🔔 Activar</button></div>`,
    "ios-install": `<h3>🔔 Activa las notificaciones</h3>${why}
      <p class="small">En iPhone primero hay que <b>instalar la app</b>:</p>
      <ol class="small steps"><li>Abre esta página en <b>Safari</b>.</li><li>Pulsa <b>Compartir</b> (el cuadrado con la flecha ⬆️).</li><li>Elige <b>“Añadir a pantalla de inicio”</b> → Añadir.</li><li><b>Abre la app desde el icono</b> del escudo y pulsa <b>Activar</b>.</li></ol>
      <div class="acts"><button class="btn primary" data-act="close">Entendido</button></div>`,
    denied: `<h3>🔕 Tienes las notificaciones bloqueadas</h3>${why}
      <ol class="small steps">${isIOS() ? `<li>Abre <b>Ajustes</b> del iPhone → <b>Notificaciones</b>.</li><li>Busca <b>Game Over FC</b> y activa <b>Permitir notificaciones</b>.</li>`
        : `<li>Mantén pulsado el icono de la app → <b>Información de la aplicación</b> (o en Chrome: el candado 🔒 junto a la dirección).</li><li><b>Notificaciones</b> → <b>Permitir</b>.</li>`}<li>Vuelve a abrir la app.</li></ol>
      <div class="acts"><button class="btn primary" data-act="close">Entendido</button></div>`,
  }[st];
  openModal(`<button class="modal-x" data-act="close" aria-label="Cerrar">✕</button>${body}`);
}
async function enableNotifications() {
  if (!(await isSupported().catch(() => false)) || !("Notification" in window)) {
    return toast(/iphone|ipad/i.test(navigator.userAgent) ? "En iPhone: instala la app en la pantalla de inicio y ábrela desde allí" : "Este navegador no admite notificaciones");
  }
  const perm = await Notification.requestPermission();
  if (perm !== "granted") { if ($modal.open) $modal.close(); toast("No has permitido las notificaciones"); return notifPrompt(true); }
  try {
    if (!S.swReg) S.swReg = await navigator.serviceWorker.register("./sw.js");
    await navigator.serviceWorker.ready;
    await saveToken(S.swReg);
    if ($modal.open) $modal.close();
    toast("🔔 Notificaciones activadas");
    render();
  } catch (e) { toast("Error activando avisos: " + e.message); }
}
async function setupForegroundPush() {
  if (!(await isSupported().catch(() => false))) { deleteDoc(doc(db, "tokens", S.uid)).catch(() => {}); return; }
  onMessage(getMessaging(fb), (payload) => toast(`${payload.notification?.title || ""} — ${payload.notification?.body || ""}`));
  // Refresca el token en silencio si ya hay permiso; si se quitó el permiso, se borra (así el admin ve la lista real)
  if ("Notification" in window && Notification.permission === "granted") {
    try {
      const reg = S.swReg || await navigator.serviceWorker.register("./sw.js");
      await navigator.serviceWorker.ready;
      await saveToken(reg);
    } catch (e) { console.warn(e); }
  } else {
    deleteDoc(doc(db, "tokens", S.uid)).catch(() => {});
  }
}

// =====================================================================
//  PANEL DE ADMINISTRACIÓN (solo role == "admin")
// =====================================================================
function viewAdmin() {
  const sub = [["partidos", "Partidos"], ["carteles", "🎨 Carteles"], ["avisos", "🔔 Avisos"], ["fantasy", "Fantasy"], ["entrenos", "Entrenos"], ["clasif", "Clasificación"], ["jugadores", "Jugadores"], ["permisos", "🔑 Permisos"], ["pruebas", "🧪 Pruebas"], ["ajustes", "Ajustes"]];
  const body = { partidos: adminMatches, carteles: adminPosters, avisos: adminPush, fantasy: adminFantasy, entrenos: adminTrainings, clasif: adminStandings, jugadores: adminPlayers, permisos: adminPermissions, pruebas: adminLab, ajustes: adminSettings }[S.adminTab]();
  return `${backToMore()}<div class="section-title"><h2>Administración</h2></div>
    <div class="subtabs">${sub.map(([k, l]) => `<button class="btn sm ${S.adminTab === k ? "on" : ""}" data-act="atab" data-tab="${k}">${l}</button>`).join("")}</div>
    ${body}`;
}

function adminPosters() {
  return renderPosterAdminView({ S, sortedPlayers, isStaff, pname, matchRatings });
}

function adminLab() {
  const sr = S.syncReq || {};
  const reqAt = toDate(sr.requestedAt);
  const finAt = toDate(sr.finishedAt);
  const lastLiga = toDate(S.clas?.updatedAt);
  const busy = (sr.status === "pending" || sr.status === "running") && reqAt && (Date.now() - reqAt.getTime() < 120_000);
  const stBadge = sr.status === "running" ? `<span class="tag gold">⚡ Sincronizando…</span>`
    : sr.status === "pending" ? `<span class="tag gold">⏳ En cola (< 1 min)…</span>`
    : sr.status === "error" ? `<span class="tag wine">⚠️ Error</span>`
    : `<span class="tag ok">✅ Listo</span>`;
  const hold = !!S.cfg.holdUpdates;
  const pubV = S.cfg.publishedVersion || APP_VERSION;
  const rejected = S.cfg.rejectedVersion && String(S.cfg.rejectedVersion) === APP_VERSION;

  return `
    <div class="card hero">
      <div class="row-between"><h3>🔄 Sincronización con la Federación</h3>${stBadge}</div>
      <p class="muted small" style="margin:6px 0 10px">
        Fuerza una lectura inmediata de <b>ligacomarcal.com</b> (clasificación, horarios, actas, goleadores y sanciones) sin esperar a los 30 minutos automáticos.
      </p>
      <div class="lab-meta">
        <div>📡 <b>Última sync liga:</b> ${lastLiga ? timeAgo(lastLiga) : "Sin datos"}</div>
        ${sr.summary ? `<div>📋 <b>Último resultado:</b> ${esc(sr.summary)}${finAt ? ` (${timeAgo(finAt)})` : ""}</div>` : ""}
        ${sr.requestedBy && reqAt ? `<div>👤 <b>Última solicitud:</b> ${esc(sr.requestedBy)} (${timeAgo(reqAt)})</div>` : ""}
        ${sr.status === "error" && sr.error ? `<div style="color:#ff8ea8">⚠️ ${esc(sr.error)}</div>` : ""}
      </div>
      <button type="button" class="btn primary block" style="margin-top:12px" data-act="force-sync" ${busy ? "disabled" : ""}>
        ${busy ? "⏳ Sincronizando con ligacomarcal.com…" : "🔄 Forzar sincronización ahora"}
      </button>
      <p class="muted small" style="margin:8px 0 0">Si tu PC con el sincronizador está encendido, se ejecutará en menos de 1 minuto y verás el resultado aquí en tiempo real.</p>
    </div>

    <div class="card">
      <div class="row-between"><h3>🛡️ Control de publicación</h3><span class="tag ${rejected ? "wine" : hold ? "gold" : "ok"}">${rejected ? "🚫 No publicada" : hold ? "🧪 Modo borrador" : "🚀 Publicado"}</span></div>
      <p class="muted small" style="margin:6px 0 10px">
        Activa el <b>Modo borrador</b> antes de subir cambios nuevos a GitHub: solo los <b>administradores</b> recibirán la actualización para probarla. Si no os convence, pulsa <b>No publicar</b> y los usuarios seguirán intactos en la versión anterior.
      </p>
      <div class="lab-meta">
        <div>📱 <b>Tu versión actual:</b> v${APP_VERSION}${rejected ? ` <span style="color:#ff8ea8">(descartada)</span>` : ""}</div>
        <div>👥 <b>Versión publicada para usuarios:</b> v${esc(pubV)}</div>
      </div>
      <div class="row2" style="margin-top:12px">
        <button type="button" class="btn ${hold ? "gold" : ""}" data-act="toggle-hold-updates">${hold ? "🔓 Desactivar borrador" : "🛡️ Activar modo borrador"}</button>
        <button type="button" class="btn primary" data-act="publish-version">🚀 Publicar v${APP_VERSION} a todos</button>
      </div>
      <button type="button" class="btn block" style="margin-top:8px;border-color:rgba(255,77,109,.45);color:#ff8ea8" data-act="discard-version">❌ No publicar v${APP_VERSION} (descartar para usuarios)</button>
    </div>

    <div class="card">
      <div class="row-between"><h3>🧪 Entorno de pruebas (Beta)</h3><span class="tag gold">${IS_BETA ? "Estás en BETA" : "Producción"}</span></div>
      <p class="muted small" style="margin:6px 0 10px">
        Zona aislada en <code>/beta/</code> visible <b>solo para administradores</b>. Permite probar cambios grandes de diseño o funciones nuevas sin tocar la app que usan los jugadores.
      </p>
      <div class="acts" style="margin-top:10px">
        ${IS_BETA
          ? `<a class="btn primary block" href="../">⬅️ Volver a la app oficial</a>`
          : `<a class="btn gold block" href="./beta/" target="_blank" rel="noopener">🧪 Abrir entorno Beta (/beta/)</a>`}
      </div>
      <p class="muted small" style="margin:8px 0 0">En tu PC puedes usar <code>scripts/sincronizar_a_beta.bat</code> para preparar pruebas y <code>scripts/publicar_beta_a_produccion.bat</code> cuando quieras publicarlas.</p>
    </div>`;
}

function adminPermissions() {
  const shortPerms = [
    ["canVote", "✋ Votar", true],
    ["canRate", "⭐ Valorar", true],
    ["canPlayFantasy", "🎯 Fantasy/Over365", true],
    ["canUploadPhotos", "📷 Subir fotos", false],
    ["canEditMatches", "📅 Editar partidos", false],
    ["canManageFines", "💸 Multas", false],
    ["canManageBet", "🎰 Cuotas Over365", false],
    ["canManageTactics", "📋 Tácticas", false],
    ["canReadCoachBook", "📓 Cuaderno Míster", false],
    ["canSendPush", "🔔 Avisos", false],
  ];
  const roles = getAllRoles();
  const mode = S.permSub || "groups";
  const allP = sortedPlayers();

  const toggleBar = `<div class="subtabs" style="margin-bottom:10px">
    <button class="btn sm ${mode === "groups" ? "on" : ""}" data-act="perm-sub" data-k="groups">👥 Grupos y Roles (${Object.keys(roles).length})</button>
    <button class="btn sm ${mode === "players" ? "on" : ""}" data-act="perm-sub" data-k="players">👤 Por jugador (${allP.length})</button>
  </div>`;

  if (mode === "groups") {
    return `${toggleBar}
      <button type="button" class="btn primary block" style="margin-bottom:10px" data-act="role-new">➕ Crear nuevo grupo / rol</button>
      <p class="muted small">Una persona puede estar en <b>varios grupos a la vez</b> (ej: Portero + Administrador). Sus permisos y pestañas se suman automáticamente.</p>
      ${Object.values(roles).map((r) => {
        const isAdm = r.key === "admin";
        const members = allP.filter((p) => hasRole(p, r.key));
        return `<details class="card perm-card" ${S.roleOpen === r.key ? "open" : ""}>
          <summary class="perm-head" data-role-sum="${esc(r.key)}">
            <div>
              <b>${esc(r.label)}</b>
              <span class="muted small" style="display:block">${members.length ? members.map((m) => esc(m.name)).slice(0, 5).join(", ") + (members.length > 5 ? ` +${members.length - 5}` : "") : "Sin miembros todavía"}</span>
            </div>
            <span class="tag ${isAdm ? "wine" : "gold"}">${members.length} ${members.length === 1 ? "miembro" : "miembros"}</span>
          </summary>
          <div class="perm-body">
            ${isAdm ? `<p class="muted small" style="margin:4px 0 10px">👑 Los administradores siempre tienen acceso total a toda la app (y pueden pertenecer además a Portero, Jugador, Fotógrafo, etc.).</p>` : `
              <label style="margin-top:4px">📱 Pestañas que ve este grupo</label>
              <div class="perm-chips">
                ${ALL_TABS.map(([k, l]) => `<button type="button" class="perm-chip ${r.tabs.includes(k) ? "on" : ""}" data-act="role-tab" data-id="${esc(r.key)}" data-k="${k}">${r.tabs.includes(k) ? "✓ " : ""}${l}</button>`).join("")}
              </div>
              <label style="margin-top:12px">🔑 Permisos de este grupo</label>
              <div class="perm-chips">
                ${shortPerms.map(([k, l, def]) => {
                  const on = r.perms?.[k] !== undefined ? !!r.perms[k] : def;
                  return `<button type="button" class="perm-chip ${on ? "on" : ""}" data-act="role-perm" data-id="${esc(r.key)}" data-k="${k}">${on ? "✓ " : ""}${l}</button>`;
                }).join("")}
              </div>`}
            <label style="margin-top:12px">👥 Miembros en ${esc(r.label)} (toca para añadir/quitar sin borrar sus otros grupos)</label>
            <div class="perm-chips">
              ${allP.map((p) => {
                const inG = hasRole(p, r.key);
                return `<button type="button" class="perm-chip ${inG ? "on" : ""}" data-act="role-member" data-id="${esc(r.key)}" data-pid="${esc(p.id)}">${inG ? "✓ " : ""}#${esc(p.number)} ${esc(p.name)}</button>`;
              }).join("")}
            </div>
            ${!r.builtin ? `<div class="acts" style="margin-top:12px"><button type="button" class="btn sm" data-act="role-del" data-id="${esc(r.key)}">🗑️ Eliminar grupo</button></div>` : ""}
          </div>
        </details>`;
      }).join("")}`;
  }

  return `${toggleBar}<p class="muted small">Ajuste fino individual: puedes activar <b>varios grupos a la vez</b> (ej: Portero + Admin) o ajustar pestañas y permisos sueltos.</p>
    ${allP.map((p) => {
      const pRoles = playerRoles(p);
      const isAdm = pRoles.includes("admin");
      const tabs = Array.isArray(p.allowedTabs) && p.allowedTabs.length ? p.allowedTabs : ALL_TABS.map(([k]) => k);
      const pm = p.perms || {};
      const rolesText = pRoles.map((rk) => roleLabel(rk)).join(" · ");
      return `<details class="card perm-card" ${S.permOpen === p.id ? "open" : ""}>
        <summary class="perm-head" data-perm-sum="${p.id}">
          <div>
            <b>#${esc(p.number)} ${esc(p.name)}</b>
            <span class="muted small" style="display:block">${esc(rolesText)}${p.email ? " · " + esc(p.email) : ""}</span>
          </div>
          <span class="tag ${isAdm ? "wine" : "gold"}">${isAdm ? "Acceso total" : `${tabs.length}/${ALL_TABS.length} pestañas`}</span>
        </summary>
        <div class="perm-body">
          <label>👥 Grupos / Roles (puedes marcar varios)</label>
          <div class="perm-chips">
            ${Object.values(roles).map((r) => {
              const on = pRoles.includes(r.key);
              return `<button type="button" class="perm-chip ${on ? "on" : ""}" data-act="perm-role-toggle" data-id="${esc(p.id)}" data-k="${esc(r.key)}">${on ? "✓ " : ""}${esc(r.label)}</button>`;
            }).join("")}
          </div>
          ${isAdm ? `<p class="muted small" style="margin:10px 0 0">👑 Como pertenece a Administrador tiene acceso completo a toda la app.</p>` : `
            <label style="margin-top:12px">📱 Pestañas a las que puede entrar</label>
            <div class="perm-chips">
              ${ALL_TABS.map(([k, l]) => `<button type="button" class="perm-chip ${tabs.includes(k) ? "on" : ""}" data-act="perm-tab" data-id="${p.id}" data-k="${k}">${tabs.includes(k) ? "✓ " : ""}${l}</button>`).join("")}
            </div>
            <label style="margin-top:12px">🔑 Qué puede hacer</label>
            <div class="perm-chips">
              ${shortPerms.map(([k, l, def]) => {
                const on = pm[k] !== undefined ? !!pm[k] : def;
                return `<button type="button" class="perm-chip ${on ? "on" : ""}" data-act="perm-act" data-id="${p.id}" data-k="${k}">${on ? "✓ " : ""}${l}</button>`;
              }).join("")}
            </div>`}
        </div>
      </details>`;
    }).join("")}`;
}

async function saveRoleAndSyncMembers(roleKey, roleDef) {
  const saved = { ...(S.rolesDoc?.roles || {}) };
  saved[roleKey] = { label: roleDef.label, perms: roleDef.perms, tabs: roleDef.tabs };
  await setDoc(doc(db, "config", "roles"), { roles: saved, updatedAt: serverTimestamp() }, { merge: true });
  const rolesMap = { ...getAllRoles(), [roleKey]: roleDef };
  const members = [...S.players.values()].filter((p) => hasRole(p, roleKey));
  if (members.length && roleKey !== "admin") {
    const batch = writeBatch(db);
    for (const m of members) {
      const comb = combineRolesPerms(playerRoles(m), rolesMap);
      batch.update(doc(db, "players", m.id), { perms: comb.perms, allowedTabs: comb.tabs });
    }
    await batch.commit();
  }
}

async function togglePlayerRole(pid, roleKey) {
  const p = S.players.get(pid);
  const rolesMap = getAllRoles();
  const r = rolesMap[roleKey];
  if (!p || !r) return;
  const cur = playerRoles(p);
  const alreadyIn = cur.includes(roleKey);
  if (alreadyIn && roleKey === "admin" && [...S.players.values()].filter((x) => hasRole(x, "admin")).length <= 1) {
    return toast("Debe quedar al menos un administrador");
  }
  let next = alreadyIn ? cur.filter((x) => x !== roleKey) : [...cur, roleKey];
  if (!next.length) next = ["player"];
  const primary = primaryRoleFrom(next);
  const comb = combineRolesPerms(next, rolesMap);
  const upd = { role: primary, roles: next, perms: comb.perms, allowedTabs: comb.tabs };
  if (next.includes("goalkeeper")) upd.position = "Portero";
  else if (alreadyIn && roleKey === "goalkeeper" && p.position === "Portero") upd.position = "Jugador";
  else if (!next.includes("player") && !next.includes("goalkeeper")) {
    if (next.includes("coach")) upd.position = "Entrenador";
    else if (next.includes("goalkeeper_coach")) upd.position = "Entrenador de porteros";
    else if (next.includes("photographer")) upd.position = "Fotógrafo";
  }
  await updateDoc(doc(db, "players", pid), upd);
  return toast(alreadyIn ? `${p.name} quitado de ${r.label}` : `${p.name} añadido a ${r.label}`);
}

function adminMatches() {
  return `<button class="btn primary block" data-act="match-edit">➕ Añadir partido</button>
    <p class="muted small">Los partidos se sincronizan solos con la web de la liga. Si editas uno a mano, marca “No sobrescribir con la web” para que la sincronización no lo cambie. Al poner la hora se abre la votación y se envía la notificación a todos (en unos minutos).</p>
    <div class="card" style="padding:4px 12px">${S.matches.map((m) => {
      const d = toDate(m.date);
      return `<div class="admin-item"><div><b>${m.jornada ? "J" + m.jornada + " · " : ""}${m.isHome !== false ? "vs" : "@"} ${esc(m.rival)}</b><br>
        <span class="muted small">${d ? fmtShort(d) + (m.timeKnown ? " " + fmtTime(d) : " (sin hora)") : "sin fecha"} ${resultOf(m) ? "· " + m.golesGO + "-" + m.golesRival : ""} ${m.manual ? "· ✋ manual" : ""}</span></div>
        <div class="acts"><button class="btn sm" data-act="date-edit" data-id="${m.id}">📅</button><button class="btn sm" data-act="match-edit" data-id="${m.id}">Editar</button></div></div>`;
    }).join("") || `<div class="empty">Sin partidos</div>`}</div>`;
}

function adminTrainings() {
  return `<button class="btn primary block" data-act="train-edit">➕ Crear encuesta de entreno</button>
    <p class="muted small">Cada lunes a las 21:00 se abre automáticamente la encuesta del entreno del miércoles, que cierra el miércoles a las ${S.cfg.trainingDeadlineHour ?? 14}:00 (puedes desactivarlo en Ajustes). Si suspendes un entreno, no cuenta para estadísticas.</p>
    <div class="card" style="padding:4px 12px">${S.trainings.map((t) => `<div class="admin-item"><div><b>${cap(fmtDay(toDate(t.date)))}</b>${t.suspended ? ` <span class="tag ko">SUSPENDIDO</span>` : ""}<br>
      <span class="muted small">${esc(t.time || "")} ${t.place ? "· " + esc(t.place) : ""} · ${t.suspended ? "No cuenta en estadísticas" : `${Object.values(t.votes || {}).filter((v) => v === "si").length} van`}</span></div>
      <div class="acts"><button class="btn sm ${t.suspended ? "primary" : ""}" data-act="train-suspend" data-id="${t.id}">${t.suspended ? "✅ Reactivar" : "🚫 Suspender"}</button><button class="btn sm" data-act="train-edit" data-id="${t.id}">Editar</button></div></div>`).join("") || `<div class="empty">Sin entrenos</div>`}</div>`;
}

function adminPush() {
  const tk = S.tokens || {};
  const list = sortedPlayers().filter((p) => p.uid);
  const on = list.filter((p) => tk[p.id]);
  const last = (S.pushReqs || [])[0];
  const res = (pid) => {
    if (!last) return "";
    if (last.acks?.[pid]) return `<span class="tag ok">👀 Abierta</span>`;
    if (last.status !== "sent") return `<span class="tag">⏳</span>`;
    const r = last.results?.[pid];
    return r === "ok" ? `<span class="tag ok">✅ Le llegó</span>` : r ? `<span class="tag ko">⚠️ Falló</span>` : `<span class="tag">—</span>`;
  };
  return `<div class="stats" style="margin-top:0">
      <div class="stat"><div class="v">${on.length}/${list.length}</div><div class="l">Con avisos</div></div>
      <div class="stat"><div class="v">${list.length - on.length}</div><div class="l">Sin avisos</div></div>
      <div class="stat"><div class="v">${sortedPlayers().length - list.length}</div><div class="l">Sin entrar</div></div>
    </div>
    <form class="card" data-form="push" style="margin-top:12px">
      <h3>📣 Enviar notificación</h3>
      <label>Título</label><input name="title" maxlength="60" required value="🔔 Prueba de notificaciones">
      <label>Mensaje</label><input name="body" maxlength="160" required value="Si te llega este aviso, ¡las notificaciones funcionan! Tócalo para confirmarlo.">
      <p class="muted small">Se envía a todos los que tienen los avisos activados. Llega en unos minutos (lo manda la tarea automática). Después verás aquí a quién le llegó y quién la abrió.</p>
      <div class="acts"><button class="btn primary" type="submit">📣 Enviar</button></div>
    </form>
    <div class="card" style="padding:4px 12px"><h3 style="margin-top:10px">👥 Jugadores</h3>
      ${list.map((p) => { const t = tk[p.id]; return `<div class="admin-item"><div><b>${t ? "✅" : "❌"} ${esc(p.name)}</b><br><span class="muted small">${t ? `${esc(t.platform || "Móvil")} · actualizado ${toDate(t.updatedAt) ? fmtShort(toDate(t.updatedAt)) : "—"}` : "Sin notificaciones activadas"}</span></div><div class="acts">${res(p.id)}</div></div>`; }).join("")}
      ${sortedPlayers().filter((p) => !p.uid).length ? `<p class="muted small">Aún no han entrado en la app: ${sortedPlayers().filter((p) => !p.uid).map((p) => esc(p.name)).join(", ")}</p>` : ""}
    </div>
    ${(S.pushReqs || []).length ? `<div class="card" style="padding:4px 12px"><h3 style="margin-top:10px">🕑 Últimos envíos</h3>${S.pushReqs.slice(0, 8).map((r) => `<div class="admin-item"><div><b>${esc(r.title)}</b><br><span class="muted small">${toDate(r.createdAt) ? fmt(toDate(r.createdAt), { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "ahora"} · ${r.status === "sent" ? `llegó a ${r.okCount ?? 0} de ${r.total ?? 0}` : "⏳ en cola"} · 👀 ${Object.keys(r.acks || {}).length} abiertas</span></div></div>`).join("")}</div>` : ""}`;
}

function adminFantasy() {
  const p = { ...PTS_DEF, ...(S.cfg.fantasyPts || {}) };
  return `<div class="card">
    <h3>🎯 Cómo funciona</h3>
    <p class="small muted">Cada partido tiene su Fantasy. En <b>Automático</b> se abre solo y se cierra al empezar el partido. Puedes <b>abrirlo a mano</b> cuando quieras (con o sin hora de cierre), <b>cerrarlo</b>, o <b>desactivarlo</b> para que no cuente. Al acabar, pon el resultado, quién fue, el quinteto inicial y los goleadores en <b>📝 Resultado</b> y los puntos se calculan solos.</p>
  </div>
  <div class="card" style="padding:4px 12px">${S.matches.map((m) => {
    const [cls, label] = fxState(m); const n = S.preds.get(m.id)?.size || 0; const d = toDate(m.date);
    return `<div class="admin-item"><div style="display:flex;gap:8px;align-items:center">${crestImg(m.crest)}<div><b>${m.isHome !== false ? "vs" : "@"} ${esc(m.rival)}</b><br>
      <span class="muted small">${d ? fmtShort(d) : "sin fecha"} · ${n} ${n === 1 ? "predicción" : "predicciones"} · ${FX_LABEL[fxStatus(m)]}</span></div></div>
      <div class="acts"><span class="fxb ${cls}">${label}</span><button class="btn sm" data-act="fxadmin" data-id="${m.id}">⚙️</button></div></div>`;
  }).join("") || `<div class="empty">No hay partidos. Créalos en Admin → Partidos.</div>`}</div>
  <form class="card" data-form="fxpts">
    <h3>🏅 Puntos</h3>
    <div class="row2"><div><label>⚽ Por goleador acertado</label><input type="number" min="0" max="20" name="scorer" value="${p.scorer}"></div>
      <div><label>👟 Por titular acertado</label><input type="number" min="0" max="20" name="starter" value="${p.starter}"></div></div>
    <div class="row2"><div><label>🧤 Por acertar el portero</label><input type="number" min="0" max="20" name="gk" value="${p.gk}"></div>
      <div><label>Máx. goleadores a elegir</label><input type="number" min="1" max="12" name="maxScorers" value="${p.maxScorers}"></div></div>
    <p class="muted small">Si cambias los puntos, la clasificación se recalcula entera con los nuevos valores.</p>
    <div class="acts"><button class="btn primary" type="submit">Guardar puntos</button></div>
  </form>`;
}
function fxAdminForm(mid) {
  const m = S.matches.find((x) => x.id === mid);
  const st = fxStatus(m); const n = S.preds.get(mid)?.size || 0;
  openModal(`<form data-form="fxadmin" data-id="${mid}">
    <h3>⚙️ Fantasy · ${m.isHome !== false ? "vs" : "@"} ${esc(m.rival)}</h3>
    <p class="muted small">Estado actual: <b>${fxState(m)[1]}</b> · ${n} ${n === 1 ? "predicción" : "predicciones"}</p>
    <label>Modo</label>
    <select name="status">
      <option value="auto" ${st === "auto" ? "selected" : ""}>🤖 Automático (abierto hasta que empiece el partido)</option>
      <option value="open" ${st === "open" ? "selected" : ""}>🟢 Abierto ahora (lo abro yo)</option>
      <option value="closed" ${st === "closed" ? "selected" : ""}>🔒 Cerrado (no se puede predecir)</option>
      <option value="off" ${st === "off" ? "selected" : ""}>⛔ Desactivado (no cuenta para la clasificación)</option>
    </select>
    <label>Cierre (solo para “Abierto ahora”; vacío = hasta que lo cierre yo)</label>
    <input type="datetime-local" name="closesAt" value="${toLocalInput(toDate(m.fantasy?.closesAt)) || (m.timeKnown ? toLocalInput(toDate(m.date)) : "")}">
    <p class="muted small">Al abrirlo a mano se avisa a todos con una notificación (en menos de 1 hora).</p>
    <div class="acts"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary" type="submit">Guardar</button></div>
    <div class="acts">
      <button type="button" class="btn sm" data-act="fx" data-id="${mid}">👀 Ver predicciones</button>
      <button type="button" class="btn sm wine" data-act="goals" data-id="${mid}">📝 Resultado</button>
      ${n ? `<button type="button" class="btn sm" data-act="fxreset" data-id="${mid}">🗑️ Borrar todas</button>` : ""}
    </div>
  </form>`);
}
async function saveFxAdmin(form) {
  const f = Object.fromEntries(new FormData(form));
  const m = S.matches.find((x) => x.id === form.dataset.id);
  const fantasy = { status: f.status, closesAt: f.status === "open" && f.closesAt ? Timestamp.fromDate(new Date(f.closesAt)) : null };
  // avisar de nuevo solo si se pasa a "abierto" desde otro estado
  fantasy.notified = f.status === "open" ? (fxStatus(m) === "open" ? !!m.fantasy?.notified : false) : !!m.fantasy?.notified;
  await updateDoc(doc(db, "matches", m.id), { fantasy });
  toast(`Fantasy: ${FX_LABEL[f.status]}`);
}

function adminStandings() {
  return `<form class="card" data-form="standings">
    <h3>Actualizar clasificación</h3>
    <ol class="small muted" style="padding-left:18px;line-height:1.6">
      <li>Abre la clasificación en la web: <a href="${esc(leagueUrl())}" target="_blank" rel="noopener">ligacomarcal.com</a></li>
      <li>Mantén pulsado sobre la página → <b>Seleccionar todo</b> → <b>Copiar</b>.</li>
      <li>Vuelve aquí, pégalo abajo y pulsa <b>Actualizar</b>.</li>
    </ol>
    <textarea name="text" rows="7" placeholder="Pega aquí el texto de la clasificación…" required></textarea>
    <div class="acts"><button class="btn primary" type="submit">Actualizar</button></div>
  </form>`;
}

function adminPlayers() {
  return `<button class="btn primary block" data-act="player-edit">➕ Añadir jugador</button>
    <p class="muted small">“Liberar” desvincula el móvil de ese jugador (por si cambia de teléfono o alguien eligió mal). Puedes nombrar a otros administradores o quitar permisos; siempre debe quedar al menos uno.</p>
    <div class="card" style="padding:4px 12px">${sortedPlayers().map((p) => `<div class="admin-item">
      <div><b>#${esc(p.number)} ${esc(p.name)}</b> ${p.role === "admin" ? `<span class="tag gold">ADMIN</span>` : ""}<br>
        <span class="muted small">${esc(p.fullName || "")} ${p.uid ? "· 📱 vinculado" : "· libre"}</span></div>
      <div class="acts">
        <button class="btn sm" data-act="player-edit" data-id="${p.id}">Editar</button>
        <button class="btn sm ${p.role === "admin" ? "" : "wine"}" data-act="toggle-admin" data-id="${p.id}">${p.role === "admin" ? "Quitar admin" : "Hacer admin"}</button>
        ${p.uid ? `<button class="btn sm" data-act="release" data-id="${p.id}">Liberar</button>` : ""}
      </div></div>`).join("")}</div>`;
}

const DAYS = ["", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const HOURS_OPTS = (sel) => Array.from({ length: 24 }, (_, h) =>
  `<option value="${h}" ${Number(sel) === h ? "selected" : ""}>${String(h).padStart(2, "0")}:00</option>`).join("");

function adminSettings() {
  const c = S.cfg;
  const nextM = S.matches.find((m) => !resultOf(m) && m.timeKnown && toDate(m.date) && toDate(m.date) > new Date());
  const nextMDl = nextM ? toDate(nextM.pollDeadline) : null;
  const nextT = [...S.trainings].reverse().find((t) => toDate(t.date) && toDate(t.date) > new Date());
  const nextTDl = nextT ? toDate(nextT.pollDeadline) : null;
  return `<form data-form="settings" class="settings-form">
    <div class="card">
      <h3>⚽ Votación de partidos</h3>
      <p class="muted small" style="margin:4px 0 10px">Al guardar, se actualizará automáticamente el cierre de todos los <b>próximos partidos</b> ya publicados.</p>
      <div class="row2">
        <div><label>Día de cierre</label><select name="pollWeekday">${DAYS.slice(1).map((d, i) => `<option value="${i + 1}" ${+c.pollWeekday === i + 1 ? "selected" : ""}>${d}</option>`).join("")}</select></div>
        <div><label>Hora de cierre</label><select name="pollHour">${HOURS_OPTS(c.pollHour ?? 20)}</select></div>
      </div>
      ${nextM ? `<div class="lab-meta" style="margin-top:10px"><div>📅 <b>Próximo partido:</b> ${esc(nextM.rival)} (${fmtShort(toDate(nextM.date))} ${fmtTime(toDate(nextM.date))})</div><div>⏳ <b>Cierre actual:</b> ${nextMDl ? `${cap(fmtDay(nextMDl))} a las ${fmtTime(nextMDl)}` : "Sin cierre"}</div></div>` : ""}
    </div>

    <div class="card">
      <h3>🏃 Encuesta de entrenos</h3>
      <p class="muted small" style="margin:4px 0 10px">Al guardar, se actualizará también la hora y el cierre de los <b>próximos entrenos</b> creados.</p>
      <label class="check" style="margin-bottom:10px"><input type="checkbox" name="trainingAuto" ${c.trainingAuto !== false ? "checked" : ""}> Abrir encuesta automática cada lunes</label>
      <div class="row2">
        <div><label>Abre el lunes a las</label><select name="trainingOpenHour">${HOURS_OPTS(c.trainingOpenHour ?? 21)}</select></div>
        <div><label>Cierra el miércoles a las</label><select name="trainingDeadlineHour">${HOURS_OPTS(c.trainingDeadlineHour ?? 14)}</select></div>
      </div>
      <div class="row2" style="margin-top:8px">
        <div><label>Hora del entreno</label><input type="time" name="trainingTime" value="${esc(c.trainingTime || "20:00")}"></div>
        <div><label>Lugar del entreno</label><input name="trainingPlace" value="${esc(c.trainingPlace || "")}" placeholder="Pabellón…"></div>
      </div>
      ${nextT ? `<div class="lab-meta" style="margin-top:10px"><div>🏃 <b>Próximo entreno:</b> ${cap(fmtDay(toDate(nextT.date)))} a las ${esc(nextT.time || "20:00")}</div><div>⏳ <b>Cierre actual:</b> ${nextTDl ? `${cap(fmtDay(nextTDl))} a las ${fmtTime(nextTDl)}` : "Sin cierre"}</div></div>` : ""}
    </div>

    <div class="card">
      <h3>🌐 Sincronización Liga</h3>
      <label class="check"><input type="checkbox" name="leagueSync" ${c.leagueSync !== false ? "checked" : ""}> Sincronizar automáticamente desde ligacomarcal.com</label>
      <label style="margin-top:8px">URL de la clasificación en ligacomarcal.com</label>
      <input name="leagueUrl" value="${esc(c.leagueUrl || "")}">
    </div>

    <button class="btn primary block" type="submit" style="margin-top:4px">💾 Guardar y actualizar votaciones</button>
  </form>`;
}

// ----- formularios del admin (modal) -----
function openModal(html) {
  if ($modal.open) $modal.scrollTop = 0;
  $modal.innerHTML = html;
  if (!$modal.open) $modal.showModal();
}
function updateModal(html) { if ($modal.open) morph($modal, html); }
function confirmBox(title, text) {
  return new Promise((res) => {
    openModal(`<h3>${title}</h3><p class="muted">${text}</p><div class="acts"><button class="btn" data-r="0">Cancelar</button><button class="btn primary" data-r="1">Confirmar</button></div>`);
    $modal.onclick = (e) => { const b = e.target.closest("[data-r]"); if (b) { $modal.onclick = null; $modal.close(); res(b.dataset.r === "1"); } };
  });
}

function matchForm(m = {}) {
  const d = toDate(m.date);
  openModal(`<form data-form="match" data-id="${m.id || ""}">
    <h3>${m.id ? "Editar partido" : "Nuevo partido"}</h3>
    <div class="row2"><div><label>Jornada</label><input type="number" name="jornada" value="${esc(m.jornada ?? "")}"></div>
      <div><label>Condición</label><select name="isHome"><option value="1" ${m.isHome !== false ? "selected" : ""}>Local</option><option value="0" ${m.isHome === false ? "selected" : ""}>Visitante</option></select></div></div>
    <label>Rival</label><input name="rival" required value="${esc(m.rival || "")}">
    <label>Escudo del rival</label><select name="crest"><option value="">(sin escudo)</option>${Object.entries(CRESTS).map(([k, n]) =>
      `<option value="crests/${k}.png" ${m.crest === `crests/${k}.png` ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>
    <label>…o enlace a la imagen del escudo (para equipos nuevos)</label><input name="crestUrl" type="url" placeholder="https://…" value="${m.crest && /^https?:/.test(m.crest) ? esc(m.crest) : ""}">
    <div class="row2"><div><label>Fecha</label><input type="date" name="date" value="${toDateInput(d)}"></div>
      <div><label>Hora (vacío = sin publicar)</label><input type="time" name="time" value="${m.timeKnown ? toTimeInput(d) : ""}"></div></div>
    <label>Pabellón</label><input name="venue" value="${esc(m.venue || "")}">
    <div class="row2"><div><label>Goles Game Over</label><input type="number" min="0" name="golesGO" value="${esc(m.golesGO ?? "")}"></div>
      <div><label>Goles rival</label><input type="number" min="0" name="golesRival" value="${esc(m.golesRival ?? "")}"></div></div>
    ${m.id ? scorersInputs(m) : ""}
    <label>Cierre de la votación (vacío = automático: ${DAYS[S.cfg.pollWeekday]} ${S.cfg.pollHour}:00)</label>
    <input type="datetime-local" name="pollDeadline" value="${toLocalInput(toDate(m.pollDeadline))}">
    <label class="check"><input type="checkbox" name="manual" ${m.manual || !m.id ? "checked" : ""}> No sobrescribir con la web de la liga</label>
    <div class="acts">${m.id ? `<button type="button" class="btn" data-act="match-del" data-id="${m.id}">🗑️ Borrar</button>` : ""}
      <button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary" type="submit">Guardar</button></div>
  </form>`);
}

function dateForm(m) {
  const d = toDate(m.date);
  openModal(`<form data-form="date" data-id="${m.id}">
    <h3>📅 Fecha y hora</h3>
    <p class="muted small">${m.isHome !== false ? "GAME OVER FC vs " : ""}${esc(m.rival)}${m.isHome === false ? " vs GAME OVER FC" : ""}</p>
    <div class="row2"><div><label>Día</label><input type="date" name="date" required value="${toDateInput(d)}"></div>
      <div><label>Hora</label><input type="time" name="time" value="${m.timeKnown ? toTimeInput(d) : ""}"></div></div>
    <label>Pabellón</label><input name="venue" value="${esc(m.venue || "")}">
    <p class="muted small">Al guardar la hora se abre la votación (cierra el ${DAYS[S.cfg.pollWeekday].toLowerCase()} a las ${S.cfg.pollHour}:00 de esa semana) y se avisa a todos con una notificación.</p>
    <div class="acts"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary" type="submit">Guardar</button></div>
  </form>`);
}

async function saveDate(form) {
  const f = Object.fromEntries(new FormData(form));
  const m = S.matches.find((x) => x.id === form.dataset.id);
  const date = new Date(`${f.date}T${f.time || "00:00"}`);
  const timeKnown = !!f.time;
  const dl = timeKnown ? computeDeadline(date) : null;
  await updateDoc(doc(db, "matches", m.id), {
    date: Timestamp.fromDate(date), timeKnown, venue: f.venue.trim(),
    pollDeadline: dl ? Timestamp.fromDate(dl) : null, manual: true, updatedAt: serverTimestamp(),
  });
  toast(timeKnown ? "Hora guardada · se avisará a todos 🔔" : "Fecha guardada");
}

function trainingForm(t = {}) {
  const d = toDate(t.date);
  openModal(`<form data-form="training" data-id="${t.id || ""}">
    <h3>${t.id ? "Editar entreno" : "Nuevo entreno"}</h3>
    <div class="row2"><div><label>Fecha</label><input type="date" name="date" required value="${toDateInput(d)}"></div>
      <div><label>Hora</label><input type="time" name="time" value="${esc(t.time ?? S.cfg.trainingTime ?? "")}"></div></div>
    <label>Lugar</label><input name="place" value="${esc(t.place ?? S.cfg.trainingPlace ?? "")}">
    <label>Nota</label><input name="note" value="${esc(t.note || "")}" placeholder="Ej: traer peto blanco">
    <label>Cierre de la votación</label><input type="datetime-local" name="pollDeadline" required value="${toLocalInput(toDate(t.pollDeadline))}">
    <label class="check"><input type="checkbox" name="suspended" ${t.suspended ? "checked" : ""}> 🚫 Entreno suspendido (no cuenta para asistencia ni estadísticas)</label>
    <div class="acts">${t.id ? `<button type="button" class="btn" data-act="train-del" data-id="${t.id}">🗑️ Borrar</button>` : ""}
      <button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary" type="submit">Guardar</button></div>
  </form>`);
}

const PERM_DEFS = [
  ["canVote", "✋ Puede votar asistencia (partidos y entrenos)", true],
  ["canRate", "⭐ Puede valorar y comentar tras el partido", true],
  ["canPlayFantasy", "🎯 Puede participar en Fantasy / Over 365", true],
  ["canUploadPhotos", "📷 Puede subir fotos y vídeos", false],
  ["canEditMatches", "📅 Puede editar partidos y resultados", false],
  ["canManageFines", "💸 Puede gestionar multas y precios", false],
  ["canManageBet", "🎰 Puede poner y resolver cuotas Over 365", false],
  ["canManageTactics", "📋 Puede crear y editar tácticas en la pizarra", false],
  ["canReadCoachBook", "📓 Puede leer el Cuaderno del Míster", false],
  ["canSendPush", "🔔 Puede enviar avisos push", false],
];

const ROLE_PRESETS = {
  admin: { perms: { canVote: true, canRate: true, canPlayFantasy: true, canUploadPhotos: true, canEditMatches: true, canManageFines: true, canManageBet: true, canManageTactics: true, canSendPush: true }, tabs: ["partidos", "entrenos", "fantasy", "tacticas", "fotos", "clasif", "multas"] },
  player: { perms: { canVote: true, canRate: true, canPlayFantasy: true, canUploadPhotos: false, canEditMatches: false, canManageFines: false, canManageBet: false, canManageTactics: false, canSendPush: false }, tabs: ["partidos", "entrenos", "fantasy", "fotos", "clasif", "multas"] },
  goalkeeper: { perms: { canVote: true, canRate: true, canPlayFantasy: true, canUploadPhotos: false, canEditMatches: false, canManageFines: false, canManageBet: false, canManageTactics: false, canSendPush: false }, tabs: ["partidos", "entrenos", "fantasy", "fotos", "clasif", "multas"] },
  coach: { perms: { canVote: true, canRate: true, canPlayFantasy: true, canUploadPhotos: false, canEditMatches: true, canManageFines: false, canManageBet: false, canManageTactics: true, canSendPush: true }, tabs: ["partidos", "entrenos", "tacticas", "porteros", "clasif"] },
  goalkeeper_coach: { perms: { canVote: true, canRate: true, canPlayFantasy: true, canUploadPhotos: false, canEditMatches: false, canManageFines: false, canManageBet: false, canManageTactics: true, canSendPush: false }, tabs: ["partidos", "entrenos", "porteros", "tacticas", "clasif"] },
  photographer: { perms: { canVote: false, canRate: false, canPlayFantasy: false, canUploadPhotos: true, canEditMatches: false, canManageFines: false, canManageBet: false, canManageTactics: false, canSendPush: false }, tabs: ["partidos", "fotos", "clasif"] },
  guest: { perms: { canVote: false, canRate: false, canPlayFantasy: false, canUploadPhotos: false, canEditMatches: false, canManageFines: false, canManageBet: false, canManageTactics: false, canSendPush: false }, tabs: ["partidos", "fotos", "clasif"] },
};

function playerForm(p = {}) {
  const pm = p.perms || {};
  const tabs = Array.isArray(p.allowedTabs) && p.allowedTabs.length ? p.allowedTabs : ALL_TABS.map(([k]) => k);
  const curRole = p.role || "player";
  openModal(`<form data-form="player" data-id="${p.id || ""}">
    <h3>${p.id ? "Editar usuario" : "➕ Nuevo usuario / jugador"}</h3>
    <div class="row2"><div><label>Nombre camiseta</label><input name="name" required value="${esc(p.name || "")}"></div>
      <div><label>Dorsal / Sigla</label><input name="number" required value="${esc(p.number ?? "")}" placeholder="Ej: 10, DT, 📷"></div></div>
    <label>Nombre completo</label><input name="fullName" value="${esc(p.fullName || "")}">
    <label>📧 Correo electrónico (para entrar sin contraseña desde PC/tablet/móvil)</label>
    <input type="email" name="email" placeholder="jugador@gmail.com" value="${esc(p.email || "")}">
    <div class="row2">
      <div><label>Posición</label><select name="position">${["Jugador", "Portero", "Entrenador", "Entrenador de porteros", "Fotógrafo", "Invitado"].map((x) => `<option ${p.position === x ? "selected" : ""}>${x}</option>`).join("")}</select></div>
      <div><label>Rol</label><select name="role" data-role-preset>${Object.values(getAllRoles()).map((r) => `<option value="${esc(r.key)}" ${curRole === r.key ? "selected" : ""}>${esc(r.label)}</option>`).join("")}</select></div>
    </div>
    <label style="margin-top:12px">🔑 Qué puede hacer (editable)</label>
    <div style="background:rgba(0,0,0,.22);border:1px solid var(--card-b);border-radius:12px;padding:4px 12px 10px">
      ${PERM_DEFS.map(([k, l, def]) => `<label class="check"><input type="checkbox" name="perm_${k}" ${(pm[k] !== undefined ? pm[k] : def) ? "checked" : ""}> ${l}</label>`).join("")}
    </div>
    <label style="margin-top:12px">📱 Pestañas que puede ver</label>
    <div class="chips" style="margin-top:6px">
      ${ALL_TABS.map(([k, l]) => `<label class="chip"><input type="checkbox" name="tab_${k}" ${tabs.includes(k) ? "checked" : ""}><span>${l}</span></label>`).join("")}
    </div>
    <label>Goles anteriores sin partido asignado</label><input type="number" min="0" name="goalsBase" value="${esc(p.goalsBase || 0)}">
    <div class="row2"><div><label>🟨 Amarillas anteriores</label><input type="number" min="0" name="cardsBaseY" value="${esc(p.cardsBase?.y || 0)}"></div>
      <div><label>🟥 Rojas anteriores</label><input type="number" min="0" name="cardsBaseR" value="${esc(p.cardsBase?.r || 0)}"></div></div>
    <div class="acts">${p.id ? `<button type="button" class="btn" data-act="player-del" data-id="${p.id}">🗑️ Borrar</button>` : ""}
      <button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary" type="submit">Guardar</button></div>
  </form>`);
}

async function saveMatch(form) {
  const f = Object.fromEntries(new FormData(form));
  const id = form.dataset.id || `m-${f.date || "sin-fecha"}-${slug(f.rival)}`;
  let date = null, timeKnown = false;
  if (f.date) { date = new Date(`${f.date}T${f.time || "00:00"}`); timeKnown = !!f.time; }
  const old = S.matches.find((m) => m.id === id);
  const dateChanged = !old || toDate(old.date)?.getTime() !== date?.getTime();
  const dlUntouched = old && f.pollDeadline === toLocalInput(toDate(old.pollDeadline));
  let dl = f.pollDeadline && !(dateChanged && dlUntouched) ? new Date(f.pollDeadline) : (timeKnown ? computeDeadline(date) : null);
  const data = {
    jornada: f.jornada ? +f.jornada : null, rival: f.rival.trim(), isHome: f.isHome === "1",
    date: date ? Timestamp.fromDate(date) : null, timeKnown, venue: f.venue.trim(), crest: (f.crestUrl || "").trim() || f.crest || null,
    golesGO: f.golesGO === "" ? null : +f.golesGO, golesRival: f.golesRival === "" ? null : +f.golesRival,
    pollDeadline: dl ? Timestamp.fromDate(dl) : null, manual: !!f.manual, updatedAt: serverTimestamp(),
  };
  if (form.querySelector('input[name^="g_"]')) data.goals = readGoals(form);
  const openingPoll = Boolean(dl && dl > new Date() && data.golesGO == null && data.golesRival == null && (!old || (!old.pollDeadline && dl) || (timeKnown && dateChanged)));
  if (!old) Object.assign(data, { votes: {}, notified: false, pollNotified: false, source: "admin" });
  else if (!old.pollDeadline && dl && dl > new Date()) Object.assign(data, { notified: false, pollNotified: false });
  await setDoc(doc(db, "matches", id), data, { merge: true });
  toast(openingPoll ? "Partido guardado · 🔔 se enviará aviso al equipo" : "Partido guardado");
}

async function saveTraining(form) {
  const f = Object.fromEntries(new FormData(form));
  const id = form.dataset.id || `t-${f.date}`;
  const old = S.trainings.find((t) => t.id === id);
  const dl = new Date(f.pollDeadline);
  const data = {
    date: Timestamp.fromDate(new Date(`${f.date}T${f.time || "12:00"}`)), time: f.time, place: f.place.trim(), note: f.note.trim(),
    pollDeadline: Timestamp.fromDate(dl), suspended: !!f.suspended, updatedAt: serverTimestamp(),
  };
  const willNotify = !data.suspended && dl > new Date() && (!old || old.suspended);
  if (!old) Object.assign(data, { votes: {}, notified: false, source: "admin" });
  else if (old.suspended && !data.suspended && dl > new Date()) data.notified = false;
  await setDoc(doc(db, "trainings", id), data, { merge: true });
  toast(willNotify ? "Entreno guardado · 🔔 se enviará aviso al equipo" : "Entreno guardado");
}

async function savePlayer(form) {
  const f = Object.fromEntries(new FormData(form));
  const perms = Object.fromEntries(PERM_DEFS.map(([k]) => [k, !!f[`perm_${k}`]]));
  const allowedTabs = ALL_TABS.map(([k]) => k).filter((k) => !!f[`tab_${k}`]);
  const email = (f.email || "").trim().toLowerCase();
  const role = getAllRoles()[f.role] ? f.role : "player";
  const data = {
    name: f.name.trim().toUpperCase(),
    number: f.number.trim(),
    fullName: f.fullName.trim(),
    email,
    position: f.position,
    role,
    perms,
    allowedTabs: allowedTabs.length ? allowedTabs : ALL_TABS.map(([k]) => k),
    goalsBase: Math.max(0, +f.goalsBase || 0),
    cardsBase: { y: Math.max(0, +f.cardsBaseY || 0), r: Math.max(0, +f.cardsBaseR || 0) },
  };
  if (form.dataset.id) await updateDoc(doc(db, "players", form.dataset.id), data);
  else await setDoc(doc(db, "players", `${slug(f.name)}-${slug(f.number)}`), { ...data, uid: null, active: true });
  toast("Usuario y permisos guardados ✅");
}

async function toggleAdmin(pid) {
  const p = S.players.get(pid);
  const admins = [...S.players.values()].filter((x) => x.role === "admin");
  if (p.role === "admin" && admins.length <= 1) return toast("Debe quedar al menos un administrador");
  const becoming = p.role !== "admin";
  const ok = await confirmBox(becoming ? `¿Hacer admin a ${esc(p.name)}?` : `¿Quitar admin a ${esc(p.name)}?`,
    becoming ? "Podrá modificar partidos, entrenos, jugadores y permisos." : pid === S.me ? "Perderás el acceso al panel de administración." : "Dejará de ver el panel de administración.");
  if (!ok) return;
  await updateDoc(doc(db, "players", pid), { role: becoming ? "admin" : "player" });
  toast("Permisos actualizados");
}

async function release(pid) {
  const p = S.players.get(pid);
  const ok = await confirmBox(`¿Liberar a ${esc(p.name)}?`, "Su móvil quedará desvinculado y el jugador podrá volver a elegirse.");
  if (!ok) return;
  const b = writeBatch(db);
  b.update(doc(db, "players", pid), { uid: null, claimedAt: deleteField() });
  if (p.uid) { b.delete(doc(db, "users", p.uid)); b.delete(doc(db, "tokens", p.uid)); }
  await b.commit();
  toast("Usuario liberado");
}

// ---------- eventos ----------
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const { act, id } = b.dataset;
  try {
    switch (act) {
      case "pick": return claim(id);
      case "enter-app": {
        if (navigator.vibrate) navigator.vibrate(12);
        const w = $app.querySelector(".welcome-screen");
        if (w) {
          w.classList.add("leaving");
          setTimeout(() => { S.entered = true; S.tab = defaultTabForRole(primaryRoleFrom(playerRoles(me()))); window.scrollTo(0, 0); route(); }, 230);
          return;
        }
        S.entered = true; S.tab = defaultTabForRole(primaryRoleFrom(playerRoles(me()))); window.scrollTo(0, 0); route(); return;
      }
      case "check-update": return checkForUpdates(true).then(() => { if (isAdmin()) showPatchNotes(true); });
      case "link-email": return linkEmailModal();
      case "email-login": return emailLoginModal();
      case "logout": {
        if (!(await confirmBox("¿Cambiar de usuario?", "Podrás volver a entrar escribiendo tu correo cuando quieras."))) return;
        await deleteDoc(doc(db, "users", S.uid)).catch(() => {});
        syncSwAuth(true);
        S.me = null;
        S.entered = false;
        started = false;
        route();
        return;
      }
      case "add-cal": {
        const m = S.matches.find((x) => x.id === id);
        if (m && downloadMatchIcs(m)) toast("📅 Archivo de calendario listo para añadir");
        return;
      }
      case "share-wa": return shareMatchWhatsApp(id);
      case "share-poll-wa": return sharePollWhatsApp(b.dataset.kind, id);
      case "guest-del": return deletePollGuest(b.dataset.kind, id, b.dataset.pid, +b.dataset.idx);
      case "perm-sub": S.permSub = b.dataset.k; return render();
      case "role-new": {
        if (!isAdmin()) return;
        openModal(`<form data-form="role-new">
          <h3>➕ Nuevo grupo / rol</h3>
          <div class="row2">
            <div><label>Emoji</label><input name="icon" value="⭐" maxlength="4" required></div>
            <div><label>Nombre del grupo</label><input name="name" placeholder="Ej: Capitán, Tesorero" required></div>
          </div>
          <p class="muted small">Después podrás activar sus pestañas, permisos y meter jugadores con un toque.</p>
          <div class="acts"><button type="button" class="btn" data-act="close">Cancelar</button><button type="submit" class="btn primary">Crear grupo</button></div>
        </form>`);
        return;
      }
      case "role-tab": {
        if (!isAdmin()) return;
        const r = getAllRoles()[id]; if (!r || id === "admin") return;
        S.roleOpen = id;
        const k = b.dataset.k;
        const next = r.tabs.includes(k) ? r.tabs.filter((x) => x !== k) : [...r.tabs, k];
        if (!next.length) return toast("El grupo debe tener al menos 1 pestaña");
        await saveRoleAndSyncMembers(id, { ...r, tabs: next });
        return toast(`Pestañas de ${r.label} actualizadas`);
      }
      case "role-perm": {
        if (!isAdmin()) return;
        const r = getAllRoles()[id]; if (!r || id === "admin") return;
        S.roleOpen = id;
        const k = b.dataset.k;
        const def = PERM_DEFS.find(([x]) => x === k)?.[2] ?? false;
        const cur = r.perms?.[k] !== undefined ? !!r.perms[k] : def;
        await saveRoleAndSyncMembers(id, { ...r, perms: { ...r.perms, [k]: !cur } });
        return toast(`Permisos de ${r.label} actualizados`);
      }
      case "role-member": {
        if (!isAdmin()) return;
        S.roleOpen = id;
        return togglePlayerRole(b.dataset.pid, id);
      }
      case "perm-role-toggle": {
        if (!isAdmin()) return;
        S.permOpen = id;
        return togglePlayerRole(id, b.dataset.k);
      }
      case "role-del": {
        if (!isAdmin()) return;
        const r = getAllRoles()[id];
        if (!r || r.builtin) return;
        if (!(await confirmBox(`¿Eliminar el grupo «${esc(r.label)}»?`, "Se quitará este grupo a sus miembros manteniendo sus otros grupos."))) return;
        const saved = { ...(S.rolesDoc?.roles || {}) };
        delete saved[id];
        await setDoc(doc(db, "config", "roles"), { roles: saved, updatedAt: serverTimestamp() });
        const rolesMap = getAllRoles();
        delete rolesMap[id];
        const members = [...S.players.values()].filter((p) => hasRole(p, id));
        if (members.length) {
          const batch = writeBatch(db);
          for (const m of members) {
            let next = playerRoles(m).filter((x) => x !== id);
            if (!next.length) next = ["player"];
            const comb = combineRolesPerms(next, rolesMap);
            batch.update(doc(db, "players", m.id), { role: primaryRoleFrom(next), roles: next, perms: comb.perms, allowedTabs: comb.tabs });
          }
          await batch.commit();
        }
        return toast(`Grupo «${r.label}» eliminado`);
      }
      case "perm-tab": {
        if (!isAdmin()) return;
        const p = S.players.get(id); if (!p) return;
        S.permOpen = id;
        const k = b.dataset.k;
        const cur = Array.isArray(p.allowedTabs) && p.allowedTabs.length ? [...p.allowedTabs] : ALL_TABS.map(([x]) => x);
        const next = cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k];
        if (!next.length) return toast("Debe tener al menos 1 pestaña visible");
        await updateDoc(doc(db, "players", id), { allowedTabs: next });
        return toast(`Pestañas de ${p.name} actualizadas`);
      }
      case "perm-act": {
        if (!isAdmin()) return;
        const p = S.players.get(id); if (!p) return;
        S.permOpen = id;
        const k = b.dataset.k;
        const def = PERM_DEFS.find(([x]) => x === k)?.[2] ?? false;
        const cur = p.perms?.[k] !== undefined ? !!p.perms[k] : def;
        await updateDoc(doc(db, "players", id), { [`perms.${k}`]: !cur });
        return toast(`Permiso actualizado para ${p.name}`);
      }
      case "force-sync": {
        if (!isAdmin()) return;
        await setDoc(doc(db, "config", "sync_request"), {
          status: "pending",
          requestedAt: serverTimestamp(),
          requestedBy: me()?.name || S.me,
          requestedById: S.me,
          error: null,
        }, { merge: true });
        return toast("🔄 Sincronización solicitada. En menos de 1 min se actualizará.");
      }
      case "toggle-hold-updates": {
        if (!isAdmin()) return;
        const next = !S.cfg.holdUpdates;
        await setDoc(doc(db, "config", "app"), {
          holdUpdates: next,
          publishedVersion: S.cfg.publishedVersion || APP_VERSION,
        }, { merge: true });
        return toast(next ? "🛡️ Modo borrador activado: solo admins actualizan" : "🔓 Modo borrador desactivado");
      }
      case "publish-version": {
        if (!isAdmin()) return;
        if (!(await confirmBox(`¿Publicar v${APP_VERSION} para todos?`, "Todos los jugadores recibirán esta versión automáticamente al abrir la app."))) return;
        await setDoc(doc(db, "config", "app"), {
          holdUpdates: false,
          publishedVersion: APP_VERSION,
          rejectedVersion: deleteField(),
          publishedAt: serverTimestamp(),
        }, { merge: true });
        return toast(`🚀 Versión v${APP_VERSION} publicada para todo el equipo`);
      }
      case "discard-version": {
        if (!isAdmin()) return;
        const keepV = S.cfg.publishedVersion && String(S.cfg.publishedVersion) !== APP_VERSION
          ? String(S.cfg.publishedVersion)
          : APP_VERSION;
        if (!(await confirmBox(`¿No publicar v${APP_VERSION}?`, `Los usuarios normales se quedarán en v${keepV} y no recibirán esta actualización.`))) return;
        await setDoc(doc(db, "config", "app"), {
          holdUpdates: true,
          publishedVersion: keepV,
          rejectedVersion: APP_VERSION,
          rejectedAt: serverTimestamp(),
        }, { merge: true });
        return toast(`🚫 v${APP_VERSION} descartada · usuarios protegidos en v${keepV}`);
      }
      case "fifa-replay": {
        const stage = b.closest(".fifa-stage");
        const card = stage?.querySelector(".fifa-card");
        if (card) {
          const clone = card.cloneNode(true);
          card.replaceWith(clone);
        }
        return;
      }
      case "fifa-ver": {
        const pid = b.dataset.pid;
        const cid = b.dataset.cid || null;
        if (!pid) return;
        const inModal = !!b.closest("#modal");
        if (inModal) {
          const stage = $modal.querySelector(`[data-fifa-stage="${CSS.escape(pid)}"]`);
          if (stage) {
            const tmp = document.createElement("div");
            tmp.innerHTML = fifaCardHtml(profileCtx(), pid, { selectedCardId: cid });
            stage.replaceWith(tmp.firstElementChild);
            return;
          }
          return playerModal(pid, cid);
        }
        S.myCardVer = cid;
        const stage = $app.querySelector(`[data-fifa-stage="${CSS.escape(pid)}"]`);
        if (stage) {
          const tmp = document.createElement("div");
          tmp.innerHTML = fifaCardHtml(profileCtx(), pid, { selectedCardId: cid });
          stage.replaceWith(tmp.firstElementChild);
          stage.scrollIntoView?.({ behavior: "smooth", block: "center" });
          return;
        }
        return render();
      }
      case "go-totw":
        S.tab = "clasif"; S.clasTab = "totw"; window.scrollTo(0, 0); return render();
      case "totw-week":
        S.totwMatchId = id; return render();
      case "totw-open":
        return playerModal(id, b.dataset.cid || null);
      case "totw-dl": {
        if (!isAdmin()) return;
        toast("Generando cartel 5 Ideal HD… 📲");
        await downloadTotwPosterPng(profileCtx(), id);
        return toast("📲 Cartel 5 Ideal HD descargado");
      }
      case "tac-tool": {
        const tb = ensureTacticsState(S, sortedPlayers, isStaff);
        tb.tool = b.dataset.k;
        return render();
      }
      case "tac-color": {
        const tb = ensureTacticsState(S, sortedPlayers, isStaff);
        tb.color = b.dataset.c;
        return render();
      }
      case "tac-undo": {
        const tb = ensureTacticsState(S, sortedPlayers, isStaff);
        tb.shapes.pop();
        return render();
      }
      case "tac-clear": {
        const tb = ensureTacticsState(S, sortedPlayers, isStaff);
        tb.shapes = [];
        return render();
      }
      case "tac-rivals": {
        const tb = ensureTacticsState(S, sortedPlayers, isStaff);
        tb.showRivals = !tb.showRivals;
        return render();
      }
      case "tac-form": {
        const tb = ensureTacticsState(S, sortedPlayers, isStaff);
        applyFormation(tb, b.dataset.k, sortedPlayers, isStaff);
        return render();
      }
      case "tac-all": {
        const tb = ensureTacticsState(S, sortedPlayers, isStaff);
        const list = sortedPlayers().filter((p) => !isStaff(p));
        list.forEach((p, i) => {
          if (!tb.tokens[p.id]) {
            const col = i % 4, row = Math.floor(i / 4);
            tb.tokens[p.id] = { x: 105 + col * 130, y: 170 + row * 145 };
          }
        });
        return render();
      }
      case "tac-toggle-p": {
        const tb = ensureTacticsState(S, sortedPlayers, isStaff);
        if (tb.tokens[id]) delete tb.tokens[id];
        else {
          const n = Object.keys(tb.tokens).length;
          tb.tokens[id] = { x: 140 + ((n * 85) % 340), y: 450 + ((n * 55) % 240) };
        }
        return render();
      }
      case "tac-load": {
        const plays = Array.isArray(S.tacticsDoc?.plays) ? S.tacticsDoc.plays : [];
        const pl = plays.find((x) => x.id === id);
        if (!pl) return;
        const tb = ensureTacticsState(S, sortedPlayers, isStaff);
        tb.tokens = JSON.parse(JSON.stringify(pl.tokens || {}));
        tb.rivals = JSON.parse(JSON.stringify(pl.rivals || tb.rivals));
        tb.showRivals = pl.showRivals !== false;
        tb.ball = pl.ball ? { ...pl.ball } : { x: 300, y: 450 };
        tb.shapes = JSON.parse(JSON.stringify(pl.shapes || []));
        tb.playName = pl.name || "";
        tb.activePlayId = pl.id;
        toast(`📋 Jugada «${pl.name}» cargada`);
        return render();
      }
      case "tac-del": {
        if (!isCoach()) return toast("Solo entrenadores o admins pueden borrar jugadas");
        const plays = Array.isArray(S.tacticsDoc?.plays) ? S.tacticsDoc.plays : [];
        const pl = plays.find((x) => x.id === id);
        if (!pl || !(await confirmBox(`¿Borrar jugada «${esc(pl.name)}»?`, "Desaparecerá de la pizarra."))) return;
        const next = plays.filter((x) => x.id !== id);
        await setDoc(doc(db, "config", "tactics"), { plays: next, updatedAt: serverTimestamp() }, { merge: true });
        return toast("Jugada borrada");
      }
      case "tactics-sub":
        S.tacticsSub = b.dataset.k; return render();
      case "view-as": {
        if (!isRealAdmin()) return;
        const rk = b.dataset.k;
        S.viewAs = rk && rk !== "admin" ? rk : null;
        S.tab = S.viewAs ? defaultTabForRole(S.viewAs) : "mas";
        window.scrollTo(0, 0);
        toast(S.viewAs ? `👁️ Viendo como ${roleLabel(S.viewAs)}` : "👑 De vuelta en modo Admin");
        return render();
      }
      case "view-as-clear": {
        if (!isRealAdmin()) return;
        S.viewAs = null;
        S.tab = "mas";
        window.scrollTo(0, 0);
        toast("👑 De vuelta en modo Admin");
        return render();
      }
      case "cb-sub":
        S.coachSub = b.dataset.k; return render();
      case "cb-toggle-readers":
        S.cbShowReaders = !S.cbShowReaders; return render();
      case "cb-reader": {
        if (!isHeadCoach() && !isAdmin()) return;
        const cur = Array.isArray(S.coachAccess?.readers) ? [...S.coachAccess.readers] : [];
        const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
        await setDoc(doc(db, "config", "coach_book_access"), { readers: next, updatedAt: serverTimestamp() }, { merge: true });
        const p = S.players.get(id);
        return toast(next.includes(id) ? `📓 ${p?.name || "Usuario"} ya puede leer el Cuaderno` : `🔒 Acceso quitado a ${p?.name || "usuario"}`);
      }
      case "cb-train-edit":
        if (!canEditCoachBook()) return toast("Solo el entrenador puede editar el cuaderno");
        S.cbForm = { type: "train", id: id || null };
        window.scrollTo(0, 0);
        return render();
      case "cb-form-close":
        S.cbForm = null;
        return render();
      case "cb-train-del": {
        if (!canEditCoachBook()) return;
        if (!(await confirmBox("¿Borrar este entreno del cuaderno?", "Se eliminará del historial de 30 días."))) return;
        if (viewAsRole() === "coach") {
          const prev = S.coachBookPreview ||= { trainings: [], matches: [] };
          prev.trainings = (prev.trainings || []).filter((x) => x.id !== id);
          render();
          return toast("🧪 Borrado en vista previa");
        }
        const list = (S.coachBook?.trainings || []).filter((x) => x.id !== id);
        await setDoc(doc(db, "coachBook", "main"), { trainings: list, updatedAt: serverTimestamp() }, { merge: true });
        return toast("Entreno borrado del cuaderno");
      }
      case "cb-match-edit":
        if (!canEditCoachBook()) return toast("Solo el entrenador puede editar el cuaderno");
        S.cbForm = { type: "match", id: id || null };
        window.scrollTo(0, 0);
        return render();
      case "cb-match-del": {
        if (!canEditCoachBook()) return;
        if (!(await confirmBox("¿Borrar esta evaluación de partido?", "Se eliminará del cuaderno privado."))) return;
        if (viewAsRole() === "coach") {
          const prev = S.coachBookPreview ||= { trainings: [], matches: [] };
          prev.matches = (prev.matches || []).filter((x) => x.id !== id);
          render();
          return toast("🧪 Borrado en vista previa");
        }
        const list = (S.coachBook?.matches || []).filter((x) => x.id !== id);
        await setDoc(doc(db, "coachBook", "main"), { matches: list, updatedAt: serverTimestamp() }, { merge: true });
        return toast("Evaluación borrada del cuaderno");
      }
      case "tac-export": {
        const tb = ensureTacticsState(S, sortedPlayers, isStaff);
        const ok = await exportTacticsPng(tb.playName);
        if (ok) toast("📸 Imagen de la pizarra guardada");
        return;
      }
      case "poster-mode": {
        if (!isAdmin()) return;
        const st = defaultPosterState(S, sortedPlayers, isStaff);
        st.mode = b.dataset.k;
        return render();
      }
      case "chronicle-regen": {
        if (!isAdmin()) return;
        const st = defaultPosterState(S, sortedPlayers, isStaff);
        st.chronSeed = (st.chronSeed || 0) + 1;
        return render();
      }
      case "chronicle-copy": {
        if (!isAdmin()) return;
        const ta = document.getElementById("chronicleBox");
        if (ta?.value) {
          await copyTextSmart(ta.value);
          toast("📋 Crónica copiada y lista para Instagram / WhatsApp");
        }
        return;
      }
      case "poster-style": {
        if (!isAdmin()) return;
        const st = defaultPosterState(S, sortedPlayers, isStaff);
        st.style = b.dataset.k;
        return render();
      }
      case "poster-player": {
        if (!isAdmin()) return;
        const st = defaultPosterState(S, sortedPlayers, isStaff);
        const maxP = STYLE_MAX_PLAYERS[st.style] ?? 2;
        if (maxP <= 0) return;
        st.players = st.players.slice(0, maxP);
        if (st.players.includes(id)) st.players = st.players.filter((x) => x !== id);
        else {
          if (st.players.length >= maxP) st.players.shift();
          st.players.push(id);
        }
        return render();
      }
      case "poster-rand": {
        if (!isAdmin()) return;
        const st = defaultPosterState(S, sortedPlayers, isStaff);
        const maxP = STYLE_MAX_PLAYERS[st.style] ?? 2;
        const pool = sortedPlayers().filter((p) => !isStaff(p) && /^\d+$/.test(String(p.number || "").trim())).map((p) => p.id);
        for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
        st.players = pool.slice(0, Math.max(1, maxP));
        return render();
      }
      case "poster-tagline-rand": {
        if (!isAdmin()) return;
        const st = defaultPosterState(S, sortedPlayers, isStaff);
        const others = POSTER_TAGLINES.filter((t) => t !== st.tagline);
        st.tagline = others[Math.floor(Math.random() * others.length)] || POSTER_TAGLINES[0];
        return render();
      }
      case "poster-post-style": {
        if (!isAdmin()) return;
        const st = defaultPosterState(S, sortedPlayers, isStaff);
        st.postStyle = b.dataset.k;
        return render();
      }
      case "post-punch-rand": {
        if (!isAdmin()) return;
        const st = defaultPosterState(S, sortedPlayers, isStaff);
        const rk = b.dataset.res || "win";
        const list = POST_PUNCHLINES[rk] || POST_PUNCHLINES.win;
        const others = list.filter((t) => t !== st.postPunch);
        st.postPunch = others[Math.floor(Math.random() * others.length)] || list[0];
        st.postPunchRes = rk;
        return render();
      }
      case "poster-dl": {
        if (!isAdmin()) return;
        const cv = document.getElementById("posterCanvas");
        if (!cv) return;
        const st = defaultPosterState(S, sortedPlayers, isStaff);
        const m = S.matches.find((x) => x.id === st.matchId);
        const a = document.createElement("a");
        a.href = cv.toDataURL("image/png");
        a.download = `matchday-j${m?.jornada || "go"}-${slug(m?.rival || "partido")}-${st.style}.png`;
        a.click();
        return toast("⬇️ Cartel Matchday HD descargado");
      }
      case "poster-copy": {
        if (!isAdmin()) return;
        const st = defaultPosterState(S, sortedPlayers, isStaff);
        const m = S.matches.find((x) => x.id === st.matchId);
        const txt = buildInstagramCopy(m);
        if (txt) {
          await copyTextSmart(txt);
          toast("📋 Texto de Instagram copiado");
        }
        return;
      }
      case "poster-prompt": {
        if (!isAdmin()) return;
        const st = defaultPosterState(S, sortedPlayers, isStaff);
        const m = S.matches.find((x) => x.id === st.matchId) || S.matches[0];
        const pr = buildAiPromptForMatch(m, st, S);
        if (!pr) return toast("Selecciona un partido primero");
        const copied = await copyTextSmart(pr);
        openModal(`<div class="modal-topbar"><button type="button" class="btn sm" data-act="close">‹ Atrás</button><button type="button" class="btn sm ghost" data-act="close">✕</button></div>
          <h3>🤖 Prompt IA · ${esc(m?.rival || "Partido")}</h3>
          <p class="muted small">${copied ? "✅ Ya está copiado en tu portapapeles." : "Toca «Copiar texto» para copiarlo."} Pégalo en Gemini o ChatGPT, descarga la imagen y súbela aquí con «🖼️ Subir fondo IA propio».</p>
          <textarea id="aiPromptBox" rows="8" readonly style="width:100%;font-size:12.5px;line-height:1.45">${esc(pr)}</textarea>
          <div class="acts" style="flex-wrap:wrap">
            <button type="button" class="btn primary" data-act="copy-prompt-box">📋 Copiar texto</button>
            <a class="btn gold" href="https://gemini.google.com/app" target="_blank" rel="noopener">✨ Abrir Gemini</a>
          </div>`);
        return;
      }
      case "copy-prompt-box": {
        const ta = document.getElementById("aiPromptBox");
        if (ta?.value) {
          await copyTextSmart(ta.value);
          toast("✅ Prompt copiado al portapapeles");
        }
        return;
      }
      case "poster-bg-clear": {
        if (!isAdmin()) return;
        const st = defaultPosterState(S, sortedPlayers, isStaff);
        st.customBg = null;
        return render();
      }
      case "post-rival-gag": {
        if (!isAdmin()) return;
        const st = defaultPosterState(S, sortedPlayers, isStaff);
        st.showRivalGag = st.showRivalGag === false;
        return render();
      }
      case "post-bg-clear": {
        if (!isAdmin()) return;
        const st = defaultPosterState(S, sortedPlayers, isStaff);
        st.customPostBg = null;
        return render();
      }
      case "post-prompt": {
        if (!isAdmin()) return;
        const st = defaultPosterState(S, sortedPlayers, isStaff);
        const played = [...S.matches].filter((x) => x.golesGO != null && x.golesRival != null).reverse();
        const pm = played.find((x) => x.id === st.postMatchId) || played[0];
        if (!pm) return toast("Selecciona un partido terminado");
        const pr = buildPostMatchAiPrompt(pm);
        const copied = await copyTextSmart(pr);
        openModal(`<div class="modal-topbar"><button type="button" class="btn sm" data-act="close">‹ Atrás</button><button type="button" class="btn sm ghost" data-act="close">✕</button></div>
          <h3>🤖 Prompt IA Post-Partido · ${esc(pm.rival)}</h3>
          <p class="muted small" style="margin:0 0 8px">${copied ? "✅ Copiado al portapapeles. Pégalo en Gemini, genera la imagen con la mascota rival y súbela con «Subir fondo IA propio»." : "Pulsa el botón para copiarlo y pegarlo en Gemini:"}</p>
          <textarea id="aiPromptBox" rows="7" style="width:100%;font-size:12px;line-height:1.4" readonly>${esc(pr)}</textarea>
          <div class="row2" style="margin-top:10px">
            <button type="button" class="btn primary" data-act="copy-prompt-box">📋 Copiar prompt</button>
            <a class="btn gold" href="https://gemini.google.com/app" target="_blank" rel="noopener">✨ Abrir Gemini</a>
          </div>`);
        return;
      }
      case "go-bet": S.tab = "fantasy"; S.fxTab = "bet365"; window.scrollTo(0, 0); return render();
      case "bet-admin": return betAdminForm();
      case "bet-resolve": return betResolveForm(id);
      case "tab": if (b.dataset.tab === "fotos" && S.tab === "fotos") S.albumOpen = null; S.tab = b.dataset.tab; window.scrollTo(0, 0); return render();
      case "atab": S.adminTab = b.dataset.tab; return render();
      case "ctab": S.clasTab = b.dataset.tab; return render();
      case "mtab": S.matchTab = b.dataset.tab; return render();
      case "ftab": S.fxTab = b.dataset.tab; return render();
      case "bet-pick": {
        const d = (S.betDraft ||= {})[id] || { picks: [], stake: 25 };
        const g = b.dataset.g, c = b.dataset.c;
        const has = d.picks.includes(c);
        const isExclusive = ["res", "tot", "go", "def", "cs"].includes(g);
        if (isExclusive) d.picks = d.picks.filter((x) => !x.startsWith(`bet:${g}:`));
        else d.picks = d.picks.filter((x) => x !== c);
        if (!has) {
          if (d.picks.length >= 5) return toast("Máximo 5 selecciones por boleto");
          d.picks.push(c);
        }
        S.betDraft[id] = d;
        return render();
      }
      case "bet-cat": {
        const d = (S.betDraft ||= {})[id] || { picks: [], stake: 25 };
        d.cat = b.dataset.cat;
        S.betDraft[id] = d;
        return render();
      }
      case "bet-pk": {
        const d = (S.betDraft ||= {})[id] || { picks: [], stake: 25 };
        d.propKind = b.dataset.k;
        S.betDraft[id] = d;
        return render();
      }
      case "bet-rem": {
        const d = (S.betDraft ||= {})[id];
        if (d) d.picks = d.picks.filter((x) => x !== b.dataset.c);
        return render();
      }
      case "bet-stake": {
        const d = (S.betDraft ||= {})[id] || { picks: [], stake: 25 };
        d.stake = +b.dataset.s || 25;
        S.betDraft[id] = d;
        return render();
      }
      case "bet-cs-step": {
        const d = (S.betDraft ||= {})[id] || { picks: [], stake: 25, csG: 3, csR: 2 };
        const delta = +b.dataset.d || 0;
        const hadCs = d.picks.some((x) => x.startsWith("bet:cs:"));
        if (b.dataset.side === "g") d.csG = Math.max(0, Math.min(15, (d.csG ?? 3) + delta));
        else d.csR = Math.max(0, Math.min(15, (d.csR ?? 2) + delta));
        if (hadCs) d.picks = [...d.picks.filter((x) => !x.startsWith("bet:cs:")), `bet:cs:${d.csG}-${d.csR}`];
        S.betDraft[id] = d;
        return render();
      }
      case "bet-save": return saveBetSlip(id, b.dataset.odd);
      case "jgo": if (b.dataset.j) { S.leagueJornada = +b.dataset.j; render(); } return;
      case "lmatch": return openLeagueMatchModal(+b.dataset.j, +b.dataset.i);
      case "vote": return vote(b.dataset.kind, id, b.dataset.v);
      case "notif": return enableNotifications();
      case "notif-help": return notifPrompt(true);
      case "match": {
        return openMatchModal(id);
      }
      case "close": S.openMatch = null; return $modal.close();
      case "rate": return rateForm(id);
      case "goals": return goalsForm(id);
      case "predict": return predictForm(id);
      case "cards": return cardsForm(id);
      case "slot": S.court.picking = b.dataset.pos; return drawCourt();
      case "slotcancel": S.court.picking = null; return drawCourt();
      case "slotclear": delete S.court.pos[S.court.picking]; S.court.picking = null; return drawCourt();
      case "slotpick": {
        const c = S.court, prev = c.pos[c.picking];
        const other = Object.entries(c.pos).find(([k, v]) => v === id && k !== c.picking)?.[0];
        if (other) { if (prev) c.pos[other] = prev; else delete c.pos[other]; } // intercambiar posiciones
        c.pos[c.picking] = id; c.picking = null;
        return drawCourt();
      }
      case "fx": return fantasyMatchModal(id);
      case "album": S.albumOpen = id; window.scrollTo(0, 0); return render();
      case "album-back": S.albumOpen = null; return render();
      case "photo": return openPhoto(id, +b.dataset.i);
      case "photo-dl": return downloadPhoto(id, +b.dataset.i);
      case "photo-del": $modal.close(); return deletePhoto(id, +b.dataset.i);
      case "fine-edit": return fineForm(id);
      case "fine-types": return fineTypesForm();
      case "fine-paid": { const f = S.fines.find((x) => x.id === id); await updateDoc(doc(db, "fines", id), { paid: !f.paid }); return toast(f.paid ? "Marcada como pendiente" : "Multa pagada ✓"); }
      case "fine-filter": S.fineFilter = b.dataset.v; return render();
      case "pich-filter": S.pichichiOnlyGo = b.dataset.v === "go"; return render();
      case "fine-pay-all": {
        if (!hasPerm("canManageFines")) return;
        const list = S.fines.filter((f) => !f.paid && (!S.finePlayer || f.playerId === S.finePlayer));
        if (!list.length) return toast("No hay multas pendientes en este filtro");
        const ok = await confirmBox("¿Marcar como pagadas?", `Se marcarán como pagadas ${list.length} ${list.length === 1 ? "multa" : "multas"} pendientes.`);
        if (!ok) return;
        const bt = writeBatch(db);
        list.forEach((f) => bt.update(doc(db, "fines", f.id), { paid: true }));
        await bt.commit();
        return toast(`✅ ${list.length} multas marcadas como pagadas`);
      }
      case "fine-del": if (await confirmBox("¿Quitar esta multa?", "Se borrará del todo.")) { await deleteDoc(doc(db, "fines", id)); toast("Multa quitada"); } return;
      case "ft-add": { const box = $modal.querySelector("#ftRows"); box.insertAdjacentHTML("beforeend", $modal.querySelector("#ftTpl").innerHTML); return; }
      case "ft-del": return b.closest(".ft-row, .bet-ed-row")?.remove();
      case "bet-n-step": {
        const row = b.closest(".bet-ed-row");
        if (!row) return;
        const inpL = row.querySelector('[name="bl"]');
        const inpN = row.querySelector('[name="bn"]');
        const inpO = row.querySelector('[name="bo"]');
        const delta = +(b.dataset.d || 0);
        const parsed = parseSpecialCount(inpL?.value || "");
        const prevN = parsed ? parsed.n : Math.max(1, +(inpN?.value || 3));
        const nextN = Math.max(1, Math.min(20, prevN + delta));
        if (nextN === prevN) return;
        const dir = parsed ? parsed.dir : "over";
        if (inpL) inpL.value = replaceSpecialCount(inpL.value || "", nextN);
        if (inpN) inpN.value = String(nextN);
        if (inpO) {
          const newOdd = recalcSpecialOdd(dir, prevN, nextN, inpO.value);
          inpO.value = newOdd.toFixed(2);
        }
        return;
      }
      case "fxadmin": return fxAdminForm(id);
      case "atab-fx": S.tab = "admin"; S.adminTab = "fantasy"; return render();
      case "fxdel": {
        if (!(await confirmBox("¿Borrar esta predicción?", `Se borrará la predicción de ${esc(pname(b.dataset.pid))}.`))) return;
        await deleteDoc(doc(db, "matches", id, "predictions", b.dataset.pid)); toast("Predicción borrada"); return fantasyMatchModal(id);
      }
      case "fxreset": {
        const list = [...(S.preds.get(id)?.keys() || [])];
        if (!(await confirmBox("¿Borrar TODAS las predicciones?", `Se borrarán ${list.length} predicciones de este partido.`))) return;
        const bt = writeBatch(db); list.forEach((pid) => bt.delete(doc(db, "matches", id, "predictions", pid))); await bt.commit();
        toast("Predicciones borradas"); return;
      }
      case "player": return playerModal(id);
      case "g-plus": case "g-minus": {
        const inp = b.parentElement.querySelector("input");
        inp.value = Math.max(0, Math.min(+inp.max || 30, (+inp.value || 0) + (act === "g-plus" ? 1 : -1)));
        return updateGoalSum();
      }
      case "match-edit": matchForm(S.matches.find((x) => x.id === id)); return updateGoalSum();
      case "date-edit": return dateForm(S.matches.find((x) => x.id === id));
      case "train-edit": {
        const t = S.trainings.find((x) => x.id === id);
        if (t) return trainingForm(t);
        const wed = new Date(); wed.setDate(wed.getDate() + ((3 - wed.getDay() + 7) % 7 || 7));
        const dl = new Date(wed); dl.setHours(S.cfg.trainingDeadlineHour ?? 14, 0, 0, 0);
        return trainingForm({ date: wed, pollDeadline: dl });
      }
      case "train-suspend": {
        if (!isAdmin()) return;
        const t = S.trainings.find((x) => x.id === id);
        if (!t) return;
        const next = !t.suspended;
        await updateDoc(doc(db, "trainings", id), { suspended: next, updatedAt: serverTimestamp() });
        return toast(next ? "🚫 Entreno suspendido (no contará en estadísticas)" : "✅ Entreno reactivado");
      }
      case "player-edit": return playerForm(S.players.get(id));
      case "toggle-admin": return toggleAdmin(id);
      case "release": return release(id);
      case "match-del": if (await confirmBox("¿Borrar partido?", "Se perderán sus votos.")) { await deleteDoc(doc(db, "matches", id)); toast("Borrado"); } return;
      case "train-del": if (await confirmBox("¿Borrar entreno?", "Se perderán sus votos.")) { await deleteDoc(doc(db, "trainings", id)); toast("Borrado"); } return;
      case "player-del": {
        const p = S.players.get(id);
        if (p.role === "admin" && [...S.players.values()].filter((x) => x.role === "admin").length <= 1) return toast("No puedes borrar al último admin");
        if (await confirmBox(`¿Borrar a ${esc(p.name)}?`, "Desaparecerá de la plantilla.")) {
          const bt = writeBatch(db);
          bt.delete(doc(db, "players", id));
          if (p.uid) { bt.delete(doc(db, "users", p.uid)); bt.delete(doc(db, "tokens", p.uid)); }
          await bt.commit(); toast("Jugador borrado");
        }
        return;
      }
    }
  } catch (err) { toast("Error: " + err.message); }
});

document.addEventListener("submit", async (e) => {
  const form = e.target.closest("[data-form]");
  if (!form) return;
  e.preventDefault();
  try {
    const kind = form.dataset.form;
    if (kind === "match") await saveMatch(form);
    if (kind === "date") await saveDate(form);
    if (kind === "predict") await savePrediction(form);
    if (kind === "push") {
      const f = Object.fromEntries(new FormData(form));
      await setDoc(doc(collection(db, "pushRequests")), { title: f.title.trim(), body: f.body.trim(), status: "pending", by: S.me, createdAt: serverTimestamp() });
      toast("📣 Notificación en cola: llegará en unos minutos");
    }
    if (kind === "fine") await saveFine(form);
    if (kind === "finetypes") await saveFineTypes(form);
    if (kind === "betcustom") await saveBetCustom(form);
    if (kind === "betresolve") await saveBetResolve(form);
    if (kind === "role-new") {
      if (!isAdmin()) return;
      const f = Object.fromEntries(new FormData(form));
      const nm = (f.name || "").trim();
      const ic = (f.icon || "⭐").trim();
      const key = slug(nm);
      if (!key || getAllRoles()[key]) return toast("Escribe otro nombre (ese grupo ya existe)");
      const def = ROLE_PRESETS.player;
      const saved = { ...(S.rolesDoc?.roles || {}) };
      saved[key] = { label: `${ic} ${nm}`, perms: { ...def.perms }, tabs: [...def.tabs] };
      await setDoc(doc(db, "config", "roles"), { roles: saved, updatedAt: serverTimestamp() }, { merge: true });
      S.roleOpen = key;
      toast(`✅ Grupo «${ic} ${nm}» creado`);
    }
    if (kind === "tac-save") {
      if (!isCoach()) return toast("Solo entrenadores o admins pueden guardar jugadas");
      const f = Object.fromEntries(new FormData(form));
      const name = (f.name || "").trim();
      if (!name) return toast("Escribe un nombre para la jugada");
      const tb = ensureTacticsState(S, sortedPlayers, isStaff);
      const plays = Array.isArray(S.tacticsDoc?.plays) ? [...S.tacticsDoc.plays] : [];
      const playId = tb.activePlayId && plays.some((x) => x.id === tb.activePlayId && x.name === name)
        ? tb.activePlayId
        : `p-${Date.now()}`;
      const entry = {
        id: playId,
        name,
        by: me()?.name || S.me,
        tokens: tb.tokens,
        rivals: tb.rivals,
        showRivals: tb.showRivals,
        ball: tb.ball,
        shapes: tb.shapes,
      };
      const idx = plays.findIndex((x) => x.id === playId);
      if (idx >= 0) plays[idx] = entry;
      else plays.unshift(entry);
      tb.playName = name;
      tb.activePlayId = playId;
      await setDoc(doc(db, "config", "tactics"), { plays: plays.slice(0, 40), updatedAt: serverTimestamp() }, { merge: true });
      toast(`💾 Jugada «${name}» guardada`);
    }
    if (kind === "link-email") {
      const f = Object.fromEntries(new FormData(form));
      const email = f.email.trim().toLowerCase();
      if (!email) return toast("Escribe un correo válido");
      const dup = [...S.players.values()].find((p) => p.id !== S.me && (p.email || "").toLowerCase() === email);
      if (dup) return toast(`Ese correo ya pertenece a ${dup.name}`);
      await updateDoc(doc(db, "players", S.me), { email });
      toast("✅ ¡Correo guardado! Ya puedes entrar desde PC, tablet o móvil.");
      route();
    }
    if (kind === "email-login") {
      const f = Object.fromEntries(new FormData(form));
      const email = f.email.trim().toLowerCase();
      const found = [...S.players.values()].find((p) => (p.email || "").toLowerCase() === email);
      if (!found) return toast("No hay ningún jugador con ese correo. Pide al admin que lo añada en tu perfil.");
      await setDoc(doc(db, "users", S.uid), { playerId: found.id, linkedAt: serverTimestamp() }, { merge: true });
      S.me = found.id;
      S.entered = true;
      toast(`⚽ ¡Bienvenido, ${found.name}!`);
      route();
    }
    if (kind === "fxadmin") await saveFxAdmin(form);
    if (kind === "fxpts") {
      const f = Object.fromEntries(new FormData(form));
      await setDoc(doc(db, "config", "app"), { fantasyPts: { scorer: +f.scorer, starter: +f.starter, gk: +f.gk, maxScorers: Math.max(1, +f.maxScorers) } }, { merge: true });
      toast("Puntos guardados · clasificación recalculada");
    }
    if (kind === "cards") await saveCards(form);
    if (kind === "goals") { await saveGoals(form); openMatchModal(form.dataset.id); return; }
    if (kind === "rate") { await saveRatings(form); S.openMatch = form.dataset.id; openMatchModal(form.dataset.id); return; }
    if (kind === "standings") {
      const teams = parseStandings(new FormData(form).get("text"));
      if (!teams.length) return toast("No encuentro la clasificación en ese texto. Copia toda la página de la clasificación.");
      await setDoc(doc(db, "config", "clasificacion"), { teams, updatedAt: serverTimestamp(), source: "admin" });
      form.reset();
      toast(`Clasificación actualizada (${teams.length} equipos) ✅`);
      return;
    }
    if (kind === "poll-guest") { await savePollGuest(form); return; }
    if (kind === "training") await saveTraining(form);
    if (kind === "player") await savePlayer(form);
    if (kind === "cb-train") {
      if (!canEditCoachBook()) return toast("Solo el entrenador puede editar el cuaderno");
      const fd = new FormData(form);
      const date = String(fd.get("date") || "").trim();
      const attendees = fd.getAll("att");
      const plays = fd.getAll("plays");
      const drills = String(fd.get("drills") || "").split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
      const notes = String(fd.get("notes") || "").trim().slice(0, 600);
      const isSim = viewAsRole() === "coach";
      const srcBook = isSim ? (S.coachBookPreview ||= { trainings: [], matches: [] }) : (S.coachBook || { trainings: [], matches: [] });
      const list = [...(srcBook.trainings || [])];
      const eid = form.dataset.id || `cbt-${Date.now()}`;
      const others = list.filter((x) => x.id !== eid);
      const dMap = buildDrillLastUsedMap(others);
      const repeated = [...plays, ...drills].filter((nm) => {
        const info = dMap.get(nm.toLowerCase());
        return info && info.days < 30;
      });
      const entry = { id: eid, date, attendees, plays, drills, notes, updatedAt: new Date().toISOString() };
      const idx = list.findIndex((x) => x.id === eid);
      if (idx >= 0) list[idx] = entry; else list.push(entry);
      if (isSim) {
        S.coachBookPreview.trainings = list;
        S.cbForm = null; render();
        return toast(repeated.length ? `🧪 Prueba guardada (⚠️ ${repeated.length} repetido en <30d)` : "🧪 Guardado en modo prueba (no toca el cuaderno real de Toni)");
      }
      await setDoc(doc(db, "coachBook", "main"), { trainings: list, updatedAt: serverTimestamp() }, { merge: true });
      S.cbForm = null; render();
      toast(repeated.length ? `💾 Guardado (⚠️ ${repeated.length} repetido${repeated.length === 1 ? "" : "s"} en <30 días)` : "💾 Entreno guardado en el cuaderno");
      return;
    }
    if (kind === "cb-match") {
      if (!canEditCoachBook()) return toast("Solo el entrenador puede editar el cuaderno");
      const fd = new FormData(form);
      const matchId = String(fd.get("matchId") || "");
      const mObj = S.matches.find((x) => x.id === matchId);
      const plan = String(fd.get("plan") || "").trim().slice(0, 600);
      const notes = String(fd.get("notes") || "").trim().slice(0, 600);
      const status = {};
      for (const [k, v] of fd.entries()) {
        if (k.startsWith("st_") && v) status[k.slice(3)] = v;
      }
      const mDate = mObj ? toDate(mObj.date) : null;
      const dateIso = mDate ? `${mDate.getFullYear()}-${String(mDate.getMonth() + 1).padStart(2, "0")}-${String(mDate.getDate()).padStart(2, "0")}` : new Date().toISOString().slice(0, 10);
      const isSim = viewAsRole() === "coach";
      const srcBook = isSim ? (S.coachBookPreview ||= { trainings: [], matches: [] }) : (S.coachBook || { trainings: [], matches: [] });
      const list = [...(srcBook.matches || [])];
      const eid = form.dataset.id || `cbm-${matchId || Date.now()}`;
      const entry = { id: eid, matchId, date: dateIso, title: mObj ? `${mObj.jornada ? "J" + mObj.jornada + " · " : ""}${mObj.rival}` : "Partido", plan, status, notes, updatedAt: new Date().toISOString() };
      const idx = list.findIndex((x) => x.id === eid);
      if (idx >= 0) list[idx] = entry; else list.push(entry);
      if (isSim) {
        S.coachBookPreview.matches = list;
        S.cbForm = null; render();
        return toast("🧪 Evaluación guardada en modo prueba (no toca el cuaderno real de Toni)");
      }
      await setDoc(doc(db, "coachBook", "main"), { matches: list, updatedAt: serverTimestamp() }, { merge: true });
      S.cbForm = null; render();
      return toast("💾 Seguimiento de partido guardado");
    }
    if (kind === "settings") {
      const f = Object.fromEntries(new FormData(form));
      const newCfg = {
        pollWeekday: +f.pollWeekday || 3,
        pollHour: Number.isFinite(+f.pollHour) ? +f.pollHour : 20,
        trainingAuto: !!f.trainingAuto,
        trainingOpenHour: Number.isFinite(+f.trainingOpenHour) ? +f.trainingOpenHour : 21,
        trainingTime: (f.trainingTime || "20:00").trim(),
        trainingDeadlineHour: Number.isFinite(+f.trainingDeadlineHour) ? +f.trainingDeadlineHour : 14,
        trainingPlace: (f.trainingPlace || "").trim(),
        leagueUrl: (f.leagueUrl || "").trim(),
        leagueSync: !!f.leagueSync,
      };
      await setDoc(doc(db, "config", "app"), newCfg, { merge: true });
      Object.assign(S.cfg, newCfg);

      // Recalcular automáticamente el cierre de votación de todos los próximos partidos y entrenos
      const nowMs = Date.now();
      const batch = writeBatch(db);
      let mUpd = 0, tUpd = 0;
      for (const m of S.matches) {
        const md = toDate(m.date);
        if (!md || md.getTime() < nowMs || resultOf(m) || !m.timeKnown) continue;
        const newDl = computeDeadline(md, newCfg);
        if (newDl) {
          batch.update(doc(db, "matches", m.id), { pollDeadline: Timestamp.fromDate(newDl) });
          mUpd++;
        }
      }
      for (const t of S.trainings) {
        const td = toDate(t.date);
        if (!td || td.getTime() < nowMs) continue;
        const [hh, mm] = (newCfg.trainingTime || "20:00").split(":").map((x) => Number(x) || 0);
        const start = new Date(td); start.setHours(hh, mm, 0, 0);
        const dl = new Date(td); dl.setHours(newCfg.trainingDeadlineHour, 0, 0, 0);
        const finalDl = dl > start ? start : dl;
        batch.update(doc(db, "trainings", t.id), {
          date: Timestamp.fromDate(start),
          time: newCfg.trainingTime,
          place: newCfg.trainingPlace,
          pollDeadline: Timestamp.fromDate(finalDl),
        });
        tUpd++;
      }
      if (mUpd || tUpd) await batch.commit();

      // Si hoy ya toca tener abierta la encuesta del entreno (lunes >= hora apertura, martes, o miércoles antes cierre) y no hay ninguno esta semana, abrirla al instante
      let autoOpened = false;
      if (newCfg.trainingAuto) {
        const nowD = new Date();
        const dow = nowD.getDay(); // 1=lun, 2=mar, 3=mié
        const hr = nowD.getHours();
        const shouldOpen = (dow === 1 && hr >= newCfg.trainingOpenHour) || dow === 2 || (dow === 3 && hr < newCfg.trainingDeadlineHour);
        if (shouldOpen) {
          const daysToWed = dow === 3 ? 0 : ((3 - dow + 7) % 7 || 7);
          const wed = new Date(nowD.getFullYear(), nowD.getMonth(), nowD.getDate() + daysToWed);
          const isoWed = `${wed.getFullYear()}-${String(wed.getMonth() + 1).padStart(2, "0")}-${String(wed.getDate()).padStart(2, "0")}`;
          const hasThisWeek = S.trainings.some((t) => {
            const td = toDate(t.date);
            return td && Math.abs(td.getTime() - wed.getTime()) < 4 * 86400000;
          });
          if (!hasThisWeek) {
            const [hh, mm] = (newCfg.trainingTime || "20:00").split(":").map((x) => Number(x) || 0);
            const start = new Date(wed.getFullYear(), wed.getMonth(), wed.getDate(), hh, mm, 0, 0);
            const dlRaw = new Date(wed.getFullYear(), wed.getMonth(), wed.getDate(), newCfg.trainingDeadlineHour, 0, 0, 0);
            const finalDl = dlRaw > start ? start : dlRaw;
            await setDoc(doc(db, "trainings", `t-${isoWed}`), {
              date: Timestamp.fromDate(start),
              time: `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`,
              place: newCfg.trainingPlace || "",
              note: "",
              pollDeadline: Timestamp.fromDate(finalDl),
              votes: {},
              notified: false,
              source: "auto",
            }, { merge: true });
            await setDoc(doc(db, "config", "app"), { lastAutoTraining: isoWed }, { merge: true });
            autoOpened = true;
          }
        }
      }
      const extra = [mUpd ? `${mUpd} ${mUpd === 1 ? "partido" : "partidos"}` : "", tUpd ? `${tUpd} ${tUpd === 1 ? "entreno" : "entrenos"}` : "", autoOpened ? "encuesta de entreno abierta ya" : ""].filter(Boolean).join(" · ");
      toast(extra ? `✅ Ajustes guardados · ${extra} actualizados` : "✅ Ajustes guardados");
    }
    if ($modal.open) $modal.close();
  } catch (err) { toast("Error: " + err.message); }
});

document.addEventListener("change", (e) => {
  if (e.target.matches?.("[data-view-as]")) {
    if (!isRealAdmin()) return;
    const rk = e.target.value;
    S.viewAs = rk && rk !== "admin" ? rk : null;
    S.tab = S.viewAs ? defaultTabForRole(S.viewAs) : "mas";
    window.scrollTo(0, 0);
    return render();
  }
  if (e.target.matches?.("[data-perm-role]")) {
    if (!isAdmin()) return;
    const pid = e.target.dataset.permRole;
    const role = e.target.value;
    const p = S.players.get(pid);
    if (!p) return;
    if (p.role === "admin" && role !== "admin" && [...S.players.values()].filter((x) => x.role === "admin").length <= 1) {
      e.target.value = "admin";
      return toast("Debe quedar al menos un administrador");
    }
    S.permOpen = pid;
    const preset = getAllRoles()[role] || ROLE_PRESETS.player;
    const upd = { role, perms: preset.perms, allowedTabs: preset.tabs };
    if (role === "goalkeeper") upd.position = "Portero";
    updateDoc(doc(db, "players", pid), upd)
      .then(() => toast(`Rol de ${p.name}: ${roleLabel(role)}`))
      .catch((err) => toast("Error: " + err.message));
    return;
  }
  if (e.target.matches?.("[data-role-preset]")) {
    const preset = getAllRoles()[e.target.value];
    if (preset && e.target.form) {
      for (const [k, v] of Object.entries(preset.perms)) {
        const cb = e.target.form.querySelector(`[name="perm_${k}"]`);
        if (cb) cb.checked = !!v;
      }
      for (const [k] of ALL_TABS) {
        const cb = e.target.form.querySelector(`[name="tab_${k}"]`);
        if (cb) cb.checked = preset.tabs.includes(k);
      }
    }
    return;
  }
  if (e.target.matches?.("[data-poster-bg]")) {
    if (!isAdmin()) return;
    const file = e.target.files?.[0];
    if (!file) return;
    const rd = new FileReader();
    rd.onload = () => {
      const st = defaultPosterState(S, sortedPlayers, isStaff);
      st.customBg = rd.result;
      render();
      toast("🖼️ Fondo IA propio cargado en el cartel");
    };
    rd.readAsDataURL(file);
    e.target.value = "";
    return;
  }
  if (e.target.matches?.("[data-poster-post-bg]")) {
    if (!isAdmin()) return;
    const file = e.target.files?.[0];
    if (!file) return;
    const rd = new FileReader();
    rd.onload = () => {
      const st = defaultPosterState(S, sortedPlayers, isStaff);
      st.customPostBg = rd.result;
      render();
      toast("🖼️ Fondo IA Post-Partido cargado");
    };
    rd.readAsDataURL(file);
    e.target.value = "";
    return;
  }
  if (e.target.matches?.("[data-poster-field]")) {
    if (!isAdmin()) return;
    if (e.target.tagName === "SELECT" && !e.target.value) return;
    const st = defaultPosterState(S, sortedPlayers, isStaff);
    st[e.target.dataset.posterField] = e.target.value;
    if (e.target.dataset.punchRes) st.postPunchRes = e.target.dataset.punchRes;
    return render();
  }
  if (e.target.matches?.("[data-fine-player]")) { S.finePlayer = e.target.value; return render(); }
  if (e.target.matches?.("[data-jsel]")) { S.leagueJornada = +e.target.value; return render(); }
  if (e.target.dataset?.upload) { uploadPhotos(e.target.dataset.upload, e.target.files); e.target.value = ""; return; }
  if (e.target.matches?.("[data-fine-type]")) {
    const opt = e.target.selectedOptions[0]; const pr = e.target.form.querySelector('[name="price"]');
    if (opt?.dataset.price && pr) pr.value = opt.dataset.price;
    return;
  }
  const box = e.target.closest?.(".chips[data-max]");
  if (!box || e.target.type !== "checkbox" || !e.target.checked) return;
  const max = +box.dataset.max;
  if (box.querySelectorAll("input:checked").length > max) { e.target.checked = false; toast(`Máximo ${max}`); }
});
document.addEventListener("input", (e) => { if (e.target.name?.startsWith("g_") || e.target.name === "golesGO") updateGoalSum(); });

$modal.addEventListener("click", (e) => { if (e.target === $modal) $modal.close(); });
$modal.addEventListener("close", () => {
  S.openMatch = null;
  if (pendingUpdate) { const u = pendingUpdate; pendingUpdate = null; applyFullUpdate(u); }
});

// Cuenta atrás en vivo cada segundo (sin repintar toda la pantalla)
setInterval(() => {
  document.querySelectorAll("[data-cd]").forEach((el) => {
    const diff = Number(el.dataset.cd) - Date.now();
    if (diff <= 0) return;
    const s = Math.floor(diff / 1000);
    const vals = { d: pad(Math.floor(s / 86400)), h: pad(Math.floor((s % 86400) / 3600)), m: pad(Math.floor((s % 3600) / 60)), s: pad(s % 60) };
    for (const [k, v] of Object.entries(vals)) {
      const b = el.querySelector(`[data-u="${k}"]`);
      if (b && b.textContent !== v) b.textContent = v;
    }
  });
}, 1000);

// Brillo interactivo tipo Apple Card al mover el dedo/ratón sobre las tarjetas hero
document.addEventListener("pointermove", (e) => {
  const card = e.target.closest?.(".glow-card");
  if (!card) return;
  const r = card.getBoundingClientRect();
  card.style.setProperty("--mx", `${((e.clientX - r.left) / r.width) * 100}%`);
  card.style.setProperty("--my", `${((e.clientY - r.top) / r.height) * 100}%`);
}, { passive: true });
