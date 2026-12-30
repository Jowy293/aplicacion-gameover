/**
 * Sincronizador local (Node.js) para Game Over FC -> Firebase Firestore.
 * Lee ligacomarcal.com desde tu conexión local, actualiza clasificación, calendario completo
 * de la liga y partidos de Game Over FC, y envía notificaciones push cuando se publica
 * o cambia la hora de un partido.
 *
 * Uso:
 *   node sync_liga_local.mjs            -> sincroniza con Firebase (necesita scripts/service-account.json)
 *   node sync_liga_local.mjs --dry-run  -> solo lee la web y muestra los datos sin tocar Firebase
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_LEAGUE_URL = "https://ligacomarcal.com/competicion/lc-cuarta-division-26-27-mtizb4nd/clasificacion";
const DEFAULT_APP_URL = "https://jowy293.github.io/aplicacion-gameover/";
const TZ = "Europe/Madrid";

const TEAM_RE = /game\s*over/i;
const DATE_RE = /\b(\d{1,2})[/\-.](\d{1,2})(?:[/\-.](\d{2,4}))?\b/;
const DATE_TXT_RE = /\b(\d{1,2})\s+(?:de\s+)?(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)[a-z]*\.?(?:\s+(?:de\s+)?(\d{4}))?/i;
const TIME_RE = /\b([01]?\d|2[0-3]):([0-5]\d)\b/;
const SCORE_RE = /^\s*(\d{1,2})\s*[-–]\s*(\d{1,2})\s*$/;
const MESES_SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DIAS_ES = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES_ES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

const LOCAL_CRESTS = new Set([
  "atletico-salesiano", "bar-ferrocarril-fs", "birrarreal-fs", "buena-onda-fs-b",
  "cd-santa-rosa-copisan", "colpet-fs", "dkv-brownsea-fs", "fc-racing-alcoy",
  "game-over-fc", "la-cuina-de-jairo", "pd-juan-xxiii-b", "sercomac-fc", "tex-textiles-fs",
]);

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
  "Referer": "https://ligacomarcal.com/",
};

function decodeEntities(s) {
  return String(s || "")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ");
}

function stripTags(html) {
  return decodeEntities(String(html || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
}

function norm(s) {
  return String(s || "")
    .replace(/\./g, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function crestFor(name) {
  const k = norm(name);
  return LOCAL_CRESTS.has(k) ? `crests/${k}.png` : "";
}

function seasonYear(month) {
  return month >= 8 ? 2026 : 2027;
}

/** Crea un Date UTC exacto a partir de una fecha/hora en zona Europe/Madrid (incluye horario de verano/invierno). */
function madridDate(year, month, day, hour = 0, minute = 0) {
  // Estimación inicial en UTC y ajuste exacto según el offset real de Europe/Madrid en ese instante
  const guess = new Date(Date.UTC(year, month - 1, day, hour, minute, 0));
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(guess);
  const get = (t) => Number(parts.find((p) => p.type === t)?.value || 0);
  const asIfUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") === 24 ? 0 : get("hour"), get("minute"), 0);
  const offsetMs = asIfUtc - guess.getTime();
  return new Date(Date.UTC(year, month - 1, day, hour, minute, 0) - offsetMs);
}

function madridParts(date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    weekday: "short", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(date);
  const get = (t) => parts.find((p) => p.type === t)?.value || "";
  const wdMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const h = Number(get("hour"));
  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    hour: h === 24 ? 0 : h,
    minute: Number(get("minute")),
    dow: wdMap[get("weekday")] ?? 0,
  };
}

function human(date, withTime = true) {
  const p = madridParts(date);
  const s = `${DIAS_ES[p.dow]} ${p.day} de ${MESES_ES[p.month - 1]}`;
  if (!withTime) return s;
  return `${s} a las ${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
}

function computeDeadline(matchDate, cfg) {
  const p = madridParts(matchDate);
  const isoDow = (p.dow + 6) % 7; // lunes=0 ... domingo=6
  const targetOffset = Number(cfg.pollWeekday || 3) - 1;
  const mondayUtc = Date.UTC(p.year, p.month - 1, p.day - isoDow);
  const targetDay = new Date(mondayUtc + targetOffset * 86400_000);
  const dl = madridDate(
    targetDay.getUTCFullYear(),
    targetDay.getUTCMonth() + 1,
    targetDay.getUTCDate(),
    Number(cfg.pollHour ?? 20),
    0
  );
  return dl > matchDate ? matchDate : dl;
}

async function fetchHtml(url) {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`HTTP ${res.status} al leer ${url}`);
  return await res.text();
}

// ---------------------------------------------------------------- Clasificación
function parseStandings(html) {
  const start = html.indexOf("Descenso");
  const end = html.indexOf("<footer", start > 0 ? start : 0);
  const sub = start > 0 ? html.slice(start, end > start ? end : undefined) : html;
  const txt = stripTags(sub);
  const re = /\b(\d{1,2})\s+(.{2,55}?)\s+(\d{1,3})\s+Pts\s+PJ\s*(\d+)\s+G\s*(\d+)\s+E\s*(\d+)\s+P\s*(\d+)\s+DG\s*([+\-−]?\d+)((?:\s+[GEP](?=\s|$))*)/gi;
  const teams = [];
  const seen = new Set();
  for (const m of txt.matchAll(re)) {
    const pos = Number(m[1]);
    if (seen.has(pos) || pos > 30) continue;
    seen.add(pos);
    teams.push({
      pos,
      name: m[2].replace(/\s+/g, " ").trim(),
      pts: Number(m[3]),
      pj: Number(m[4]),
      g: Number(m[5]),
      e: Number(m[6]),
      p: Number(m[7]),
      dg: Number(m[8].replace("−", "-")),
      form: m[9].replace(/\s+/g, ""),
    });
  }
  teams.sort((a, b) => a.pos - b.pos);
  return teams;
}

// ---------------------------------------------------------------- Calendario completo
function discoverJornadas(html) {
  const jornadas = [];
  let selected = null;
  const selMatch = html.match(/<select[^>]*aria-label="[^"]*jornada[^"]*"[^>]*>([\s\S]*?)<\/select>/i);
  if (selMatch) {
    for (const opt of selMatch[1].matchAll(/<option[^>]*value="(\d+)"([^>]*)>/gi)) {
      const n = Number(opt[1]);
      jornadas.push(n);
      if (/selected/i.test(opt[2])) selected = n;
    }
  }
  const fg = html.match(/fase=([^&"]+)&(?:amp;)?grupo=([^&"]+)/i);
  const unique = [...new Set(jornadas)].sort((a, b) => a - b);
  return {
    jornadas: unique.length ? unique : [selected || 1],
    selected: selected ?? unique[0] ?? 1,
    fase: fg?.[1] || null,
    grupo: fg?.[2] || null,
  };
}

function parseDateTime(dateStr, timeStr) {
  let y = null, mo = null, d = null;
  if (dateStr) {
    const m = dateStr.match(DATE_RE);
    if (m) {
      d = Number(m[1]);
      mo = Number(m[2]);
      y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : seasonYear(mo);
    } else {
      const mt = dateStr.match(DATE_TXT_RE);
      if (mt) {
        d = Number(mt[1]);
        mo = MESES_SHORT.indexOf(mt[2].toLowerCase().slice(0, 3)) + 1;
        y = mt[3] ? Number(mt[3]) : seasonYear(mo);
      }
    }
  }
  let cleanTime = null;
  let timeKnown = false;
  let hh = 0, mm = 0;
  if (timeStr) {
    const tm = timeStr.match(TIME_RE);
    if (tm && !(tm[1] === "00" && tm[2] === "00")) {
      hh = Number(tm[1]);
      mm = Number(tm[2]);
      cleanTime = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
      if (y && mo && d) timeKnown = true;
    }
  }
  const date = y && mo && d ? madridDate(y, mo, d, hh, mm) : null;
  const dateLabel = y && mo && d ? `${String(d).padStart(2, "0")}/${String(mo).padStart(2, "0")}/${y}` : "";
  return { date, dateLabel, cleanTime, timeKnown };
}

function parseJornadaPage(html, jornadaNum, calUrl) {
  const matches = [];
  const seenUrls = new Set();

  // Localizar los encabezados de polideportivo (📍 ...) y su posición en el HTML
  const venues = [];
  for (const vm of html.matchAll(/<span[^>]*aria-hidden="true"[^>]*>📍<\/span>\s*<span[^>]*>([\s\S]*?)<\/span>/g)) {
    venues.push({ idx: vm.index, name: stripTags(vm[1]) });
  }

  for (const cm of html.matchAll(/<a\b[^>]*class="[^"]*\blc-card\b[^"]*"[^>]*href="(\/partido\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    const href = cm[1];
    if (seenUrls.has(href)) continue;
    seenUrls.add(href);
    const body = cm[2];

    // Polideportivo más cercano anterior a esta tarjeta
    let polideportivo = "";
    for (const v of venues) {
      if (v.idx < cm.index) polideportivo = v.name;
      else break;
    }

    // Equipos y marcador: los 2 <span> de equipo y el div lc-num del marcador
    const teamSpans = [...body.matchAll(/<span[^>]*overflow-wrap:break-word[^>]*>([\s\S]*?)<\/span>/g)].map((x) => stripTags(x[1]));
    if (teamSpans.length < 2) continue;
    const home = teamSpans[0];
    const away = teamSpans[1];

    const scoreMatch = body.match(/<div[^>]*class="[^"]*lc-num[^"]*text-center[^"]*"[^>]*>([\s\S]*?)<\/div>/);
    const scoreTxt = scoreMatch ? stripTags(scoreMatch[1]) : "";
    let golesHome = null, golesAway = null;
    const sm = scoreTxt.match(SCORE_RE);
    if (sm) {
      golesHome = Number(sm[1]);
      golesAway = Number(sm[2]);
    }

    // Fecha y hora del bloque izquierdo
    const fullText = stripTags(body);
    const dateM = fullText.match(DATE_RE) || fullText.match(DATE_TXT_RE);
    const timeM = fullText.match(TIME_RE);
    const { date, dateLabel, cleanTime, timeKnown } = parseDateTime(dateM?.[0] || "", timeM?.[0] || "");

    // Pista / Campo
    let pista = "";
    const pm = fullText.match(/Campo:\s*([^|]+?)(?:\s+(?:Final|Programado|Aplazado|En juego|Suspendido)\b|$)/i);
    if (pm) pista = pm[1].replace(/[·|\-\s]+$/, "").trim();
    const venue = polideportivo && pista && !polideportivo.toLowerCase().includes(pista.toLowerCase())
      ? `${polideportivo} · ${pista}`
      : (polideportivo || pista);

    let status = "Programado";
    for (const st of ["Final", "En juego", "Aplazado", "Suspendido", "Programado"]) {
      if (new RegExp(`\\b${st}\\b`, "i").test(fullText)) {
        status = st;
        break;
      }
    }
    if (golesHome !== null && status === "Programado") status = "Final";

    matches.push({
      jornada: jornadaNum,
      date,
      dateLabel,
      time: cleanTime,
      timeKnown,
      home,
      away,
      golesHome,
      golesAway,
      venue,
      status,
      url: new URL(href, calUrl).href,
      isGameOver: TEAM_RE.test(home) || TEAM_RE.test(away),
    });
  }

  // Equipo que descansa
  let descansa = null;
  const dIdx = html.indexOf(">Descansa<");
  if (dIdx > 0) {
    const slice = html.slice(Math.max(0, dIdx - 1200), dIdx);
    const sp = [...slice.matchAll(/<span[^>]*overflow-wrap:break-word[^>]*>([\s\S]*?)<\/span>/g)];
    if (sp.length) descansa = stripTags(sp[sp.length - 1][1]);
  }

  return { numero: jornadaNum, matches, descansa };
}

// ---------------------------------------------------------------- Pichichi de toda la división (/goleadores)
function parseGoleadores(html) {
  const rows = html.split('data-goleador-fila="true"').slice(1);
  const out = [];
  for (const raw of rows) {
    const seg = raw.slice(0, 2600);
    const nameM = seg.match(/Ver la ficha de\s*(?:<!--\s*-->)?\s*([^<]+)/i);
    const teamM = seg.match(/font-size:13px[^>]*>([\s\S]*?)<\/span>/i);
    const nums = [...seg.matchAll(/class="[^"]*lc-num[^"]*"[^>]*>(\d{1,3})<\/span>/g)].map((x) => Number(x[1]));
    if (!nameM || !teamM || nums.length < 2) continue;
    const pos = nums[0];
    const goals = nums[nums.length - 1];
    const pj = nums.length >= 3 ? nums[nums.length - 2] : null;
    const name = stripTags(nameM[1]);
    const team = stripTags(teamM[1]);
    if (!name || !team) continue;
    out.push({ pos, name, team, pj, goals, isGameOver: TEAM_RE.test(team) });
  }
  return out;
}

function compactActa(acta) {
  if (!acta) return null;
  const pack = (arr) => (arr || [])
    .filter((p) => p.goals > 0 || p.yellows > 0 || p.reds > 0)
    .map((p) => ({
      n: p.name,
      ...(p.goals ? { g: p.goals, m: (p.goalMins || []).filter(Boolean) } : {}),
      ...(p.yellows ? { y: p.yellows } : {}),
      ...(p.reds ? { r: p.reds } : {}),
    }));
  const home = pack(acta.home);
  const away = pack(acta.away);
  return (home.length || away.length) ? { home, away } : null;
}

// ---------------------------------------------------------------- Actas de partido (goles y tarjetas)
function parseActaPage(html, homeName, awayName) {
  const pIdx = html.indexOf("Plantillas");
  if (pIdx < 0) return null;
  const endIdx = html.indexOf("<footer", pIdx);
  const slice = html.slice(pIdx, endIdx > pIdx ? endIdx : undefined);

  // En el bloque móvil cada equipo tiene su <h3> separado por miles de caracteres de botones de jugadores
  const h3s = [...slice.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/g)].map((m) => ({
    idx: m.index,
    text: stripTags(m[1]),
  }));
  const isMatch = (h, target) => {
    const hn = norm(h.text), tn = norm(target);
    return hn && tn && (hn === tn || hn.includes(tn) || tn.includes(hn));
  };

  // Buscar el bloque móvil de cada equipo: un <h3> cuyo segmento hasta el siguiente <h3> contiene `data-eventos`
  let homeBlock = null, awayBlock = null;
  for (let i = 0; i < h3s.length; i++) {
    const start = h3s[i].idx;
    const end = h3s[i + 1]?.idx ?? slice.length;
    const seg = slice.slice(start, end);
    if (!seg.includes("tabular-nums")) continue;
    // Quedarse con el último bloque válido (el móvil por equipo, tras la tabla combinada de escritorio)
    if (isMatch(h3s[i], homeName)) homeBlock = seg;
    else if (isMatch(h3s[i], awayName)) awayBlock = seg;
  }
  if (!homeBlock && !awayBlock) return null;

  const parseBlock = (block) => {
    const out = [];
    if (!block) return out;
    for (const btn of block.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)) {
      const b = btn[1];
      if (!b.includes("tabular-nums")) continue;
      const numM = b.match(/tabular-nums[^>]*>(\d{1,3})<\/span>/);
      const nameM = b.match(/truncate[^>]*>([\s\S]*?)<\/span>/);
      if (!nameM) continue;
      const number = numM ? numM[1].trim() : "";
      const name = stripTags(nameM[1]);

      const extractCol = (col) => {
        const cm = b.match(new RegExp(`data-col="${col}"[^>]*>([\\s\\S]*?)<\\/span>\\s*(?=<span[^>]*data-col=|<\\/span>)`));
        if (!cm) return [];
        const txt = stripTags(cm[1]);
        const mins = [...txt.matchAll(/(\d{1,3})\s*['’]/g)].map((x) => `${x[1]}'`);
        if (mins.length) return mins;
        const icons = txt.match(/⚽|🟨|🟥/g);
        return icons ? icons.map(() => "") : [];
      };

      const goals = extractCol("gol");
      const yellows = extractCol("amarilla");
      const reds = extractCol("roja");
      const suspended = /🚫|sancionad[oa]/i.test(b);
      out.push({
        number,
        name,
        goals: goals.length,
        goalMins: goals,
        yellows: yellows.length,
        reds: reds.length,
        suspended,
      });
    }
    return out;
  };

  return { home: parseBlock(homeBlock), away: parseBlock(awayBlock) };
}

function mapActaToPlayers(teamEntries, playersByNumber, playersList) {
  const goals = {};
  const cards = {};
  const attended = new Set();
  const suspended = new Set();
  for (const e of teamEntries) {
    let pid = e.number ? playersByNumber.get(String(e.number)) : null;
    if (!pid) {
      const en = norm(e.name);
      const found = playersList.find((p) => {
        const pn = norm(p.fullName || p.name);
        return pn && (pn === en || en.includes(pn) || pn.includes(en));
      });
      if (found) pid = found.id;
    }
    if (!pid) continue;
    if (e.suspended) suspended.add(pid);
    else attended.add(pid);
    if (e.goals > 0) goals[pid] = (goals[pid] || 0) + e.goals;
    if (e.yellows > 0 || e.reds > 0) {
      cards[pid] = {
        y: (cards[pid]?.y || 0) + e.yellows,
        r: (cards[pid]?.r || 0) + e.reds,
      };
    }
  }
  return { goals, cards, attended: [...attended], suspended: [...suspended] };
}

function toGoMatch(m) {
  const isHome = TEAM_RE.test(m.home);
  const rival = (isHome ? m.away : m.home).slice(0, 60);
  const res = {
    rival,
    isHome,
    date: m.date,
    timeKnown: m.timeKnown,
    jornada: m.jornada,
    venue: m.venue,
    crest: crestFor(rival),
    matchUrl: m.url,
    status: m.status,
  };
  if (m.golesHome !== null && m.golesAway !== null) {
    res.golesGO = isHome ? m.golesHome : m.golesAway;
    res.golesRival = isHome ? m.golesAway : m.golesHome;
  }
  return res;
}

async function fetchAllLeagueData(leagueUrl) {
  const base = leagueUrl.replace(/\/clasificacion\/?$/, "").replace(/\/$/, "");
  const clasUrl = `${base}/clasificacion`;
  const calUrl = `${base}/calendario`;
  const golUrl = `${base}/goleadores`;

  const clasHtml = await fetchHtml(clasUrl);
  const teams = parseStandings(clasHtml);

  let scorersLeague = [];
  try {
    const golHtml = await fetchHtml(golUrl);
    scorersLeague = parseGoleadores(golHtml);
  } catch (e) {
    console.warn(`  Aviso leyendo goleadores de la liga: ${e.message}`);
  }

  const calHtml = await fetchHtml(calUrl);
  const { jornadas, selected, fase, grupo } = discoverJornadas(calHtml);

  const jornadasData = [];
  const goMatches = [];
  for (const j of jornadas) {
    const jHtml = j === selected
      ? calHtml
      : await fetchHtml(fase && grupo ? `${calUrl}?fase=${fase}&grupo=${grupo}&j=${j}` : `${calUrl}?j=${j}`);
    const jd = parseJornadaPage(jHtml, j, calUrl);
    jornadasData.push(jd);
    for (const m of jd.matches) {
      if (m.isGameOver) goMatches.push(toGoMatch(m));
    }
  }
  return { teams, scorersLeague, jornadasData, selected, goMatches, clasUrl, calUrl, golUrl };
}

// ---------------------------------------------------------------- Firestore + Push
function findExistingDoc(existing, m) {
  const rivalSlug = norm(m.rival);
  if (m.jornada != null) {
    for (const [id, d] of existing) {
      if (d.jornada === m.jornada) return [id, d];
    }
  }
  const cands = [...existing.entries()].filter(([, d]) => norm(d.rival) === rivalSlug);
  if (cands.length === 1) return cands[0];
  if (cands.length > 1) {
    const sameSide = cands.filter(([, d]) => (d.isHome !== false) === m.isHome);
    if (sameSide.length === 1) return sameSide[0];
    if (m.date) {
      const pool = sameSide.length ? sameSide : cands;
      pool.sort((a, b) => {
        const da = a[1].date?.toDate ? a[1].date.toDate() : a[1].date;
        const db = b[1].date?.toDate ? b[1].date.toDate() : b[1].date;
        return Math.abs((da ? da.getTime() : 9e15) - m.date.getTime()) - Math.abs((db ? db.getTime() : 9e15) - m.date.getTime());
      });
      return pool[0];
    }
    return cands[0];
  }
  return [null, null];
}

function newMatchId(m) {
  if (m.date) {
    const p = madridParts(m.date);
    return `m-${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}-${norm(m.rival)}`;
  }
  return `j${String(m.jornada || 0).padStart(2, "0")}-${norm(m.rival)}`;
}

async function sendPushDetailed(db, messaging, title, body, link, only = null, extraData = null) {
  const snap = await db.collection("tokens").get();
  const tokens = [];
  for (const doc of snap.docs) {
    const t = doc.data();
    if (t.token && (!only || only.includes(t.playerId))) tokens.push({ uid: doc.id, token: t.token, playerId: t.playerId || doc.id });
  }
  const results = {};
  if (!tokens.length) {
    console.log("  (no hay móviles con notificaciones activadas)");
    return results;
  }
  const dataPayload = { title, body, link: link || "" };
  if (extraData && typeof extraData === "object") {
    for (const [k, v] of Object.entries(extraData)) {
      if (v !== null && v !== undefined) dataPayload[String(k)] = String(v);
    }
  }
  for (let i = 0; i < tokens.length; i += 500) {
    const chunk = tokens.slice(i, i + 500);
    const resp = await messaging.sendEachForMulticast({
      tokens: chunk.map((c) => c.token),
      webpush: {
        headers: { Urgency: "high", TTL: "86400" },
        data: dataPayload,
        notification: { title, body, icon: "icons/icon-192.png", badge: "icons/icon-96.png" },
        fcmOptions: link ? { link } : undefined,
      },
    });
    for (let k = 0; k < resp.responses.length; k++) {
      const r = resp.responses[k];
      const key = chunk[k].playerId || chunk[k].uid;
      if (r.success) {
        results[key] = "ok";
      } else {
        results[key] = `error: ${r.error?.code || r.error?.message || "unknown"}`;
        if (["messaging/registration-token-not-registered", "messaging/mismatched-credential"].includes(r.error?.code)) {
          await db.collection("tokens").doc(chunk[k].uid).delete().catch(() => {});
        }
      }
    }
  }
  const ok = Object.values(results).filter((v) => v === "ok").length;
  console.log(`  notificación enviada a ${ok}/${tokens.length} móviles`);
  return results;
}

async function sendPush(db, messaging, title, body, link, only = null, extraData = null) {
  const results = await sendPushDetailed(db, messaging, title, body, link, only, extraData);
  return Object.values(results).filter((v) => v === "ok").length;
}

function tabLink(tab) {
  const base = (process.env.APP_URL || DEFAULT_APP_URL).replace(/\/+$/, "");
  return `${base}/?tab=${tab}`;
}

async function processPushQueue(db, messaging) {
  const pendingSnap = await db.collection("pushRequests").where("status", "==", "pending").get();
  if (pendingSnap.empty) return;
  const appUrl = (process.env.APP_URL || DEFAULT_APP_URL).replace(/\/+$/, "");
  for (const snap of pendingSnap.docs) {
    const claimed = await db.runTransaction(async (tx) => {
      const cur = await tx.get(snap.ref);
      if (!cur.exists || cur.data()?.status !== "pending") return false;
      tx.update(snap.ref, { status: "sending" });
      return true;
    }).catch(() => false);
    if (!claimed) continue;
    const r = snap.data();
    const link = `${appUrl}/?ack=${snap.id}`;
    console.log(`🔔 Enviando aviso en cola: ${r.title}`);
    const results = await sendPushDetailed(db, messaging, r.title || "Game Over FC", r.body || "", link);
    const total = Object.keys(results).length;
    const okCount = Object.values(results).filter((v) => v === "ok").length;
    await snap.ref.update({ status: "sent", sentAt: new Date(), results, total, okCount });
  }
}

async function notifyPendingTrainings(db, messaging) {
  const nowDate = new Date();
  const snap = await db.collection("trainings").get();
  for (const docSnap of snap.docs) {
    const t = docSnap.data();
    if (t.notified === true) continue;
    const dl = t.pollDeadline?.toDate ? t.pollDeadline.toDate() : null;
    if (t.suspended || !dl || dl <= nowDate) {
      // Entreno pasado, cerrado o suspendido: marcar como notificado en silencio para no spamear
      if (!t.suspended && dl && dl <= nowDate) {
        await docSnap.ref.update({ notified: true }).catch(() => {});
      }
      continue;
    }
    // Reclamar atómicamente para que sync local y GitHub Actions nunca dupliquen el aviso
    const claimed = await db.runTransaction(async (tx) => {
      const cur = await tx.get(docSnap.ref);
      if (!cur.exists || cur.data()?.notified === true || cur.data()?.suspended) return false;
      tx.update(docSnap.ref, { notified: true, notifiedAt: nowDate });
      return true;
    }).catch(() => false);
    if (!claimed) continue;
    const d = t.date?.toDate ? t.date.toDate() : dl;
    const dp = madridParts(d);
    const np = madridParts(nowDate);
    const sameDay = dp.year === np.year && dp.month === np.month && dp.day === np.day;
    const place = t.place ? ` en ${t.place}` : "";
    const title = sameDay ? "🏃 ¡Encuesta de entreno de hoy abierta!" : "🏃 ¡Encuesta de entreno abierta!";
    const body = `¿Vienes al entreno del ${human(d)}${place}? Vota antes del ${human(dl)}.`;
    console.log(`🔔 Notificando entreno (${docSnap.id}): ${body}`);
    await sendPush(db, messaging, title, body, tabLink("entrenos"), null, { pollKind: "training", pollId: docSnap.id });
  }
}

async function notifyPendingMatches(db, messaging, cfg) {
  const nowDate = new Date();
  const limit = new Date(nowDate.getTime() - 3 * 3600_000);
  const snap = await db.collection("matches").get();
  for (const docSnap of snap.docs) {
    const m = docSnap.data();
    if (m.golesGO != null && m.golesRival != null) continue;
    const d = m.date?.toDate ? m.date.toDate() : null;
    if (d && d < limit) continue;

    let dl = m.pollDeadline?.toDate ? m.pollDeadline.toDate() : null;
    if (m.timeKnown && d) {
      if (!dl) {
        dl = computeDeadline(d, cfg);
        await docSnap.ref.update({ pollDeadline: dl }).catch(() => {});
      }
      const dStamp = d.toISOString();
      const prevMs = m.notifiedFor ? Date.parse(String(m.notifiedFor)) : NaN;
      const sameInstant = Number.isFinite(prevMs) && Math.abs(prevMs - d.getTime()) < 60_000;
      if (sameInstant) continue;

      const claimed = await db.runTransaction(async (tx) => {
        const cur = await tx.get(docSnap.ref);
        if (!cur.exists) return null;
        const cd = cur.data();
        const cPrevMs = cd.notifiedFor ? Date.parse(String(cd.notifiedFor)) : NaN;
        if (Number.isFinite(cPrevMs) && Math.abs(cPrevMs - d.getTime()) < 60_000) return null;
        const isChange = Boolean(cd.notifiedFor);
        tx.update(docSnap.ref, { notified: true, pollNotified: true, notifiedFor: dStamp, pollDeadline: dl });
        return { isChange };
      }).catch(() => null);
      if (!claimed) continue;

      const lugar = m.isHome !== false ? "en casa 🏠" : "fuera 🚌";
      const donde = m.venue ? ` en ${m.venue}` : "";
      const title = claimed.isChange ? "🕘 Cambio de hora del partido" : "⚽ ¡Hora del partido publicada!";
      const body = `Vuestro partido contra ${m.rival} (${lugar}) es el ${human(d)}${donde}. ¡Empezad a apuntaros a la lista antes del ${human(dl)}!`;
      console.log(`🔔 Notificando partido (${docSnap.id}): ${body}`);
      await sendPush(db, messaging, title, body, tabLink("partidos"), null, { pollKind: "match", pollId: docSnap.id });
    } else if (dl && dl > nowDate && !m.pollNotified && !m.notified) {
      // Encuesta de partido abierta a mano aunque todavía no tenga hora exacta
      const claimed = await db.runTransaction(async (tx) => {
        const cur = await tx.get(docSnap.ref);
        if (!cur.exists) return false;
        const cd = cur.data();
        if (cd.pollNotified || cd.notified) return false;
        tx.update(docSnap.ref, { notified: true, pollNotified: true });
        return true;
      }).catch(() => false);
      if (!claimed) continue;

      const lugar = m.isHome !== false ? "en casa 🏠" : "fuera 🚌";
      const fechaTxt = d ? ` el ${human(d, false)}` : "";
      const title = "⚽ ¡Encuesta de partido abierta!";
      const body = `Ya puedes votar si vas contra ${m.rival} (${lugar})${fechaTxt}. Cierra el ${human(dl)}.`;
      console.log(`🔔 Notificando encuesta manual de partido (${docSnap.id}): ${body}`);
      await sendPush(db, messaging, title, body, tabLink("partidos"), null, { pollKind: "match", pollId: docSnap.id });
    }
  }
}

const REM_STEPS = [
  [24, 10 * 3600_000, "voto_24h"],
  [12, 5 * 3600_000, "voto_12h"],
  [6, 3 * 3600_000, "voto_6h"],
  [3, 2 * 3600_000, "voto_3h"],
  [1, 45 * 60_000, "voto_1h"],
  [0.5, 25 * 60_000, "voto_30m"],
];

function pickDueReminder(dl, done) {
  const leftMs = dl.getTime() - Date.now();
  if (leftMs <= 0) return { hours: null, key: null, skipped: {} };
  let hours = null, key = null;
  const skipped = {};
  for (const [h, winMs, k] of REM_STEPS) {
    if (done[k]) continue;
    const tMs = h * 3600_000;
    if (leftMs <= tMs - winMs) skipped[k] = "saltado";
    else if (leftMs <= tMs) { hours = h; key = k; }
  }
  return { hours, key, skipped };
}

async function claimReminder(db, ref, key, skipped = {}) {
  return db.runTransaction(async (tx) => {
    const cur = await tx.get(ref);
    if (!cur.exists) return false;
    const rems = cur.data()?.reminders || {};
    if (rems[key]) return false;
    const upd = { [`reminders.${key}`]: true };
    for (const [sk, sv] of Object.entries(skipped)) {
      if (!rems[sk]) upd[`reminders.${sk}`] = sv;
    }
    tx.update(ref, upd);
    return true;
  }).catch(() => false);
}

async function runReminders(db, messaging) {
  const pSnap = await db.collection("players").get();
  const voters = [];
  for (const d of pSnap.docs) {
    const p = d.data();
    if (!(p.uid || p.email)) continue;
    if (p.position === "Fotógrafo" || ["photographer", "guest"].includes(p.role)) continue;
    if (p.perms?.canVote === false) continue;
    voters.push(d.id);
  }
  const nowDate = new Date();
  const np = madridParts(nowDate);

  // 1) Partidos: SOLO a quien NO ha votado
  const mSnap = await db.collection("matches").get();
  for (const snap of mSnap.docs) {
    const m = snap.data();
    if (m.golesGO != null) continue;
    const dl = m.pollDeadline?.toDate ? m.pollDeadline.toDate() : null;
    if (!dl || dl <= nowDate) continue;
    const done = m.reminders || {};
    const { hours, key, skipped } = pickDueReminder(dl, done);
    if (hours && key) {
      if (!(await claimReminder(db, snap.ref, key, skipped))) continue;
      const voted = new Set(Object.keys(m.votes || {}));
      const susp = new Set(m.suspended || []);
      const missing = voters.filter((pid) => !voted.has(pid) && !susp.has(pid));
      if (!missing.length) continue;
      const rival = m.rival || "el rival";
      let title, body;
      if (hours === 0.5) {
        title = "🚨 ¡Últimos 30 min para votar el partido!";
        body = `¡Corre! Contra ${rival} se cierra en 30 min. Toca ✅ Voy o ❌ No voy aquí abajo.`;
      } else if (hours <= 1) {
        title = "🔥 ¡Última hora para votar el partido!";
        body = `Queda 1 hora y sigues sin responder contra ${rival}. ¡Dale al botón ya!`;
      } else if (hours <= 3) {
        title = "⚠️ Quedan 3 horas · ¿Vas al partido?";
        body = `Aún falta tu voto contra ${rival}. Confirma desde aquí antes del ${human(dl)}.`;
      } else if (hours <= 6) {
        title = "⏳ ¡No seas perro y vota el partido! 😅";
        body = `Quedan 6 horas para votar contra ${rival}. Pulsa ✅ Voy o ❌ No voy aquí mismo.`;
      } else if (hours <= 12) {
        title = "🔔 Aún falta tu voto del partido";
        body = `Todavía no has dicho si vas contra ${rival}. Cierra el ${human(dl)}.`;
      } else {
        title = "⏰ ¿Vas al partido?";
        body = `Aún no has votado si vas contra ${rival}. La votación cierra el ${human(dl)}.`;
      }
      console.log(`🔔 Recordatorio partido (${hours}h) vs ${rival}: ${missing.length} sin votar`);
      await sendPush(db, messaging, title, body, tabLink("partidos"), missing, { pollKind: "match", pollId: snap.id });
    } else if (Object.keys(skipped).length) {
      const upd = {};
      for (const [sk, sv] of Object.entries(skipped)) upd[`reminders.${sk}`] = sv;
      await snap.ref.update(upd).catch(() => {});
    }
  }

  // 2) Entrenos: SOLO a quien NO ha votado
  const tSnap = await db.collection("trainings").get();
  for (const snap of tSnap.docs) {
    const t = snap.data();
    if (t.suspended) continue;
    const dl = t.pollDeadline?.toDate ? t.pollDeadline.toDate() : null;
    if (!dl || dl <= nowDate) continue;
    const d = t.date?.toDate ? t.date.toDate() : dl;
    const dp = madridParts(d);
    const dlp = madridParts(dl);
    const dlHHMM = `${String(dlp.hour).padStart(2, "0")}:${String(dlp.minute).padStart(2, "0")}`;
    const done = t.reminders || {};
    const voted = new Set(Object.keys(t.votes || {}));
    const missing = voters.filter((pid) => !voted.has(pid));
    const notifAt = t.notifiedAt?.toDate ? t.notifiedAt.toDate() : null;
    if (notifAt && (nowDate.getTime() - notifAt.getTime()) < 90 * 60_000 && (dl.getTime() - nowDate.getTime()) > 75 * 60_000) continue;

    const sameDayMorning = dp.year === np.year && dp.month === np.month && dp.day === np.day && np.hour >= 9 && np.hour < 12 && !done.voto_manana;
    if (sameDayMorning) {
      if (await claimReminder(db, snap.ref, "voto_manana")) {
        if (missing.length) {
          console.log(`🔔 Recordatorio entreno (mañana): ${missing.length} sin votar`);
          await sendPush(
            db, messaging,
            "🌅 ¡Vota para el entreno de hoy!",
            `Hoy hay entreno a las ${t.time || "20:00"} y aún no has votado. Toca ✅ Voy o ❌ No voy antes de las ${dlHHMM}.`,
            tabLink("entrenos"), missing, { pollKind: "training", pollId: snap.id }
          );
        }
      }
      continue;
    }

    const { hours, key, skipped } = pickDueReminder(dl, done);
    if (hours && key) {
      if (!(await claimReminder(db, snap.ref, key, skipped))) continue;
      if (!missing.length) continue;
      let title, body;
      if (hours === 0.5) {
        title = "🚨 ¡Últimos 30 min para votar el entreno!";
        body = `¡Corre! Se cierra a las ${dlHHMM}. Toca ✅ Voy o ❌ No voy aquí mismo.`;
      } else if (hours <= 1) {
        title = "🔥 ¡Última hora para el entreno!";
        body = `En 1 hora se cierra la lista (${dlHHMM}) y sigues sin votar. ¡Dale ya!`;
      } else if (hours <= 3) {
        title = "⚠️ Quedan 3 horas · ¿Vienes al entreno?";
        body = `Aún falta tu voto para el entreno (${t.time || "20:00"}). Cierra a las ${dlHHMM}.`;
      } else if (hours <= 6) {
        title = "⏳ ¡No seas perro y vota el entreno! 😅";
        body = `Quedan 6 horas para votar el entreno del ${human(d)}. Pulsa ✅ Voy o ❌ No voy aquí abajo.`;
      } else if (hours <= 12) {
        title = "🔔 Aún falta tu voto del entreno";
        body = `Todavía no has votado el entreno del ${human(d)}. Se cierra el ${human(dl)}.`;
      } else {
        title = "⏰ ¿Vienes al entreno?";
        body = `Aún no has dicho si vienes al entreno del ${human(d)}. Se cierra el ${human(dl)}.`;
      }
      console.log(`🔔 Recordatorio entreno (${hours}h): ${missing.length} sin votar`);
      await sendPush(db, messaging, title, body, tabLink("entrenos"), missing, { pollKind: "training", pollId: snap.id });
    } else if (Object.keys(skipped).length) {
      const upd = {};
      for (const [sk, sv] of Object.entries(skipped)) upd[`reminders.${sk}`] = sv;
      await snap.ref.update(upd).catch(() => {});
    }
  }
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const autoMode = process.argv.includes("--auto");
  const stamp = new Date().toLocaleString("es-ES", { timeZone: TZ });
  if (!autoMode) console.log(`\n[${stamp}] Iniciando sincronización Liga Comarcal...`);

  if (dryRun) {
    const { teams, jornadasData, selected, goMatches } = await fetchAllLeagueData(DEFAULT_LEAGUE_URL);
    console.log(`Clasificación: ${teams.length} equipos`);
    for (const t of teams) {
      console.log(`  ${String(t.pos).padStart(2)}. ${t.name.padEnd(26)} ${String(t.pts).padStart(2)} pts | PJ ${t.pj} | DG ${String(t.dg).padStart(3)} | ${t.form}`);
    }
    console.log(`\nCalendario: ${jornadasData.length} jornadas (actual: J${selected})`);
    for (const jd of jornadasData) {
      console.log(`  J${String(jd.numero).padStart(2, "0")}: ${jd.matches.length} partidos · descansa: ${jd.descansa || "—"}`);
    }
    console.log(`\nPartidos Game Over FC (${goMatches.length}):`);
    for (const m of goMatches) {
      const d = m.date ? (m.timeKnown ? human(m.date) : human(m.date, false) + " (sin hora)") : "sin fecha";
      const sc = m.golesGO != null ? `${m.golesGO}-${m.golesRival}` : "—";
      console.log(`  J${String(m.jornada).padStart(2, "0")} | ${m.isHome ? "vs" : "@"} ${m.rival.padEnd(26)} | ${sc.padEnd(5)} | ${d} | ${m.venue}`);
    }
    return;
  }

  const keyPath = process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(__dirname, "service-account.json");
  if (!fs.existsSync(keyPath)) {
    console.error(`ERROR: No encuentro el archivo de credenciales en:\n  ${keyPath}`);
    console.error("Consulta GUIA_SYNC_LOCAL.md para ver cómo descargarlo desde Firebase.");
    process.exit(1);
  }

  const admin = (await import("firebase-admin")).default;
  const serviceAccount = JSON.parse(fs.readFileSync(keyPath, "utf8"));
  if (!admin.apps.length) {
    admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
  }
  const db = admin.firestore();
  const messaging = admin.messaging();

  const syncReqRef = db.collection("config").doc("sync_request");
  const syncReqSnap = await syncReqRef.get();
  const syncReq = syncReqSnap.exists ? syncReqSnap.data() : null;
  const forced = syncReq?.status === "pending";

  if (autoMode && !forced) {
    // Comprobaciones rápidas cada minuto: avisos en cola, encuestas nuevas (manuales o automáticas) y partidos con encuesta abierta
    const cfgQuickSnap = await db.collection("config").doc("app").get();
    const cfgQuick = {
      pollWeekday: 3, pollHour: 20, leagueUrl: DEFAULT_LEAGUE_URL, leagueSync: true,
      ...(cfgQuickSnap.exists ? cfgQuickSnap.data() : {}),
    };
    await processPushQueue(db, messaging);
    const pNow = madridParts(new Date());
    if (pNow.dow >= 1 && pNow.dow <= 3) {
      await ensureAutoTraining(db, messaging, cfgQuick);
    }
    await notifyPendingTrainings(db, messaging);
    await notifyPendingMatches(db, messaging, cfgQuick);
    await runReminders(db, messaging);
    const clasSnap = await db.collection("config").doc("clasificacion").get();
    const lastUpd = clasSnap.exists && clasSnap.data()?.updatedAt?.toDate ? clasSnap.data().updatedAt.toDate() : null;
    if (lastUpd && (Date.now() - lastUpd.getTime()) < 29 * 60_000) {
      return; // Aún no toca sincronizar la web de la liga (cada 30 min) ni hay petición manual pendiente
    }
  }

  if (autoMode) console.log(`\n[${stamp}] Iniciando sincronización Liga Comarcal${forced ? " (FORZADA DESDE LA APP)" : ""}...`);
  if (forced) {
    await syncReqRef.set({ status: "running", startedAt: new Date() }, { merge: true });
  }

  const cfgSnap = await db.collection("config").doc("app").get();
  const cfg = {
    pollWeekday: 3, pollHour: 20, leagueUrl: DEFAULT_LEAGUE_URL, leagueSync: true,
    ...(cfgSnap.exists ? cfgSnap.data() : {}),
  };
  if (cfg.leagueSync === false && !forced) {
    console.log("Sincronización desactivada en Admin -> Ajustes (leagueSync = false).");
    return;
  }

  try {

  const { teams, scorersLeague, jornadasData, selected, goMatches, clasUrl, calUrl, golUrl } = await fetchAllLeagueData(cfg.leagueUrl || DEFAULT_LEAGUE_URL);

  if (teams.length) {
    // Calcular GF y GC exactos desde todos los partidos jugados del calendario de la liga
    const goalsMap = new Map();
    for (const jd of jornadasData || []) {
      for (const m of jd.matches || []) {
        if (m.golesHome == null || m.golesAway == null) continue;
        const hk = norm(m.home), ak = norm(m.away);
        if (!goalsMap.has(hk)) goalsMap.set(hk, { gf: 0, gc: 0 });
        if (!goalsMap.has(ak)) goalsMap.set(ak, { gf: 0, gc: 0 });
        goalsMap.get(hk).gf += Number(m.golesHome);
        goalsMap.get(hk).gc += Number(m.golesAway);
        goalsMap.get(ak).gf += Number(m.golesAway);
        goalsMap.get(ak).gc += Number(m.golesHome);
      }
    }
    for (const t of teams) {
      const g = goalsMap.get(norm(t.name));
      if (g) { t.gf = g.gf; t.gc = g.gc; }
    }
    await db.collection("config").doc("clasificacion").set({
      teams, url: clasUrl, updatedAt: new Date(), source: "liga",
    });
    console.log(`✔ Clasificación actualizada: ${teams.length} equipos (con GF/GC)`);
  }

  if (scorersLeague.length) {
    // Guardar top 60 + cualquier jugador de Game Over FC que esté más abajo
    const top = scorersLeague.filter((s, idx) => idx < 60 || s.isGameOver);
    await db.collection("config").doc("goleadores_liga").set({
      scorers: top, url: golUrl, updatedAt: new Date(), source: "liga",
    });
    console.log(`✔ Pichichi de la liga actualizado: ${top.length} goleadores`);
  }

  if (jornadasData.length) {
    // Reutilizar actas ya guardadas de partidos finalizados para no descargar 40 páginas cada 30 min
    const prevCalSnap = await db.collection("config").doc("calendario_liga").get();
    const prevActas = new Map();
    if (prevCalSnap.exists) {
      for (const pj of prevCalSnap.data()?.jornadas || []) {
        for (const pm of pj.matches || []) {
          if (pm.url && pm.acta) prevActas.set(pm.url, pm.acta);
        }
      }
    }

    // Descargar actas faltantes de partidos finalizados de toda la liga en lotes de 6
    const needActa = [];
    for (const jd of jornadasData) {
      for (const m of jd.matches) {
        if (m.golesHome != null && m.golesAway != null && m.url) {
          if (prevActas.has(m.url)) m.acta = prevActas.get(m.url);
          else needActa.push(m);
        }
      }
    }
    for (let i = 0; i < needActa.length; i += 6) {
      await Promise.all(needActa.slice(i, i + 6).map(async (m) => {
        try {
          const aHtml = await fetchHtml(m.url);
          m.acta = compactActa(parseActaPage(aHtml, m.home, m.away));
        } catch (_) {}
      }));
    }

    const serialized = jornadasData.map((jd) => ({
      numero: jd.numero,
      descansa: jd.descansa,
      matches: jd.matches.map((m) => ({
        date: m.date ? m.date.toISOString() : null,
        dateLabel: m.dateLabel,
        time: m.time,
        timeKnown: m.timeKnown,
        home: m.home,
        away: m.away,
        golesHome: m.golesHome,
        golesAway: m.golesAway,
        venue: m.venue,
        status: m.status,
        url: m.url,
        isGameOver: m.isGameOver,
        ...(m.acta ? { acta: m.acta } : {}),
      })),
    }));
    await db.collection("config").doc("calendario_liga").set({
      jornadas: serialized,
      currentJornada: selected,
      totalJornadas: serialized.length,
      url: calUrl,
      updatedAt: new Date(),
    });
    const total = serialized.reduce((a, j) => a + j.matches.length, 0);
    const withActa = serialized.reduce((a, j) => a + j.matches.filter((x) => x.acta).length, 0);
    console.log(`✔ Calendario de toda la liga actualizado: ${serialized.length} jornadas · ${total} partidos · ${withActa} con acta`);
  }

  // Cargar plantilla para mapear goles y tarjetas de las actas por dorsal
  const playersSnap = await db.collection("players").get();
  const playersList = playersSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const playersByNumber = new Map();
  for (const p of playersList) {
    if (p.number != null && String(p.number).trim()) {
      playersByNumber.set(String(p.number).trim(), p.id);
    }
  }

  // Upsert de partidos de Game Over FC (+ actas de goles/tarjetas y sancionados en próximos partidos)
  const existingSnap = await db.collection("matches").get();
  const existing = new Map(existingSnap.docs.map((d) => [d.id, d.data()]));
  let changed = 0;
  let actasSynced = 0;
  const upcomingSuspByPlayer = new Map(); // pid -> [jornada, ...]
  const upcomingMatchesSorted = goMatches.filter((x) => x.golesGO == null).sort((a, b) => (a.jornada || 99) - (b.jornada || 99));

  for (const m of goMatches) {
    const [docId, old] = findExistingDoc(existing, m);
    const ref = db.collection("matches").doc(docId || newMatchId(m));

    // Leer acta oficial (partidos jugados: goles/tarjetas/convocados; próximos partidos: sancionados 🚫)
    let actaGoals = null;
    let actaCards = null;
    let actaPlayers = null;
    let suspendedList = null;
    if (m.matchUrl) {
      try {
        const actaHtml = await fetchHtml(m.matchUrl);
        const homeName = m.isHome ? "Game Over FC" : m.rival;
        const awayName = m.isHome ? m.rival : "Game Over FC";
        const acta = parseActaPage(actaHtml, homeName, awayName);
        if (acta) {
          const goEntries = m.isHome ? acta.home : acta.away;
          if (goEntries.length) {
            const mapped = mapActaToPlayers(goEntries, playersByNumber, playersList);
            if (m.golesGO != null && m.golesRival != null) {
              actaGoals = mapped.goals;
              actaCards = mapped.cards;
              if (mapped.attended.length) actaPlayers = mapped.attended;
              actasSynced++;
            } else {
              suspendedList = mapped.suspended;
              for (const pid of mapped.suspended) {
                if (!upcomingSuspByPlayer.has(pid)) upcomingSuspByPlayer.set(pid, []);
                if (m.jornada) upcomingSuspByPlayer.get(pid).push(m.jornada);
              }
            }
          }
        }
      } catch (e) {
        console.warn(`  Aviso leyendo acta J${m.jornada}: ${e.message}`);
      }
    }

    if (old && old.manual && old.source !== "calendario") {
      const extra = {};
      if (m.jornada && !old.jornada) extra.jornada = m.jornada;
      if (m.matchUrl && !old.matchUrl) extra.matchUrl = m.matchUrl;
      if (actaGoals && !Object.keys(old.goals || {}).length) extra.goals = actaGoals;
      if (actaCards && !Object.keys(old.cards || {}).length) extra.cards = actaCards;
      if (actaPlayers && !(old.actaPlayers || []).length) extra.actaPlayers = actaPlayers;
      if (suspendedList !== null) extra.suspended = suspendedList;
      if (Object.keys(extra).length) { await ref.update(extra); changed++; }
      continue;
    }

    const data = {};
    for (const [k, v] of Object.entries(m)) {
      if (v !== null && v !== undefined && v !== "") data[k] = v;
    }
    data.source = "liga";
    data.manual = false;
    if (old?.crest && !data.crest) delete data.crest;
    if (actaGoals) data.goals = actaGoals;
    if (actaCards) data.cards = actaCards;
    if (actaPlayers) {
      data.actaPlayers = actaPlayers;
      // Si es un partido ya jugado sin votos de asistencia (p. ej. jornadas previas a la app), rellenar desde el acta oficial
      if (!Object.keys(old?.votes || {}).length) {
        const actaSet = new Set(actaPlayers);
        const filledVotes = {};
        for (const pid of actaPlayers) filledVotes[pid] = "si";
        for (const p of playersList) {
          if (/^\d+$/.test(String(p.number || "").trim()) && !actaSet.has(p.id)) {
            filledVotes[p.id] = "no";
          }
        }
        data.votes = filledVotes;
      }
    }
    if (suspendedList !== null) data.suspended = suspendedList;

    const oldDate = old?.date?.toDate ? old.date.toDate() : (old?.date || null);
    const dateChanged = Boolean(old && oldDate?.getTime() !== m.date?.getTime());
    if (m.date && m.timeKnown && (dateChanged || !old?.pollDeadline)) {
      data.pollDeadline = computeDeadline(m.date, cfg);
    }

    if (!old) {
      if (!data.votes) data.votes = {};
      data.notified = false;
      await ref.set(data);
      existing.set(ref.id, data);
      changed++;
    } else {
      const diff = {};
      for (const [k, v] of Object.entries(data)) {
        const ov = old[k]?.toDate ? old[k].toDate() : old[k];
        if (v instanceof Date && ov instanceof Date) {
          if (v.getTime() !== ov.getTime()) diff[k] = v;
        } else if (typeof v === "object" && v !== null) {
          if (JSON.stringify(ov ?? null) !== JSON.stringify(v)) diff[k] = v;
        } else if (ov !== v) {
          diff[k] = v;
        }
      }
      if (Object.keys(diff).length) {
        await ref.update(diff);
        Object.assign(old, diff);
        changed++;
      }
    }
  }
  console.log(`✔ Partidos Game Over FC: ${goMatches.length} leídos · ${actasSynced} actas · ${changed} actualizados`);

  // Actualizar sanciones activas en cada jugador y avisar por push si hay sanción nueva
  for (const p of playersList) {
    const js = (upcomingSuspByPlayer.get(p.id) || []).sort((a, b) => a - b);
    const count = js.length;
    const prevCount = Number(p.suspendedMatches || 0);
    const prevJs = JSON.stringify(p.suspendedJornadas || []);
    const nextReturn = count
      ? upcomingMatchesSorted.find((um) => !js.includes(um.jornada))?.date || null
      : null;

    if (count !== prevCount || JSON.stringify(js) !== prevJs) {
      await db.collection("players").doc(p.id).update({
        suspendedMatches: count,
        suspendedJornadas: js,
        returnMatchDate: nextReturn,
      });
      if (count > 0 && count > prevCount) {
        const jTxt = js.map((j) => `J${j}`).join(", ");
        const title = "🟥 Sanción publicada por la federación";
        const body = `Te quedan ${count} ${count === 1 ? "partido" : "partidos"} de suspensión (${jTxt}). No podrás votar asistencia en esos partidos.`;
        console.log(`🔔 Notificando sanción a ${p.name}: ${body}`);
        await sendPush(db, messaging, title, body, process.env.APP_URL || DEFAULT_APP_URL, [p.id]);
      } else if (count > 0) {
        console.log(`✔ Sanción actualizada para ${p.name}: ${count} partido(s) (${js.join(", ")})`);
      }
    }
  }

  // Notificaciones push: cola de avisos, partidos (hora publicada/cambiada o encuesta manual) y entrenos
  await processPushQueue(db, messaging);
  await notifyPendingMatches(db, messaging, cfg);

  // Push automático al terminar un partido (solo partidos terminados en las últimas 48h para no avisar de antiguos)
  const recentCutoff = new Date(Date.now() - 48 * 3600_000);
  const allSnap = await db.collection("matches").get();
  for (const snap of allSnap.docs) {
    const m = snap.data();
    if (m.golesGO == null || m.golesRival == null || m.resultNotified) continue;
    const d = m.date?.toDate ? m.date.toDate() : null;
    if (d && d >= recentCutoff) {
      const scoreLine = m.isHome !== false
        ? `Game Over FC ${m.golesGO}-${m.golesRival} ${m.rival}`
        : `${m.rival} ${m.golesRival}-${m.golesGO} Game Over FC`;
      const title = `🏁 Final: ${scoreLine}`;
      const body = "¡Entra a valorar a tus compañeros y mira tu boleto de Over 365!";
      console.log(`🔔 Notificando resultado final: ${title}`);
      await sendPush(db, messaging, title, body, process.env.APP_URL || DEFAULT_APP_URL);
    }
    await snap.ref.update({ resultNotified: true });
  }

  // Encuesta automática del entreno (lunes >= hora apertura) + notificación de entrenos creados a mano + recordatorios a rezagados
  await ensureAutoTraining(db, messaging, cfg);
  await notifyPendingTrainings(db, messaging);
  await runReminders(db, messaging);
  // Aviso push automático cuando sale el Quinteto Oficial de la Semana (lunes 14:00)
  await notifyPublishedTotw(db, messaging);
  const summary = `${teams.length} equipos · ${goMatches.length} partidos · ${actasSynced} actas · ${changed} cambios`;
  await syncReqRef.set({
    status: "done",
    finishedAt: new Date(),
    summary,
    trigger: forced ? "manual" : (autoMode ? "auto" : "local"),
    error: null,
  }, { merge: true });
  rotateSyncLog();
  console.log("Sincronización completada.");
  } catch (err) {
    await syncReqRef.set({
      status: "error",
      finishedAt: new Date(),
      error: String(err?.message || err),
    }, { merge: true }).catch(() => {});
    throw err;
  }
}

function rotateSyncLog() {
  try {
    const logPath = path.join(__dirname, "sync.log");
    if (!fs.existsSync(logPath)) return;
    const lines = fs.readFileSync(logPath, "utf8").split(/\r?\n/);
    if (lines.length > 500) {
      fs.writeFileSync(logPath, lines.slice(-500).join("\n"), "utf8");
    }
  } catch (_) {}
}

async function ensureAutoTraining(db, messaging, cfg) {
  if (cfg.trainingAuto === false) return;
  const nowDate = new Date();
  const p = madridParts(nowDate);
  const openHour = Number(cfg.trainingOpenHour ?? 21);
  const dlHour = Number(cfg.trainingDeadlineHour ?? 14);
  // Lunes (dow=1) a partir de las 21:00, martes (dow=2) completo, o miércoles (dow=3) antes del cierre
  const isMondayOpen = p.dow === 1 && p.hour >= openHour;
  const isTuesdayCatchup = p.dow === 2;
  const isWednesdayCatchup = p.dow === 3 && p.hour < dlHour;
  if (!isMondayOpen && !isTuesdayCatchup && !isWednesdayCatchup) return;

  const daysUntilWed = p.dow === 3 ? 0 : ((3 - p.dow + 7) % 7 || 7);
  const wedUtc = new Date(Date.UTC(p.year, p.month - 1, p.day + daysUntilWed));
  const wy = wedUtc.getUTCFullYear();
  const wm = wedUtc.getUTCMonth() + 1;
  const wd = wedUtc.getUTCDate();
  const isoDay = `${wy}-${String(wm).padStart(2, "0")}-${String(wd).padStart(2, "0")}`;

  const ref = db.collection("trainings").doc(`t-${isoDay}`);
  if ((await ref.get()).exists) return;
  if (cfg.lastAutoTraining === isoDay) return;
  // Protección misma semana: si el admin ya creó un entreno manualmente esta semana (±3 días), no duplicar
  const allT = await db.collection("trainings").get();
  for (const td of allT.docs) {
    const dt = td.data()?.date?.toDate ? td.data().date.toDate() : null;
    if (dt && Math.abs(dt.getTime() - wedUtc.getTime()) < 4 * 86400000) return;
  }

  const [hh, mm] = String(cfg.trainingTime || "20:00").split(":").map((x) => Number(x) || 0);
  const start = madridDate(wy, wm, wd, hh, mm);
  const dlRaw = madridDate(wy, wm, wd, dlHour, 0);
  const deadline = dlRaw > start ? start : dlRaw;

  await ref.set({
    date: start,
    time: `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`,
    place: cfg.trainingPlace || "",
    note: "",
    pollDeadline: deadline,
    votes: {},
    notified: true,
    source: "auto",
  });
  await db.collection("config").doc("app").set({ lastAutoTraining: isoDay }, { merge: true });
  const title = p.dow === 3 ? "🏃 Entreno de hoy" : "🏃 ¡Encuesta de entreno abierta!";
  const body = `¿Vienes al entreno del ${human(start)}? Vota antes de las ${String(dlHour).padStart(2, "0")}:00 del ${human(deadline, false)}.`;
  console.log(`✔ Encuesta de entreno creada: ${body}`);
  await sendPush(db, messaging, title, body, tabLink("entrenos"), null, { pollKind: "training", pollId: `t-${isoDay}` });
}

async function notifyPublishedTotw(db, messaging) {
  const now = new Date();
  const snap = await db.collection("matches").get();
  for (const docSnap of snap.docs) {
    const m = docSnap.data();
    if (m.golesGO == null || m.golesRival == null || m.totwNotified) continue;
    const d = m.date?.toDate ? m.date.toDate() : null;
    if (!d) continue;
    const mp = madridParts(d);
    const addDays = mp.dow === 5 ? 3 : mp.dow === 6 ? 2 : 1; // vie/sáb/dom -> lunes 14:00
    const relUtc = new Date(Date.UTC(mp.year, mp.month - 1, mp.day + addDays));
    const release = madridDate(relUtc.getUTCFullYear(), relUtc.getUTCMonth() + 1, relUtc.getUTCDate(), 14, 0);
    if (now < release) continue;
    const ageMs = now.getTime() - release.getTime();
    if (ageMs < 4 * 86400000) {
      const mm = mp.month, dd = mp.day;
      const isXmas = (mm === 12 && dd >= 8) || (mm === 1 && dd <= 8);
      const isHall = (mm === 10 && dd >= 20) || (mm === 11 && dd <= 5);
      const isEast = (mm === 3 && dd >= 20) || (mm === 4 && dd <= 25);
      const evLabel = isXmas ? "🎄 Especial Navidad" : isHall ? "🎃 Especial Halloween" : isEast ? "🐣 Especial Pascua" : "⭐ TOTW";
      const jTxt = m.jornada ? `J${m.jornada}` : "esta jornada";
      const title = `${evLabel} · ¡Ya está el Quinteto Oficial (${jTxt})!`;
      const body = "Valoraciones cerradas. Entra a Clasif. → Equipo Semana para ver el 5 Ideal, el MVP 👑 y las cartas FIFA.";
      console.log(`⭐ Notificando Quinteto Oficial: ${title}`);
      await sendPush(db, messaging, title, body, process.env.APP_URL || DEFAULT_APP_URL);
    }
    await docSnap.ref.update({ totwNotified: true });
  }
}

main().catch((err) => {
  console.error("ERROR:", err);
  process.exit(1);
});
