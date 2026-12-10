// =====================================================================
//  PIZARRA TÁCTICA DE FÚTBOL SALA · Game Over FC
//  Campo oficial interactivo, fichas arrastrables, balón, rivales,
//  flechas, desmarques, círculos, lápiz, formaciones y jugadas guardadas.
// =====================================================================
import { esc } from "./utils.js";

const COLORS = [
  ["#f0b323", "Oro"],
  ["#28e07f", "Verde"],
  ["#ff4d6d", "Rojo"],
  ["#ffffff", "Blanco"],
  ["#38bdf8", "Azul"],
];

const FORMATIONS = {
  rombo: {
    label: "1-2-1 Rombo",
    pts: [[300, 795], [300, 620], [140, 470], [460, 470], [300, 290]],
    ball: [300, 560],
  },
  cuadrado: {
    label: "2-2 Cuadrado",
    pts: [[300, 795], [175, 600], [425, 600], [185, 340], [415, 340]],
    ball: [230, 560],
  },
  tresUno: {
    label: "3-1 Pívot",
    pts: [[300, 795], [300, 620], [120, 470], [480, 470], [300, 220]],
    ball: [300, 565],
  },
  cuatroCero: {
    label: "4-0 Rotación",
    pts: [[300, 795], [110, 520], [235, 550], [365, 550], [490, 520]],
    ball: [255, 515],
  },
  porteroJug: {
    label: "5v4 Portero-Jug.",
    pts: [[300, 470], [105, 340], [495, 340], [170, 175], [430, 175]],
    ball: [300, 425],
  },
  corner: {
    label: "Córner",
    pts: [[300, 720], [565, 42], [415, 195], [225, 185], [310, 320]],
    ball: [555, 52],
  },
};

const RIVAL_DEFAULT = [
  { id: "r1", label: "R1", x: 300, y: 105 },
  { id: "r2", label: "R2", x: 300, y: 265 },
  { id: "r3", label: "R3", x: 165, y: 360 },
  { id: "r4", label: "R4", x: 435, y: 360 },
  { id: "r5", label: "R5", x: 300, y: 455 },
];

export function ensureTacticsState(S, sortedPlayers, isStaff) {
  if (S.tacticsBoard) return S.tacticsBoard;
  const fieldPlayers = sortedPlayers().filter((p) => !isStaff(p));
  const gk = fieldPlayers.find((p) => p.position === "Portero" || p.role === "goalkeeper" || ["sinuhe-11", "llorens-19"].includes(p.id)) || fieldPlayers[0];
  const rest = fieldPlayers.filter((p) => p.id !== gk?.id);
  const starters = [gk, ...rest.slice(0, 4)].filter(Boolean);
  const f = FORMATIONS.rombo;
  const tokens = {};
  starters.forEach((p, i) => {
    const [x, y] = f.pts[i] || [300, 450];
    tokens[p.id] = { x, y };
  });
  S.tacticsBoard = {
    tool: "move",      // move | arrow | dashed | circle | pen
    color: "#f0b323",
    tokens,            // { [pid]: { x, y } }
    rivals: RIVAL_DEFAULT.map((r) => ({ ...r })),
    showRivals: true,
    ball: { x: f.ball[0], y: f.ball[1] },
    shapes: [],        // [{ type, color, x1, y1, x2, y2, pts }]
    playName: "",
    activePlayId: null,
  };
  return S.tacticsBoard;
}

export function applyFormation(tb, key, sortedPlayers, isStaff) {
  const f = FORMATIONS[key];
  if (!f) return;
  const onCourt = Object.keys(tb.tokens);
  const fieldPlayers = sortedPlayers().filter((p) => !isStaff(p));
  const gk = fieldPlayers.find((p) => p.position === "Portero" || p.role === "goalkeeper" || ["sinuhe-11", "llorens-19"].includes(p.id)) || fieldPlayers[0];
  let five = onCourt.slice(0, 5);
  if (five.length < 5) {
    const add = [gk, ...fieldPlayers].filter((p) => p && !five.includes(p.id)).map((p) => p.id);
    five = [...five, ...add].slice(0, 5);
  }
  // Poner al portero en índice 0 si está en pista
  if (gk && five.includes(gk.id) && five[0] !== gk.id) {
    five = [gk.id, ...five.filter((id) => id !== gk.id)];
  }
  const next = {};
  five.forEach((pid, i) => {
    const [x, y] = f.pts[i] || [300, 450];
    next[pid] = { x, y };
  });
  tb.tokens = next;
  tb.ball = { x: f.ball[0], y: f.ball[1] };
}

function shapeSvg(s, idx) {
  const c = s.color || "#f0b323";
  if (s.type === "arrow" || s.type === "dashed") {
    const dash = s.type === "dashed" ? `stroke-dasharray="14 10"` : "";
    const mid = `arr-${c.replace("#", "")}`;
    return `<line x1="${s.x1}" y1="${s.y1}" x2="${s.x2}" y2="${s.y2}" stroke="${c}" stroke-width="6" stroke-linecap="round" ${dash} marker-end="url(#${mid})" data-shape="${idx}"/>`;
  }
  if (s.type === "circle") {
    const r = Math.max(12, Math.hypot((s.x2 || s.x1) - s.x1, (s.y2 || s.y1) - s.y1));
    return `<circle cx="${s.x1}" cy="${s.y1}" r="${r.toFixed(1)}" fill="${c}" fill-opacity="0.14" stroke="${c}" stroke-width="5" stroke-dasharray="10 6" data-shape="${idx}"/>`;
  }
  if (s.type === "pen" && Array.isArray(s.pts) && s.pts.length > 1) {
    const d = s.pts.map((pt, i) => `${i === 0 ? "M" : "L"}${pt[0].toFixed(1)} ${pt[1].toFixed(1)}`).join(" ");
    return `<path d="${d}" fill="none" stroke="${c}" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round" data-shape="${idx}"/>`;
  }
  return "";
}

function courtSvg(ctx, tb) {
  const { S } = ctx;
  const markers = COLORS.map(([hex]) => {
    const id = `arr-${hex.replace("#", "")}`;
    return `<marker id="${id}" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
      <path d="M1,1.5 L11,6 L1,10.5 L3.2,6 z" fill="${hex}"/>
    </marker>`;
  }).join("");

  const playersSvg = Object.entries(tb.tokens).map(([pid, pos]) => {
    const p = S.players.get(pid);
    if (!p) return "";
    const isGK = p.position === "Portero" || p.role === "goalkeeper" || ["sinuhe-11", "llorens-19"].includes(pid);
    const fill = isGK ? "#f7f5f2" : "#151518";
    const stroke = "#e6196b";
    const txtColor = isGK ? "#111114" : "#ffffff";
    const num = esc(p.number || "");
    const nm = esc((p.name || "").slice(0, 9));
    return `<g class="tac-token" data-tok="p:${esc(pid)}" transform="translate(${pos.x},${pos.y})">
      <circle r="27" fill="rgba(0,0,0,0.42)" cy="4"/>
      <circle r="25" fill="${fill}" stroke="${stroke}" stroke-width="3.5"/>
      <text y="6" text-anchor="middle" fill="${txtColor}" font-family="'Bebas Neue',sans-serif" font-size="24" letter-spacing="0.5">${num}</text>
      <rect x="-36" y="24" width="72" height="17" rx="6" fill="rgba(7,14,11,0.85)" stroke="rgba(255,255,255,0.16)" stroke-width="1"/>
      <text y="36" text-anchor="middle" fill="#eef6f0" font-family="'Inter',sans-serif" font-size="10.5" font-weight="800">${nm}</text>
    </g>`;
  }).join("");

  const rivalsSvg = tb.showRivals ? tb.rivals.map((r) => `
    <g class="tac-token" data-tok="r:${esc(r.id)}" transform="translate(${r.x},${r.y})">
      <circle r="24" fill="rgba(0,0,0,0.4)" cy="4"/>
      <circle r="22" fill="#232c36" stroke="#ff5c77" stroke-width="3.2"/>
      <text y="6" text-anchor="middle" fill="#ffd6de" font-family="'Bebas Neue',sans-serif" font-size="21">${esc(r.label)}</text>
    </g>`).join("") : "";

  const ballSvg = `<g class="tac-token tac-ball" data-tok="ball" transform="translate(${tb.ball.x},${tb.ball.y})">
    <circle r="19" fill="rgba(0,0,0,0.45)" cy="3"/>
    <circle r="17" fill="#ffffff" stroke="#11181c" stroke-width="2.5"/>
    <polygon points="0,-8 7,-2 4,6 -4,6 -7,-2" fill="#141c21"/>
    <line x1="0" y1="-8" x2="0" y2="-16" stroke="#141c21" stroke-width="1.8"/>
    <line x1="7" y1="-2" x2="15" y2="-5" stroke="#141c21" stroke-width="1.8"/>
    <line x1="4" y1="6" x2="10" y2="14" stroke="#141c21" stroke-width="1.8"/>
    <line x1="-4" y1="6" x2="-10" y2="14" stroke="#141c21" stroke-width="1.8"/>
    <line x1="-7" y1="-2" x2="-15" y2="-5" stroke="#141c21" stroke-width="1.8"/>
  </g>`;

  return `<svg id="tacticsSvg" class="tac-svg tool-${tb.tool}" viewBox="0 0 600 900" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="courtBg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#0f4730"/>
        <stop offset="50%" stop-color="#13593c"/>
        <stop offset="100%" stop-color="#0f4730"/>
      </linearGradient>
      <pattern id="courtStripes" width="600" height="90" patternUnits="userSpaceOnUse">
        <rect width="600" height="45" fill="rgba(255,255,255,0.025)"/>
      </pattern>
      ${markers}
    </defs>
    <!-- Pista de fútbol sala -->
    <rect width="600" height="900" rx="18" fill="url(#courtBg)"/>
    <rect width="600" height="900" rx="18" fill="url(#courtStripes)"/>
    <!-- Líneas oficiales -->
    <g fill="none" stroke="rgba(235,250,242,0.72)" stroke-width="3.2">
      <rect x="28" y="34" width="544" height="832" rx="4"/>
      <line x1="28" y1="450" x2="572" y2="450"/>
      <circle cx="300" cy="450" r="78"/>
      <circle cx="300" cy="450" r="5" fill="rgba(235,250,242,0.85)"/>
      <!-- Área superior (rival) -->
      <path d="M165,34 A135,128 0 0 0 435,34"/>
      <circle cx="300" cy="142" r="4" fill="rgba(235,250,242,0.85)"/>
      <circle cx="300" cy="215" r="4" fill="rgba(235,250,242,0.85)"/>
      <!-- Portería superior -->
      <rect x="246" y="14" width="108" height="20" fill="rgba(255,255,255,0.08)" stroke="#f0b323" stroke-width="3"/>
      <!-- Área inferior (Game Over FC) -->
      <path d="M165,866 A135,128 0 0 1 435,866"/>
      <circle cx="300" cy="758" r="4" fill="rgba(235,250,242,0.85)"/>
      <circle cx="300" cy="685" r="4" fill="rgba(235,250,242,0.85)"/>
      <!-- Portería inferior -->
      <rect x="246" y="866" width="108" height="20" fill="rgba(255,255,255,0.08)" stroke="#28e07f" stroke-width="3"/>
      <!-- Córners -->
      <path d="M28,54 A20,20 0 0 0 48,34"/>
      <path d="M552,34 A20,20 0 0 0 572,54"/>
      <path d="M28,846 A20,20 0 0 1 48,866"/>
      <path d="M552,866 A20,20 0 0 1 572,846"/>
    </g>
    <!-- Marca de agua club -->
    <text x="300" y="458" text-anchor="middle" fill="rgba(255,255,255,0.07)" font-family="'Bebas Neue',sans-serif" font-size="44" letter-spacing="4">GAME OVER FC</text>
    <!-- Capa de dibujos tácticos -->
    <g id="tacShapes">${tb.shapes.map(shapeSvg).join("")}</g>
    <g id="tacPreview"></g>
    <!-- Fichas y balón -->
    <g id="tacTokens">${rivalsSvg}${playersSvg}${ballSvg}</g>
  </svg>`;
}

export function renderTacticsView(ctx) {
  const { S, sortedPlayers, isStaff, canEdit } = ctx;
  const tb = ensureTacticsState(S, sortedPlayers, isStaff);
  const fieldPlayers = sortedPlayers().filter((p) => !isStaff(p));
  const saved = Array.isArray(S.tacticsDoc?.plays) ? S.tacticsDoc.plays : [];

  const tools = [
    ["move", "✋ Mover"],
    ["arrow", "➡️ Flecha"],
    ["dashed", "⇢ Desmarque"],
    ["circle", "⭕ Círculo"],
    ["pen", "✏️ Lápiz"],
  ];

  return `
    <div class="section-title">
      <h2>📋 Pizarra Táctica</h2>
      <span class="tag gold">${Object.keys(tb.tokens).length} en pista</span>
    </div>

    <div class="card tac-bar">
      <div class="tac-tools">
        ${tools.map(([k, l]) => `<button type="button" class="btn sm ${tb.tool === k ? "primary" : ""}" data-act="tac-tool" data-k="${k}">${l}</button>`).join("")}
      </div>
      <div class="tac-colors-row">
        <div class="tac-colors">
          ${COLORS.map(([hex, nm]) => `<button type="button" class="tac-dot ${tb.color === hex ? "on" : ""}" style="background:${hex}" title="${nm}" data-act="tac-color" data-c="${hex}"></button>`).join("")}
        </div>
        <div class="tac-actions">
          <button type="button" class="btn sm" data-act="tac-undo" title="Deshacer último trazo" ${tb.shapes.length ? "" : "disabled"}>↩️</button>
          <button type="button" class="btn sm" data-act="tac-clear" title="Limpiar dibujos" ${tb.shapes.length ? "" : "disabled"}>🧹</button>
          <button type="button" class="btn sm ${tb.showRivals ? "on" : ""}" data-act="tac-rivals" title="Mostrar/ocultar rivales">🛡️ Rivales</button>
          <button type="button" class="btn sm gold" data-act="tac-export" title="Descargar imagen PNG">📸 PNG</button>
        </div>
      </div>
      <div class="tac-forms">
        ${Object.entries(FORMATIONS).map(([k, f]) => `<button type="button" class="btn sm ghost" data-act="tac-form" data-k="${k}">${f.label}</button>`).join("")}
        <button type="button" class="btn sm ghost" data-act="tac-all">👥 Todos</button>
      </div>
    </div>

    <div class="tac-wrap">${courtSvg(ctx, tb)}</div>

    <div class="card">
      <div class="row-between" style="margin-bottom:8px">
        <h3>👕 Plantilla (toca para meter/sacar de la pista)</h3>
        <span class="muted small">Arrastra fichas y balón</span>
      </div>
      <div class="tac-bench">
        ${fieldPlayers.map((p) => {
          const on = !!tb.tokens[p.id];
          return `<button type="button" class="tac-chip ${on ? "on" : ""}" data-act="tac-toggle-p" data-id="${p.id}">
            <b>#${esc(p.number)}</b> ${esc(p.name)}
          </button>`;
        }).join("")}
      </div>
    </div>

    <div class="card">
      <h3>💾 Jugadas guardadas (${saved.length})</h3>
      ${canEdit ? `<form data-form="tac-save" class="tac-save-row">
        <input name="name" required placeholder="Nombre de la jugada (ej: Córner al 2º palo)" value="${esc(tb.playName || "")}">
        <button type="submit" class="btn primary sm">💾 Guardar</button>
      </form>` : `<p class="muted small">Solo los entrenadores y administradores pueden guardar o borrar jugadas.</p>`}
      ${saved.length ? `<div class="tac-saved-list">
        ${saved.map((pl) => `<div class="tac-saved-item ${tb.activePlayId === pl.id ? "on" : ""}">
          <div class="tac-saved-info" data-act="tac-load" data-id="${esc(pl.id)}">
            <b>📋 ${esc(pl.name)}</b>
            <span class="muted small">${Object.keys(pl.tokens || {}).length} jug. · ${(pl.shapes || []).length} trazos${pl.by ? " · por " + esc(pl.by) : ""}</span>
          </div>
          ${canEdit ? `<button type="button" class="btn sm" data-act="tac-del" data-id="${esc(pl.id)}" title="Borrar jugada">🗑️</button>` : ""}
        </div>`).join("")}
      </div>` : `<p class="muted small" style="margin:8px 0 0">Todavía no hay jugadas guardadas. Dibuja una jugada en la pizarra y guárdala aquí.</p>`}
    </div>`;
}

// Vincula los eventos táctiles y de ratón directamente al SVG de la pizarra
export function bindTacticsBoard(ctx) {
  const svg = document.getElementById("tacticsSvg");
  if (!svg || svg.dataset.bound) return;
  svg.dataset.bound = "1";
  const { S, render } = ctx;

  const toPt = (e) => {
    const r = svg.getBoundingClientRect();
    return {
      x: Math.max(16, Math.min(584, ((e.clientX - r.left) / r.width) * 600)),
      y: Math.max(16, Math.min(884, ((e.clientY - r.top) / r.height) * 900)),
    };
  };

  let drag = null; // { kind: 'tok'|'draw', key, el, shape }

  svg.addEventListener("pointerdown", (e) => {
    const tb = S.tacticsBoard;
    if (!tb) return;
    const tokEl = e.target.closest("[data-tok]");
    if (tokEl && (tb.tool === "move" || e.button === 2)) {
      e.preventDefault();
      svg.setPointerCapture(e.pointerId);
      drag = { kind: "tok", key: tokEl.dataset.tok, el: tokEl };
      return;
    }
    if (tb.tool !== "move") {
      e.preventDefault();
      svg.setPointerCapture(e.pointerId);
      const pt = toPt(e);
      const shape = tb.tool === "pen"
        ? { type: "pen", color: tb.color, pts: [[pt.x, pt.y]] }
        : { type: tb.tool, color: tb.color, x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y };
      drag = { kind: "draw", shape };
    }
  });

  svg.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const tb = S.tacticsBoard;
    if (!tb) return;
    e.preventDefault();
    const pt = toPt(e);
    if (drag.kind === "tok") {
      const rx = Math.round(pt.x), ry = Math.round(pt.y);
      drag.el.setAttribute("transform", `translate(${rx},${ry})`);
      if (drag.key === "ball") tb.ball = { x: rx, y: ry };
      else if (drag.key.startsWith("p:")) {
        const pid = drag.key.slice(2);
        if (tb.tokens[pid]) tb.tokens[pid] = { x: rx, y: ry };
      } else if (drag.key.startsWith("r:")) {
        const rid = drag.key.slice(2);
        const rv = tb.rivals.find((x) => x.id === rid);
        if (rv) { rv.x = rx; rv.y = ry; }
      }
    } else if (drag.kind === "draw") {
      if (drag.shape.type === "pen") {
        const last = drag.shape.pts[drag.shape.pts.length - 1];
        if (Math.hypot(pt.x - last[0], pt.y - last[1]) >= 4) {
          drag.shape.pts.push([pt.x, pt.y]);
        }
      } else {
        drag.shape.x2 = pt.x;
        drag.shape.y2 = pt.y;
      }
      const prev = svg.querySelector("#tacPreview");
      if (prev) prev.innerHTML = shapeSvg(drag.shape, -1);
    }
  });

  const finish = () => {
    if (!drag) return;
    const tb = S.tacticsBoard;
    if (drag.kind === "draw" && tb) {
      const s = drag.shape;
      const valid = s.type === "pen" ? s.pts.length > 2 : Math.hypot((s.x2 || 0) - s.x1, (s.y2 || 0) - s.y1) > 10;
      if (valid) tb.shapes.push(s);
      const prev = svg.querySelector("#tacPreview");
      if (prev) prev.innerHTML = "";
      render();
    }
    drag = null;
  };
  svg.addEventListener("pointerup", finish);
  svg.addEventListener("pointercancel", finish);
}

export async function exportTacticsPng(playName = "") {
  const svg = document.getElementById("tacticsSvg");
  if (!svg) return false;
  const clone = svg.cloneNode(true);
  clone.setAttribute("width", "1200");
  clone.setAttribute("height", "1800");
  const xml = new XMLSerializer().serializeToString(clone);
  const blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 1800;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, 1200, 1800);
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    const safe = (playName || "pizarra-gameover").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    a.download = `${safe || "tactica"}-gameover.png`;
    a.click();
    return true;
  } finally {
    URL.revokeObjectURL(url);
  }
}
