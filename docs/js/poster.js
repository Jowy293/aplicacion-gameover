// =====================================================================
//  GENERADOR DE CARTELES MATCHDAY PRO (SOLO ADMINS) · Game Over FC
//  6 estilos de alta calidad (1080x1350 Post IG / 1080x1920 Story):
//   - arena:     🦍 DK vs Mascota (Coliseo de Fuego IA · nunca vacío)
//   - gold:      🏆 Matchday Oro (5 jugadores compactos + estadio IA)
//   - vice:      🌴 GTA Vice City (6 jugadores en 3x2 + fondo neón)
//   - arcade:    🕹️ Arcade Game Over (4 luchadores en fila + barras P1/P2)
//   - champions: 🌌 Noche de Champions (5 jugadores en abanico + broadcast)
//   - squad:     👥 Convocatoria 8 (8 jugadores en 4x2)
// =====================================================================
import { esc, toDate, fmtDay, fmtTime, cap, slug } from "./utils.js?v=72";

export const STYLE_MAX_PLAYERS = {
  gold: 5, vice: 6, squad: 8, champions: 5, arcade: 4, arena: 0,
  press: 5, fireice: 6, cinema: 4, comic: 6,
};
const ROMANS = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV", "XVI", "XVII", "XVIII", "XIX", "XX", "XXI", "XXII", "XXIII", "XXIV", "XXV", "XXVI"];
const toRoman = (n) => ROMANS[Number(n)] || String(n || "");

const RIVAL_MASCOTS = {
  "tex-textiles-fs": { name: "Serpiente Cobra azul eléctrica", prompt: "a fierce electric-blue armored giant Cobra snake warrior with glowing cyan eyes" },
  "dkv-brownsea-fs": { name: "Oso Guerrero verde esmeralda", prompt: "a powerful emerald-green armored bear warrior with glowing golden eyes" },
  "buena-onda-fs-b": { name: "Titán de Ola eléctrica y surf", prompt: "a glowing cyan ocean wave elemental warrior riding lightning water" },
  "pd-juan-xxiii-b": { name: "Caballero León dorado", prompt: "a golden armored lion knight with a glowing medieval shield" },
  "colpet-fs": { name: "Guerrero Rayo carmesí", prompt: "a crimson armored cyber-warrior crackling with red lightning" },
  "birrarreal-fs": { name: "Vikingo cervecero dorado", prompt: "a fierce golden viking warrior holding a glowing foaming beer mug" },
  "sercomac-fc": { name: "Titán Robótico industrial", prompt: "a heavy metallic industrial mech titan with glowing orange vents" },
  "bar-ferrocarril-fs": { name: "Locomotora acorazada de vapor", prompt: "an armored steampunk locomotive warrior blowing white steam and orange fire" },
  "la-cuina-de-jairo": { name: "Chef Caballero en llamas", prompt: "a fiery red armored knight wearing a chef hat holding a glowing spatula" },
  "cd-santa-rosa-copisan": { name: "Demonio Murciélago oscuro", prompt: "a winged dark gargoyle bat demon with glowing red eyes" },
  "atletico-salesiano": { name: "Gladiador azul y blanco", prompt: "a heroic blue and white Roman gladiator warrior" },
  "fc-racing-alcoy": { name: "Toro de carreras celeste", prompt: "a muscular sky-blue and white charging bull in racing armor" },
};

function splitVenue(venue = "") {
  const parts = String(venue || "").split(/\s*[·\-–]\s*/).map((s) => s.trim()).filter(Boolean);
  return { facility: parts[0] || "Por confirmar", court: parts.slice(1).join(" · ") || "Pabellón" };
}

function loadImg(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function loadPlayerImg(pid) {
  return (await loadImg(`players/${pid}.jpg?v=67`)) || (await loadImg(`players/${pid}.webp`));
}

function drawCover(ctx, img, x, y, w, h, alignTop = true) {
  if (!img) return;
  const ir = img.width / img.height;
  const r = w / h;
  let sx = 0, sy = 0, sw = img.width, sh = img.height;
  if (ir > r) {
    sw = img.height * r;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / r;
    sy = alignTop ? 0 : (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCrestMedallion(ctx, img, cx, cy, radius, ringColor = "#f0b323", bgFill = "#0c141d") {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.75)";
  ctx.shadowBlur = 24;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = bgFill;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 6, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = bgFill;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  if (img) {
    const pad = radius * 0.14;
    const avail = (radius - pad) * 2;
    const sc = Math.min(avail / img.width, avail / img.height);
    const w = img.width * sc, h = img.height * sc;
    ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
  }
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 2, 0, Math.PI * 2);
  ctx.lineWidth = 5;
  ctx.strokeStyle = ringColor;
  ctx.shadowColor = ringColor;
  ctx.shadowBlur = 14;
  ctx.stroke();
  ctx.restore();
}

function drawPlayerGrid(ctx, pImgs, pObjs, { x, y, w, h, cols, rows, gap = 14, borders = ["#f0b323"], fadeColor = "rgba(6,12,18,0.88)", showNames = true }) {
  const pw = (w - gap * (cols - 1)) / cols;
  const ph = (h - gap * (rows - 1)) / rows;
  const count = cols * rows;
  for (let i = 0; i < count; i++) {
    const col = i % cols, row = Math.floor(i / cols);
    const px = x + col * (pw + gap), py = y + row * (ph + gap);
    ctx.save();
    roundRectPath(ctx, px, py, pw, ph, 18);
    ctx.clip();
    ctx.fillStyle = "#0a1218";
    ctx.fillRect(px, py, pw, ph);
    if (pImgs[i]) drawCover(ctx, pImgs[i], px, py, pw, ph, true);
    const fade = ctx.createLinearGradient(px, py + ph * 0.68, px, py + ph);
    fade.addColorStop(0, "rgba(0,0,0,0)");
    fade.addColorStop(1, fadeColor);
    ctx.fillStyle = fade;
    ctx.fillRect(px, py, pw, ph);
    if (showNames && pObjs[i]) {
      ctx.textAlign = "center";
      ctx.font = `900 ${cols >= 4 ? 26 : 30}px 'Bebas Neue', sans-serif`;
      ctx.fillStyle = "#ffffff";
      ctx.shadowColor = "rgba(0,0,0,0.9)";
      ctx.shadowBlur = 8;
      ctx.fillText(`#${pObjs[i].number} ${pObjs[i].name}`, px + pw / 2, py + ph - 12);
    }
    ctx.restore();
    ctx.save();
    roundRectPath(ctx, px, py, pw, ph, 18);
    ctx.lineWidth = 3;
    ctx.strokeStyle = borders[i % borders.length];
    ctx.stroke();
    ctx.restore();
  }
}

export function defaultPosterState(S, sortedPlayers, isStaff) {
  if (S.posterState) return S.posterState;
  const now = Date.now();
  const nextM = S.matches.find((m) => m.golesGO == null && toDate(m.date) && toDate(m.date).getTime() >= now - 6 * 3600_000)
    || S.matches.find((m) => m.golesGO == null)
    || S.matches[S.matches.length - 1];
  const pool = sortedPlayers().filter((p) => !isStaff(p) && /^\d+$/.test(String(p.number || "").trim())).map((p) => p.id);
  S.posterState = {
    matchId: nextM?.id || "",
    style: "gold",
    format: "post",
    players: pool.slice(0, 8),
    tagline: "¡A POR LOS 3 PUNTOS!",
    customBg: null,
  };
  return S.posterState;
}

export function buildInstagramCopy(m) {
  if (!m) return "";
  const d = toDate(m.date);
  const jTxt = m.jornada ? `JORNADA ${m.jornada}` : "MATCHDAY";
  const rival = m.rival || "Rival";
  const lugar = m.isHome !== false ? "como locales" : "a domicilio";
  const dayStr = d ? cap(fmtDay(d)) : "Próximamente";
  const timeStr = d && m.timeKnown ? `${fmtTime(d)}h` : "Hora por confirmar";
  const v = m.venue || "Por confirmar";
  return [
    `🦍🔥 ¡${jTxt} · MATCHDAY! 🔥🦍`,
    ``,
    `Este ${dayStr.split(" ")[0].toLowerCase()} volvemos a la pista ${lugar} frente a ${rival}. ¡A dejarse todo en la pista!`,
    ``,
    `📅 ${dayStr}`,
    `🕘 ${timeStr}`,
    `📍 ${v}`,
    ``,
    `¡A por los 3 puntos! ⚽🖤🩷`,
    `#GameOverFC #FutbolSala #Alcoy #LigaComarcal #Matchday`,
  ].join("\n");
}

export function buildAiPromptForMatch(m) {
  if (!m) return "";
  const k = slug(m.rival || "");
  const mascot = RIVAL_MASCOTS[k]?.prompt || `a fierce fantasy warrior mascot inspired by the team "${m.rival}"`;
  return `Epic sports matchday illustration (4:5 vertical) inside a dark stormy Roman Colosseum at night with glowing cracks of orange lava on the arena floor and lightning bolts in the dark clouds. On the left stands a muscular heroic cartoon-realistic gorilla (Donkey Kong style) wearing a black futsal jersey with magenta crackle sleeves and a red tie, engulfed in golden fire aura. On the right stands ${mascot}, ready for battle. A futsal ball sits between them. Leave clean dark space at the top 25% for club crests and bottom 18% for match date. NO text, NO logos.`;
}

export async function renderPosterCanvas(canvas, ctxApp) {
  const { S, sortedPlayers, isStaff, teamCrest } = ctxApp;
  const st = defaultPosterState(S, sortedPlayers, isStaff);
  const m = S.matches.find((x) => x.id === st.matchId) || S.matches[0];
  if (!m || !canvas) return;

  const W = 1080;
  const H = st.format === "story" ? 1920 : 1350;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  try { await document.fonts.ready; } catch (_) {}

  const goCrest = (await loadImg("icons/logo.png?v=5")) || (await loadImg("crests/game-over-fc.png"));
  const rivCrest = await loadImg(m.crest || teamCrest(m.rival));
  const leftCrest = m.isHome !== false ? goCrest : rivCrest;
  const rightCrest = m.isHome !== false ? rivCrest : goCrest;
  const leftName = m.isHome !== false ? "GAME OVER FC" : String(m.rival || "").toUpperCase();
  const rightName = m.isHome !== false ? String(m.rival || "").toUpperCase() : "GAME OVER FC";

  const maxP = STYLE_MAX_PLAYERS[st.style] ?? 5;
  const pool = sortedPlayers().filter((p) => !isStaff(p) && /^\d+$/.test(String(p.number || "").trim()));
  let pIds = (st.players || []).slice(0, maxP);
  if (pIds.length < maxP) {
    const extra = pool.map((p) => p.id).filter((id) => !pIds.includes(id));
    pIds = [...pIds, ...extra].slice(0, maxP);
  }
  const pObjs = pIds.map((id) => S.players.get(id)).filter(Boolean);
  const pImgs = await Promise.all(pIds.map(loadPlayerImg));

  const d = toDate(m.date);
  const dateLong = d ? `${cap(fmtDay(d)).toUpperCase()}${m.timeKnown ? ` · ${fmtTime(d)}h` : ""}` : "FECHA POR CONFIRMAR";
  const dateShort = d ? `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}` : "Por confirmar";
  const timeTxt = d && m.timeKnown ? `${fmtTime(d)}h` : "Por confirmar";
  const { facility, court } = splitVenue(m.venue);
  const roman = toRoman(m.jornada || 1);
  const jLabel = m.jornada ? `JORNADA ${m.jornada}` : "LIGA COMARCAL";
  const tagline = (st.tagline || "¡A POR LOS 3 PUNTOS!").trim().toUpperCase();
  const rivalSlug = slug(m.rival || "");

  if (st.style === "arena") {
    // ======================== 1. DK VS MASCOTA (COLISEO DE FUEGO) ========================
    const customImg = st.customBg ? await loadImg(st.customBg) : null;
    const arenaSpecific = !customImg ? await loadImg(`posters/arena-${rivalSlug}.jpg?v=71`) : null;
    const arenaGeneric = !customImg && !arenaSpecific ? await loadImg("posters/arena-dk.jpg?v=71") : null;
    const bgImg = customImg || arenaSpecific || arenaGeneric;

    if (bgImg) {
      drawCover(ctx, bgImg, 0, 0, W, H, false);
    } else {
      // Fondo dramático de coliseo de fuego + escudos/DK gigantes enfrentados (NUNCA VACÍO)
      const stBg = await loadImg("posters/bg-stadium.jpg?v=69");
      if (stBg) drawCover(ctx, stBg, 0, 0, W, H, false);
      const fireG = ctx.createLinearGradient(0, 0, 0, H);
      fireG.addColorStop(0, "rgba(10, 14, 26, 0.84)");
      fireG.addColorStop(0.5, "rgba(120, 22, 8, 0.62)");
      fireG.addColorStop(1, "rgba(220, 75, 10, 0.78)");
      ctx.fillStyle = fireG;
      ctx.fillRect(0, 0, W, H);

      // Foco central de duelo épico: DK (logo Game Over) vs Rival en grande
      const midY = H * 0.49;
      drawCrestMedallion(ctx, leftCrest, 265, midY, 195, "#ff7b00", "#1a0804");
      drawCrestMedallion(ctx, rightCrest, W - 265, midY, 195, "#38bdf8", "#071624");
    }

    const topV = ctx.createLinearGradient(0, 0, 0, 360);
    topV.addColorStop(0, "rgba(6, 8, 14, 0.88)");
    topV.addColorStop(1, "rgba(6, 8, 14, 0)");
    ctx.fillStyle = topV; ctx.fillRect(0, 0, W, 360);

    const botV = ctx.createLinearGradient(0, H - 340, 0, H);
    botV.addColorStop(0, "rgba(8, 3, 2, 0)");
    botV.addColorStop(0.45, "rgba(8, 3, 2, 0.8)");
    botV.addColorStop(1, "rgba(8, 3, 2, 0.96)");
    ctx.fillStyle = botV; ctx.fillRect(0, H - 340, W, 340);

    const topY = st.format === "story" ? 210 : 150;
    if (bgImg) {
      drawCrestMedallion(ctx, leftCrest, 240, topY, 122, "#f5be35", "#0c121b");
      drawCrestMedallion(ctx, rightCrest, W - 240, topY, 122, "#38bdf8", "#0c121b");
    } else {
      ctx.save();
      ctx.textAlign = "center";
      ctx.font = "900 108px 'Bebas Neue', Impact, sans-serif";
      ctx.fillStyle = "#ffd166";
      ctx.fillText(`JORNADA ${roman} · MATCHDAY`, W / 2, topY + 28);
      ctx.font = "800 42px 'Bebas Neue', sans-serif";
      ctx.fillStyle = "#ffffff";
      ctx.fillText(`${leftName}  VS  ${rightName}`, W / 2, topY + 84);
      ctx.restore();
    }

    // VS llameante
    const vsY = bgImg ? topY + 46 : H * 0.49 + 52;
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "900 144px 'Bebas Neue', Impact, sans-serif";
    ctx.lineWidth = 14;
    ctx.strokeStyle = "#1c0500";
    ctx.shadowColor = "#ff6a00";
    ctx.shadowBlur = 20;
    const fGrad = ctx.createLinearGradient(0, vsY - 110, 0, vsY + 10);
    fGrad.addColorStop(0, "#fff5b8"); fGrad.addColorStop(0.5, "#ff9900"); fGrad.addColorStop(1, "#e62e00");
    ctx.strokeText("VS", W / 2, vsY);
    ctx.fillStyle = fGrad;
    ctx.fillText("VS", W / 2, vsY);
    ctx.restore();

    const footY = H - (st.format === "story" ? 235 : 175);
    ctx.save();
    ctx.textAlign = "center";
    ctx.shadowColor = "rgba(0,0,0,0.95)";
    ctx.shadowBlur = 14;
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 72px 'Bebas Neue', Impact, sans-serif";
    ctx.fillText(dateLong, W / 2, footY);
    ctx.fillStyle = "#ffd166";
    ctx.font = "800 38px 'Bebas Neue', sans-serif";
    ctx.fillText(`${facility.toUpperCase()} · ${court.toUpperCase()}`, W / 2, footY + 48);
    ctx.fillStyle = "#ff7eb6";
    ctx.font = "800 34px 'Bebas Neue', sans-serif";
    ctx.fillText(`${jLabel} · ${tagline}`, W / 2, footY + 94);
    ctx.restore();
  } else if (st.style === "gold") {
    // ======================== 2. MATCHDAY ORO (5 JUGADORES) ========================
    const bgImg = st.customBg ? await loadImg(st.customBg) : await loadImg("posters/bg-stadium.jpg?v=69");
    if (bgImg) drawCover(ctx, bgImg, 0, 0, W, H, false);
    else { ctx.fillStyle = "#081c13"; ctx.fillRect(0, 0, W, H); }
    ctx.fillStyle = "rgba(5, 13, 10, 0.45)";
    ctx.fillRect(0, 0, W, H);

    const topPad = st.format === "story" ? 130 : 38;
    const gGold = ctx.createLinearGradient(0, topPad, 0, topPad + 220);
    gGold.addColorStop(0, "#fff6c2"); gGold.addColorStop(0.5, "#f0b932"); gGold.addColorStop(1, "#9a660c");

    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "900 220px 'Bebas Neue', Impact, sans-serif";
    ctx.fillStyle = gGold;
    ctx.shadowColor = "rgba(0,0,0,0.7)"; ctx.shadowBlur = 16;
    ctx.fillText(roman, W / 2, topPad + 195);
    ctx.restore();

    drawCrestMedallion(ctx, leftCrest, 190, topPad + 128, 106, "#f0b932", "#091811");
    drawCrestMedallion(ctx, rightCrest, W - 190, topPad + 128, 106, "#28e07f", "#091811");

    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "900 120px 'Bebas Neue', Impact, sans-serif";
    ctx.fillStyle = gGold;
    ctx.fillText("MATCHDAY", W / 2, topPad + 314);
    ctx.font = "800 40px 'Bebas Neue', sans-serif";
    ctx.fillStyle = "#eef6f0";
    ctx.fillText(`${leftName}   VS   ${rightName}`, W / 2, topPad + 366);
    ctx.restore();

    const boxY = topPad + 392, boxX = 48, boxW = W - 96, boxH = 166;
    ctx.save();
    roundRectPath(ctx, boxX, boxY, boxW, boxH, 20);
    ctx.fillStyle = "rgba(6, 18, 12, 0.86)"; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = "#e6b843"; ctx.stroke();
    ctx.textAlign = "left";
    ctx.fillStyle = "#f0c85a"; ctx.font = "800 20px 'Inter', sans-serif";
    ctx.fillText("📅 FECHA", boxX + 30, boxY + 40);
    ctx.fillText("🕘 HORA", boxX + 30, boxY + 108);
    ctx.fillText("🏟️ INSTALACIÓN", boxX + 350, boxY + 40);
    ctx.fillText("📍 CAMPO", boxX + 350, boxY + 108);
    ctx.fillStyle = "#ffffff"; ctx.font = "700 27px 'Inter', sans-serif";
    ctx.fillText(dateShort, boxX + 30, boxY + 74);
    ctx.fillText(timeTxt, boxX + 30, boxY + 142);
    ctx.font = "700 24px 'Inter', sans-serif";
    ctx.fillText(facility.slice(0, 34), boxX + 350, boxY + 74);
    ctx.fillText(court.slice(0, 34), boxX + 350, boxY + 142);
    ctx.restore();

    // 5 jugadores compactos (fila superior de 3 + fila inferior de 2 centrada, o 5 en fila en post!)
    const gTop = boxY + boxH + 24;
    const gH = H - gTop - 76;
    const row1H = (gH - 14) * 0.5;
    drawPlayerGrid(ctx, pImgs.slice(0, 3), pObjs.slice(0, 3), { x: 48, y: gTop, w: W - 96, h: row1H, cols: 3, rows: 1, gap: 14, borders: ["#f0b932", "#28e07f", "#f0b932"] });
    drawPlayerGrid(ctx, pImgs.slice(3, 5), pObjs.slice(3, 5), { x: 170, y: gTop + row1H + 14, w: W - 340, h: row1H, cols: 2, rows: 1, gap: 18, borders: ["#f0b932", "#f0b932"] });

    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "900 40px 'Bebas Neue', sans-serif";
    ctx.fillStyle = "#f5ce62";
    ctx.fillText(`${tagline} · ${jLabel}`, W / 2, H - 24);
    ctx.restore();
  } else if (st.style === "vice") {
    // ======================== 3. GTA VICE CITY (6 JUGADORES EN 3x2) ========================
    const bgImg = st.customBg ? await loadImg(st.customBg) : await loadImg("posters/bg-arcade.jpg?v=69");
    if (bgImg) drawCover(ctx, bgImg, 0, 0, W, H, false);
    else { ctx.fillStyle = "#1c0836"; ctx.fillRect(0, 0, W, H); }
    ctx.fillStyle = "rgba(14, 5, 28, 0.45)"; ctx.fillRect(0, 0, W, H);

    const headY = st.format === "story" ? 130 : 34;
    drawCrestMedallion(ctx, leftCrest, 150, headY + 100, 96, "#ff4da6", "#120624");
    drawCrestMedallion(ctx, rightCrest, W - 150, headY + 100, 96, "#38bdf8", "#120624");

    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "900 112px 'Bebas Neue', Impact, sans-serif";
    ctx.lineWidth = 10; ctx.strokeStyle = "#0b0316";
    const pinkG = ctx.createLinearGradient(0, headY, 0, headY + 105);
    pinkG.addColorStop(0, "#ffc2ea"); pinkG.addColorStop(0.55, "#ff3b9a"); pinkG.addColorStop(1, "#c8146b");
    ctx.strokeText("MATCHDAY", W / 2, headY + 98);
    ctx.fillStyle = pinkG; ctx.fillText("MATCHDAY", W / 2, headY + 98);

    ctx.font = "900 68px 'Bebas Neue', Impact, sans-serif";
    ctx.lineWidth = 8;
    const goldG = ctx.createLinearGradient(0, headY + 110, 0, headY + 180);
    goldG.addColorStop(0, "#fff4b0"); goldG.addColorStop(0.55, "#f5be35"); goldG.addColorStop(1, "#b5740a");
    ctx.strokeText(`JORNADA ${roman}`, W / 2, headY + 172);
    ctx.fillStyle = goldG; ctx.fillText(`JORNADA ${roman}`, W / 2, headY + 172);
    ctx.restore();

    const gridTop = headY + 206;
    const boxH = 160;
    const gridH = H - gridTop - boxH - (st.format === "story" ? 185 : 112);
    drawPlayerGrid(ctx, pImgs, pObjs, {
      x: 36, y: gridTop, w: W - 72, h: gridH, cols: 3, rows: 2, gap: 14,
      borders: ["#ff4da6", "#38bdf8", "#f5be35", "#a855f7", "#ff4da6", "#38bdf8"],
      fadeColor: "rgba(18, 6, 36, 0.85)",
    });

    const boxY = gridTop + gridH + 18, boxX = 36, boxW = W - 72;
    ctx.save();
    roundRectPath(ctx, boxX, boxY, boxW, boxH, 22);
    ctx.fillStyle = "rgba(13, 5, 28, 0.92)"; ctx.fill();
    ctx.lineWidth = 3.5; ctx.strokeStyle = "#ff4da6"; ctx.stroke();
    ctx.textAlign = "left";
    ctx.fillStyle = "#ff85c0"; ctx.font = "800 21px 'Inter', sans-serif";
    ctx.fillText("FECHA", boxX + 28, boxY + 38);
    ctx.fillText("HORA", boxX + 28, boxY + 104);
    ctx.fillText("INSTALACIÓN", boxX + 310, boxY + 38);
    ctx.fillText("CAMPO", boxX + 310, boxY + 104);
    ctx.fillStyle = "#ffffff"; ctx.font = "900 32px 'Bebas Neue', sans-serif";
    ctx.fillText(dateShort, boxX + 28, boxY + 72);
    ctx.fillText(timeTxt, boxX + 28, boxY + 138);
    ctx.font = "800 25px 'Inter', sans-serif";
    ctx.fillText(facility.slice(0, 34), boxX + 310, boxY + 72);
    ctx.fillStyle = "#ffd166"; ctx.fillText(court.slice(0, 34), boxX + 310, boxY + 138);
    ctx.textAlign = "center";
    ctx.font = "900 48px 'Bebas Neue', Impact, sans-serif";
    ctx.fillStyle = "#ffffff"; ctx.fillText(tagline, W / 2, boxY + boxH + 56);
    ctx.restore();
  } else if (st.style === "arcade") {
    // ======================== 4. ARCADE GAME OVER (4 LUCHADORES) ========================
    const bgImg = st.customBg ? await loadImg(st.customBg) : await loadImg("posters/bg-arcade.jpg?v=69");
    if (bgImg) drawCover(ctx, bgImg, 0, 0, W, H, false);
    else { ctx.fillStyle = "#0e0620"; ctx.fillRect(0, 0, W, H); }
    ctx.fillStyle = "rgba(8, 4, 20, 0.54)"; ctx.fillRect(0, 0, W, H);

    const topY = st.format === "story" ? 125 : 40;
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "800 28px 'Inter', sans-serif";
    ctx.fillStyle = "#38bdf8";
    ctx.fillText(`🕹️  INSERT COIN  ·  LEVEL ${roman}  ·  ${jLabel}  🕹️`, W / 2, topY + 30);
    ctx.font = "900 110px 'Bebas Neue', Impact, sans-serif";
    ctx.fillStyle = "#ffffff"; ctx.lineWidth = 10; ctx.strokeStyle = "#e6196b";
    ctx.strokeText("GAME OVER MATCHDAY", W / 2, topY + 134);
    ctx.fillText("GAME OVER MATCHDAY", W / 2, topY + 134);
    ctx.restore();

    const barY = topY + 164;
    ctx.save();
    roundRectPath(ctx, 40, barY, 445, 34, 10); ctx.fillStyle = "#e6196b"; ctx.fill();
    roundRectPath(ctx, W - 485, barY, 445, 34, 10); ctx.fillStyle = "#0ea5e9"; ctx.fill();
    ctx.fillStyle = "#fff"; ctx.font = "800 20px 'Inter', sans-serif";
    ctx.textAlign = "left"; ctx.fillText(`P1 · ${leftName.slice(0, 18)}`, 54, barY + 24);
    ctx.textAlign = "right"; ctx.fillText(`${rightName.slice(0, 18)} · P2`, W - 54, barY + 24);
    ctx.restore();

    const pTop = barY + 52;
    const pH = H - pTop - (st.format === "story" ? 370 : 285);
    drawPlayerGrid(ctx, pImgs, pObjs, {
      x: 40, y: pTop, w: W - 80, h: pH, cols: 2, rows: 2, gap: 16,
      borders: ["#e6196b", "#38bdf8", "#f5be35", "#e6196b"],
      fadeColor: "rgba(10, 5, 24, 0.85)",
    });

    const footY = H - (st.format === "story" ? 245 : 185);
    drawCrestMedallion(ctx, leftCrest, 130, footY + 28, 72, "#e6196b", "#0e0620");
    drawCrestMedallion(ctx, rightCrest, W - 130, footY + 28, 72, "#38bdf8", "#0e0620");

    ctx.save();
    roundRectPath(ctx, 224, footY - 48, W - 448, 158, 20);
    ctx.fillStyle = "rgba(10, 5, 24, 0.92)"; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = "#f5be35"; ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff"; ctx.font = "900 46px 'Bebas Neue', sans-serif";
    ctx.fillText(dateLong, W / 2, footY + 6);
    ctx.fillStyle = "#38bdf8"; ctx.font = "800 26px 'Bebas Neue', sans-serif";
    ctx.fillText(`${facility.toUpperCase()}`, W / 2, footY + 46);
    ctx.fillStyle = "#ff4da6"; ctx.font = "800 26px 'Bebas Neue', sans-serif";
    ctx.fillText(`${court.toUpperCase()} · ${tagline}`, W / 2, footY + 84);
    ctx.restore();
  } else if (st.style === "squad") {
    // ======================== 5. CONVOCATORIA 8 (4x2 COMPACTO) ========================
    const bgImg = st.customBg ? await loadImg(st.customBg) : await loadImg("posters/bg-stadium.jpg?v=69");
    if (bgImg) drawCover(ctx, bgImg, 0, 0, W, H, false);
    else { ctx.fillStyle = "#081410"; ctx.fillRect(0, 0, W, H); }
    ctx.fillStyle = "rgba(6, 12, 16, 0.56)"; ctx.fillRect(0, 0, W, H);

    const topY = st.format === "story" ? 130 : 38;
    drawCrestMedallion(ctx, leftCrest, 145, topY + 92, 86, "#e6196b", "#0b1118");
    drawCrestMedallion(ctx, rightCrest, W - 145, topY + 92, 86, "#f0b323", "#0b1118");

    ctx.save();
    ctx.textAlign = "center";
    ctx.fillStyle = "#f5ce62"; ctx.font = "800 26px 'Inter', sans-serif";
    ctx.fillText(`${jLabel} · CUARTA DIVISIÓN`, W / 2, topY + 38);
    ctx.fillStyle = "#ffffff"; ctx.font = "900 104px 'Bebas Neue', Impact, sans-serif";
    ctx.fillText("CONVOCATORIA", W / 2, topY + 132);
    ctx.fillStyle = "#ff85c0"; ctx.font = "800 34px 'Bebas Neue', sans-serif";
    ctx.fillText(`${leftName}  VS  ${rightName}`, W / 2, topY + 174);
    ctx.restore();

    const gridTop = topY + 206;
    const gridH = H - gridTop - (st.format === "story" ? 290 : 225);
    drawPlayerGrid(ctx, pImgs, pObjs, {
      x: 32, y: gridTop, w: W - 64, h: gridH, cols: 4, rows: 2, gap: 12,
      borders: ["#e6196b", "#f0b323"],
      fadeColor: "rgba(6, 12, 16, 0.88)",
    });

    const footY = H - (st.format === "story" ? 215 : 155);
    ctx.save();
    roundRectPath(ctx, 32, footY - 48, W - 64, 152, 22);
    ctx.fillStyle = "rgba(8, 16, 22, 0.92)"; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = "#f0b323"; ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff"; ctx.font = "900 58px 'Bebas Neue', sans-serif";
    ctx.fillText(dateLong, W / 2, footY + 12);
    ctx.fillStyle = "#ffd166"; ctx.font = "800 32px 'Bebas Neue', sans-serif";
    ctx.fillText(`${facility.toUpperCase()} · ${court.toUpperCase()}`, W / 2, footY + 54);
    ctx.fillStyle = "#7ef7c0"; ctx.font = "800 28px 'Bebas Neue', sans-serif";
    ctx.fillText(tagline, W / 2, footY + 90);
    ctx.restore();
  } else if (st.style === "champions") {
    // ======================== 6. NOCHE DE CHAMPIONS (5 JUGADORES) ========================
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#040d21"); bg.addColorStop(0.5, "#0a1f44"); bg.addColorStop(1, "#040a18");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    ctx.save();
    for (let i = 0; i < 4; i++) {
      const g = ctx.createLinearGradient(i * 280, 0, i * 280 + 220, H * 0.7);
      g.addColorStop(0, "rgba(56, 189, 248, 0.16)"); g.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(i * 290 - 40, 0); ctx.lineTo(i * 290 + 130, 0);
      ctx.lineTo(i * 290 + 380, H); ctx.lineTo(i * 290 + 160, H);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();

    const topY = st.format === "story" ? 125 : 40;
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "800 26px 'Inter', sans-serif"; ctx.fillStyle = "#7dd3fc";
    ctx.fillText(`CUARTA DIVISIÓN · ${jLabel}`, W / 2, topY + 28);
    ctx.font = "900 120px 'Bebas Neue', Impact, sans-serif"; ctx.fillStyle = "#ffffff";
    ctx.fillText("MATCHDAY", W / 2, topY + 134);
    ctx.restore();

    const midY = topY + 162;
    const midH = H - midY - (st.format === "story" ? 420 : 340);
    const r1H = (midH - 14) * 0.5;
    drawPlayerGrid(ctx, pImgs.slice(0, 3), pObjs.slice(0, 3), { x: 40, y: midY, w: W - 80, h: r1H, cols: 3, rows: 1, gap: 14, borders: ["#38bdf8", "#f0b323", "#38bdf8"], fadeColor: "rgba(4,10,24,0.88)" });
    drawPlayerGrid(ctx, pImgs.slice(3, 5), pObjs.slice(3, 5), { x: 165, y: midY + r1H + 14, w: W - 330, h: r1H, cols: 2, rows: 1, gap: 18, borders: ["#38bdf8", "#38bdf8"], fadeColor: "rgba(4,10,24,0.88)" });

    const cardY = H - (st.format === "story" ? 360 : 300);
    ctx.save();
    roundRectPath(ctx, 40, cardY, W - 80, 232, 26);
    ctx.fillStyle = "rgba(6, 16, 38, 0.92)"; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = "rgba(125, 211, 252, 0.55)"; ctx.stroke();
    ctx.restore();

    drawCrestMedallion(ctx, leftCrest, 148, cardY + 96, 72, "#f0b323", "#071329");
    drawCrestMedallion(ctx, rightCrest, W - 148, cardY + 96, 72, "#38bdf8", "#071329");

    ctx.save();
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff"; ctx.font = "900 42px 'Bebas Neue', sans-serif";
    ctx.fillText(`${leftName}  VS  ${rightName}`, W / 2, cardY + 72);
    ctx.fillStyle = "#f5ce62"; ctx.font = "900 46px 'Bebas Neue', sans-serif";
    ctx.fillText(dateLong, W / 2, cardY + 126);
    ctx.fillStyle = "#bae6fd"; ctx.font = "700 25px 'Inter', sans-serif";
    ctx.fillText(`${facility} · ${court}`, W / 2, cardY + 174);
    ctx.fillStyle = "#7dd3fc"; ctx.font = "900 32px 'Bebas Neue', sans-serif";
    ctx.fillText(tagline, W / 2, cardY + 216);
    ctx.restore();
  } else if (st.style === "press") {
    // ======================== 7. PORTADA DE PERIÓDICO DEPORTIVO (5 JUGADORES) ========================
    ctx.fillStyle = "#f4efe6";
    ctx.fillRect(0, 0, W, H);
    // Cabecera roja estilo Marca/AS
    const topY = st.format === "story" ? 90 : 0;
    ctx.fillStyle = "#c8102e";
    ctx.fillRect(0, topY, W, 170);
    ctx.fillStyle = "#111114";
    ctx.fillRect(0, topY + 170, W, 44);
    ctx.save();
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 118px 'Bebas Neue', Impact, sans-serif";
    ctx.fillText("DIARIO GAME OVER", W / 2, topY + 124);
    ctx.fillStyle = "#ffd166";
    ctx.font = "800 22px 'Inter', sans-serif";
    ctx.fillText(`EDICIÓN ESPECIAL ALCOY  ·  ${jLabel}  ·  ${dateShort}  ·  PRECIO: 3 PUNTOS`, W / 2, topY + 200);
    ctx.restore();

    // Titular gigante
    const hlY = topY + 230;
    ctx.save();
    ctx.textAlign = "center";
    ctx.fillStyle = "#111114";
    ctx.font = "900 94px 'Bebas Neue', Impact, sans-serif";
    ctx.fillText(`¡HOY TOCA GANAR A ${String(m.rival || "").toUpperCase().slice(0, 18)}!`, W / 2, hlY + 84);
    ctx.restore();

    // Foto protagonista grande izquierda + caja de datos derecha
    const heroY = hlY + 110;
    const heroH = st.format === "story" ? 640 : 450;
    drawPlayerGrid(ctx, pImgs.slice(0, 1), pObjs.slice(0, 1), { x: 36, y: heroY, w: 560, h: heroH, cols: 1, rows: 1, borders: ["#111114"], fadeColor: "rgba(17,17,20,0.85)" });

    // Columna derecha de portada: escudos + ficha técnica
    const rx = 616, rw = W - rx - 36;
    ctx.save();
    roundRectPath(ctx, rx, heroY, rw, heroH, 16);
    ctx.fillStyle = "#15151a"; ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = "#c8102e"; ctx.stroke();
    ctx.restore();
    drawCrestMedallion(ctx, leftCrest, rx + rw * 0.28, heroY + 95, 68, "#f0b323", "#0d0d10");
    drawCrestMedallion(ctx, rightCrest, rx + rw * 0.72, heroY + 95, 68, "#c8102e", "#0d0d10");
    ctx.save();
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffd166"; ctx.font = "900 42px 'Bebas Neue', sans-serif";
    ctx.fillText("VS", rx + rw / 2, heroY + 110);
    ctx.fillStyle = "#ffffff"; ctx.font = "900 38px 'Bebas Neue', sans-serif";
    ctx.fillText(dateShort, rx + rw / 2, heroY + 215);
    ctx.fillStyle = "#ff5c77"; ctx.font = "900 54px 'Bebas Neue', sans-serif";
    ctx.fillText(timeTxt, rx + rw / 2, heroY + 275);
    ctx.fillStyle = "#d6dde3"; ctx.font = "700 22px 'Inter', sans-serif";
    ctx.fillText(facility.slice(0, 26), rx + rw / 2, heroY + 325);
    ctx.fillStyle = "#ffd166"; ctx.font = "700 22px 'Inter', sans-serif";
    ctx.fillText(court.slice(0, 26), rx + rw / 2, heroY + 362);
    ctx.fillStyle = "#ffffff"; ctx.font = "900 32px 'Bebas Neue', sans-serif";
    ctx.fillText(tagline.slice(0, 22), rx + rw / 2, heroY + heroH - 28);
    ctx.restore();

    // Tira inferior con 4 jugadores más
    const stripY = heroY + heroH + 22;
    const stripH = H - stripY - 36;
    drawPlayerGrid(ctx, pImgs.slice(1, 5), pObjs.slice(1, 5), { x: 36, y: stripY, w: W - 72, h: stripH, cols: 4, rows: 1, gap: 12, borders: ["#111114", "#c8102e"], fadeColor: "rgba(17,17,20,0.88)" });
  } else if (st.style === "fireice") {
    // ======================== 8. FUEGO VS HIELO (6 JUGADORES EN 3x2) ========================
    ctx.save();
    // Mitad izquierda Fuego (Game Over)
    const fG = ctx.createLinearGradient(0, 0, W * 0.6, H);
    fG.addColorStop(0, "#3b0710"); fG.addColorStop(0.5, "#8f1428"); fG.addColorStop(1, "#d94e07");
    ctx.fillStyle = fG; ctx.fillRect(0, 0, W, H);
    // Mitad derecha Hielo (Rival) en diagonal
    ctx.beginPath();
    ctx.moveTo(W * 0.56, 0); ctx.lineTo(W, 0); ctx.lineTo(W, H); ctx.lineTo(W * 0.44, H); ctx.closePath();
    const iG = ctx.createLinearGradient(W * 0.45, 0, W, H);
    iG.addColorStop(0, "#051937"); iG.addColorStop(0.5, "#0b4f7c"); iG.addColorStop(1, "#00b4d8");
    ctx.fillStyle = iG; ctx.fill();
    // Grieta blanca brillante diagonal
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 6; ctx.shadowColor = "#38bdf8"; ctx.shadowBlur = 22;
    ctx.beginPath(); ctx.moveTo(W * 0.56, 0); ctx.lineTo(W * 0.44, H); ctx.stroke();
    ctx.restore();

    const topY = st.format === "story" ? 130 : 38;
    drawCrestMedallion(ctx, leftCrest, 175, topY + 106, 98, "#ff9100", "#1f0508");
    drawCrestMedallion(ctx, rightCrest, W - 175, topY + 106, 98, "#38bdf8", "#041628");

    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "900 112px 'Bebas Neue', Impact, sans-serif";
    ctx.lineWidth = 10; ctx.strokeStyle = "#090b10"; ctx.fillStyle = "#ffffff";
    ctx.strokeText("FUEGO VS HIELO", W / 2, topY + 100);
    ctx.fillText("FUEGO VS HIELO", W / 2, topY + 100);
    ctx.font = "900 54px 'Bebas Neue', sans-serif"; ctx.fillStyle = "#ffd166";
    ctx.fillText(`${jLabel} · ${leftName} VS ${rightName}`, W / 2, topY + 162);
    ctx.restore();

    const gTop = topY + 204;
    const gH = H - gTop - (st.format === "story" ? 290 : 225);
    drawPlayerGrid(ctx, pImgs, pObjs, {
      x: 36, y: gTop, w: W - 72, h: gH, cols: 3, rows: 2, gap: 14,
      borders: ["#ff7b00", "#ffd166", "#38bdf8", "#ff4d6d", "#f0b323", "#00b4d8"],
      fadeColor: "rgba(8, 10, 18, 0.88)",
    });

    const fY = H - (st.format === "story" ? 215 : 155);
    ctx.save();
    roundRectPath(ctx, 36, fY - 48, W - 72, 152, 22);
    ctx.fillStyle = "rgba(8, 10, 18, 0.9)"; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = "#ffd166"; ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff"; ctx.font = "900 58px 'Bebas Neue', sans-serif";
    ctx.fillText(dateLong, W / 2, fY + 12);
    ctx.fillStyle = "#ffd166"; ctx.font = "800 32px 'Bebas Neue', sans-serif";
    ctx.fillText(`${facility.toUpperCase()} · ${court.toUpperCase()}`, W / 2, fY + 54);
    ctx.fillStyle = "#7dd3fc"; ctx.font = "800 28px 'Bebas Neue', sans-serif";
    ctx.fillText(tagline, W / 2, fY + 90);
    ctx.restore();
  } else if (st.style === "cinema") {
    // ======================== 9. ESTRENO DE CINE / NETFLIX (4 TIRAS VERTICALES) ========================
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#09090d"); bg.addColorStop(0.5, "#1d0912"); bg.addColorStop(1, "#050507");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    const topY = st.format === "story" ? 115 : 32;
    ctx.save();
    ctx.textAlign = "center";
    ctx.fillStyle = "#e50914"; ctx.font = "800 24px 'Inter', sans-serif";
    ctx.fillText("UNA PRODUCCIÓN ORIGINAL DE GAME OVER FC ALCOY", W / 2, topY + 26);
    ctx.fillStyle = "#f5ce62"; ctx.font = "900 128px 'Bebas Neue', Impact, sans-serif";
    ctx.fillText(`CAPÍTULO ${roman}`, W / 2, topY + 142);
    ctx.fillStyle = "#ffffff"; ctx.font = "800 38px 'Bebas Neue', sans-serif";
    ctx.fillText(`${leftName}  VS  ${rightName}`, W / 2, topY + 188);
    ctx.restore();

    // 4 tiras verticales tipo póster de película de acción
    const sTop = topY + 214;
    const sH = H - sTop - (st.format === "story" ? 390 : 320);
    drawPlayerGrid(ctx, pImgs, pObjs, {
      x: 34, y: sTop, w: W - 68, h: sH, cols: 4, rows: 1, gap: 12,
      borders: ["#e50914", "#f5ce62", "#f5ce62", "#e50914"],
      fadeColor: "rgba(5, 5, 8, 0.92)",
    });

    const fY = sTop + sH + 34;
    drawCrestMedallion(ctx, leftCrest, 155, fY + 92, 74, "#f5ce62", "#09090d");
    drawCrestMedallion(ctx, rightCrest, W - 155, fY + 92, 74, "#e50914", "#09090d");
    ctx.save();
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff"; ctx.font = "900 54px 'Bebas Neue', sans-serif";
    ctx.fillText(dateLong, W / 2, fY + 62);
    ctx.fillStyle = "#ffd166"; ctx.font = "800 32px 'Bebas Neue', sans-serif";
    ctx.fillText(`${facility.toUpperCase()} · ${court.toUpperCase()}`, W / 2, fY + 108);
    ctx.fillStyle = "#e50914"; ctx.font = "900 34px 'Bebas Neue', sans-serif";
    ctx.fillText(`SOLO EN PISTA  ·  ${tagline}`, W / 2, fY + 154);
    ctx.fillStyle = "rgba(255,255,255,0.45)"; ctx.font = "600 18px 'Inter', sans-serif";
    ctx.fillText("DIRECCIÓN: TONI CASANOVA  ·  CUARTA DIVISIÓN LIGA COMARCAL 26/27", W / 2, fY + 210);
    ctx.restore();
  } else if (st.style === "comic") {
    // ======================== 10. CÓMIC / MANGA POP-ART (6 VIÑETAS) ========================
    ctx.fillStyle = "#ffd60a";
    ctx.fillRect(0, 0, W, H);
    // Rayos radiales estilo cómic
    ctx.save();
    ctx.translate(W / 2, H * 0.42);
    for (let i = 0; i < 24; i++) {
      ctx.rotate((Math.PI * 2) / 24);
      ctx.fillStyle = i % 2 === 0 ? "rgba(230, 25, 107, 0.22)" : "rgba(0, 0, 0, 0.08)";
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-42, -1200); ctx.lineTo(42, -1200); ctx.closePath(); ctx.fill();
    }
    ctx.restore();

    // Marco negro cómic
    ctx.save();
    ctx.lineWidth = 18; ctx.strokeStyle = "#111"; ctx.strokeRect(9, 9, W - 18, H - 18);
    ctx.restore();

    const topY = st.format === "story" ? 125 : 42;
    drawCrestMedallion(ctx, leftCrest, 148, topY + 94, 88, "#111111", "#ffffff");
    drawCrestMedallion(ctx, rightCrest, W - 148, topY + 94, 88, "#111111", "#ffffff");

    // Bocadillo explosivo MATCHDAY
    ctx.save();
    roundRectPath(ctx, 260, topY + 16, W - 520, 152, 24);
    ctx.fillStyle = "#e6196b"; ctx.fill();
    ctx.lineWidth = 7; ctx.strokeStyle = "#111111"; ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff"; ctx.font = "900 94px 'Bebas Neue', Impact, sans-serif";
    ctx.lineWidth = 8; ctx.strokeText("¡MATCHDAY!", W / 2, topY + 106); ctx.fillText("¡MATCHDAY!", W / 2, topY + 106);
    ctx.fillStyle = "#ffd60a"; ctx.font = "900 38px 'Bebas Neue', sans-serif";
    ctx.fillText(`${jLabel} · ${leftName} VS ${rightName}`.slice(0, 34), W / 2, topY + 150);
    ctx.restore();

    // 6 viñetas de jugadores con borde negro grueso de cómic
    const gTop = topY + 196;
    const gH = H - gTop - (st.format === "story" ? 290 : 225);
    drawPlayerGrid(ctx, pImgs, pObjs, {
      x: 38, y: gTop, w: W - 76, h: gH, cols: 3, rows: 2, gap: 16,
      borders: ["#111111"], fadeColor: "rgba(17, 17, 17, 0.88)",
    });

    // Cartela inferior estilo cómic
    const fY = H - (st.format === "story" ? 215 : 155);
    ctx.save();
    roundRectPath(ctx, 38, fY - 46, W - 76, 148, 18);
    ctx.fillStyle = "#111114"; ctx.fill();
    ctx.lineWidth = 6; ctx.strokeStyle = "#e6196b"; ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffd60a"; ctx.font = "900 58px 'Bebas Neue', sans-serif";
    ctx.fillText(dateLong, W / 2, fY + 14);
    ctx.fillStyle = "#ffffff"; ctx.font = "800 32px 'Bebas Neue', sans-serif";
    ctx.fillText(`${facility.toUpperCase()} · ${court.toUpperCase()}`, W / 2, fY + 56);
    ctx.fillStyle = "#ff4da6"; ctx.font = "800 28px 'Bebas Neue', sans-serif";
    ctx.fillText(tagline, W / 2, fY + 90);
    ctx.restore();
  }
}

export function renderPosterAdminView(ctx) {
  const { S, sortedPlayers, isStaff } = ctx;
  const st = defaultPosterState(S, sortedPlayers, isStaff);
  const matches = [...S.matches].sort((a, b) => (a.jornada || 99) - (b.jornada || 99));
  const curM = matches.find((m) => m.id === st.matchId) || matches[0];
  const pool = sortedPlayers().filter((p) => !isStaff(p) && /^\d+$/.test(String(p.number || "").trim()));
  const rivalMascot = RIVAL_MASCOTS[slug(curM?.rival || "")]?.name;
  const styles = [
    ["gold", "🏆 Oro (5)"],
    ["vice", "🌴 Vice City (6)"],
    ["squad", "👥 Convocatoria (8)"],
    ["champions", "🌌 Champions (5)"],
    ["arcade", "🕹️ Arcade (4)"],
    ["press", "📰 Diario (5)"],
    ["fireice", "🔥 Fuego/Hielo (6)"],
    ["cinema", "🎬 Cine (4)"],
    ["comic", "⚡ Cómic (6)"],
    ["arena", "🦍 DK vs Mascota"],
  ];

  return `
    <div class="card hero">
      <div class="row-between">
        <h3>🎨 Generador de carteles Matchday</h3>
        <span class="tag gold">10 estilos HD</span>
      </div>
      <p class="muted small" style="margin:4px 0 10px">
        Detecta automáticamente el próximo partido, monta escudos en medallón y retratos IA con dorsales.${rivalMascot ? `<br>✨ <b>Mascota rival:</b> ${esc(rivalMascot)}` : ""}
      </p>

      <label>Partido</label>
      <select data-poster-field="matchId">
        ${matches.map((m) => {
          const d = toDate(m.date);
          return `<option value="${esc(m.id)}" ${m.id === curM?.id ? "selected" : ""}>${m.jornada ? "J" + m.jornada + " · " : ""}${m.isHome !== false ? "vs" : "@"} ${esc(m.rival)}${d ? " (" + d.toLocaleDateString("es-ES", { day: "2-digit", month: "2-digit" }) + ")" : ""}</option>`;
        }).join("")}
      </select>

      <label style="margin-top:10px">Estilo del cartel</label>
      <div class="subtabs" style="margin:4px 0 10px">
        ${styles.map(([k, l]) => `<button type="button" class="btn sm ${st.style === k ? "primary" : ""}" data-act="poster-style" data-k="${k}">${l}</button>`).join("")}
      </div>

      <div class="row2">
        <div>
          <label>Formato</label>
          <select data-poster-field="format">
            <option value="post" ${st.format === "post" ? "selected" : ""}>📸 Post IG 4:5 (1080×1350)</option>
            <option value="story" ${st.format === "story" ? "selected" : ""}>📱 Historia / WhatsApp 9:16</option>
          </select>
        </div>
        <div>
          <label>Frase final</label>
          <input data-poster-field="tagline" value="${esc(st.tagline || "")}" placeholder="¡A POR LOS 3 PUNTOS!">
        </div>
      </div>

      ${(() => {
        const maxP = STYLE_MAX_PLAYERS[st.style] ?? 5;
        if (maxP === 0) return `<div class="lab-meta" style="margin-top:10px"><div>🦍 <b>Modo DK vs Mascota:</b> cartel de duelo épico sin fotos de jugadores${rivalMascot ? ` (DK vs ${esc(rivalMascot)})` : ""}. También puedes subir un fondo IA propio abajo.</div></div>`;
        const shown = st.players.slice(0, maxP);
        return `<div class="row-between" style="margin-top:12px">
          <label style="margin:0">👥 Protagonistas en este diseño (${shown.length}/${maxP})</label>
          <button type="button" class="btn sm" data-act="poster-rand">🎲 Aleatorios</button>
        </div>
        <div class="perm-chips" style="margin-top:6px">
          ${pool.map((p) => {
            const on = shown.includes(p.id);
            return `<button type="button" class="perm-chip ${on ? "on" : ""}" data-act="poster-player" data-id="${p.id}">${on ? "✓ " : ""}#${esc(p.number)} ${esc(p.name)}</button>`;
          }).join("")}
        </div>`;
      })()}

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
        <label class="btn sm" style="margin:0;cursor:pointer">🖼️ Subir fondo IA propio<input type="file" accept="image/*" data-poster-bg style="display:none"></label>
        ${st.customBg ? `<button type="button" class="btn sm ghost" data-act="poster-bg-clear">✕ Quitar fondo propio</button>` : ""}
        <button type="button" class="btn sm ghost" data-act="poster-prompt">🤖 Copiar prompt IA rival</button>
      </div>
    </div>

    <div class="card" style="text-align:center">
      <canvas id="posterCanvas" class="poster-canvas"></canvas>
      <div class="row2" style="margin-top:12px">
        <button type="button" class="btn primary" data-act="poster-dl">⬇️ Descargar PNG HD</button>
        <button type="button" class="btn gold" data-act="poster-copy">📋 Copiar texto IG</button>
      </div>
    </div>`;
}
