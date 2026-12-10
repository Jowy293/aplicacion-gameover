// =====================================================================
//  GENERADOR DE CARTELES MATCHDAY PRO (SOLO ADMINS) · Game Over FC
//  5 estilos de alta calidad (1080x1350 Post IG / 1080x1920 Story):
//   - arena:     🦍 DK vs Mascota (Coliseo de Fuego IA · Cobra vs DK para Tex-Textiles!)
//   - gold:      🏆 Matchday Oro Estadio (fondo estadio IA + 2 jugadores)
//   - vice:      🌴 GTA Vice City Pro (sin tapar caras + 4 jugadores)
//   - arcade:    🕹️ Arcade Game Over (LEVEL VIII · INSERT COIN + 2 jugadores)
//   - champions: 🌌 Noche de Champions (broadcast europeo + 3 jugadores)
// =====================================================================
import { esc, toDate, fmtDay, fmtTime, cap, slug } from "./utils.js?v=69";

const ROMANS = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV", "XVI", "XVII", "XVIII", "XIX", "XX", "XXI", "XXII", "XXIII", "XXIV", "XXV", "XXVI"];
const toRoman = (n) => ROMANS[Number(n)] || String(n || "");

// Mascota temática inspirada en el escudo de cada rival de Cuarta División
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

// Medallón limpio y circular para escudos (elimina fondos blancos cuadrados y da acabado broadcast)
function drawCrestMedallion(ctx, img, cx, cy, radius, ringColor = "#f0b323", bgFill = "#0c141d") {
  ctx.save();
  // Sombra exterior
  ctx.shadowColor = "rgba(0,0,0,0.75)";
  ctx.shadowBlur = 24;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = bgFill;
  ctx.fill();
  ctx.restore();

  // Imagen recortada limpia dentro del medallón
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

  // Aro metálico exterior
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

export function defaultPosterState(S, sortedPlayers, isStaff) {
  if (S.posterState) return S.posterState;
  const now = Date.now();
  const nextM = S.matches.find((m) => m.golesGO == null && toDate(m.date) && toDate(m.date).getTime() >= now - 6 * 3600_000)
    || S.matches.find((m) => m.golesGO == null)
    || S.matches[S.matches.length - 1];
  const pool = sortedPlayers().filter((p) => !isStaff(p) && /^\d+$/.test(String(p.number || "").trim())).map((p) => p.id);
  S.posterState = {
    matchId: nextM?.id || "",
    style: "gold",     // arena | gold | vice | arcade | champions
    format: "post",    // post (1080x1350) | story (1080x1920)
    players: pool.slice(0, 4),
    tagline: "¡A POR LOS 3 PUNTOS!",
    customBg: null,    // DataURL opcional si el admin sube una imagen IA propia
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

  const pIds = (st.players || []).slice(0, 4);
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
    // ======================== 1. DK VS MASCOTA (COLISEO DE FUEGO IA) ========================
    const bgImg = st.customBg
      ? await loadImg(st.customBg)
      : (await loadImg(`posters/arena-${rivalSlug}.jpg?v=69`))
        || (await loadImg("posters/arena-dk.jpg?v=69"))
        || (await loadImg("posters/bg-stadium.jpg?v=69"));

    if (bgImg) {
      drawCover(ctx, bgImg, 0, 0, W, H, false);
    } else {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, "#0b111d"); g.addColorStop(0.6, "#3b1108"); g.addColorStop(1, "#120402");
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    if (!st.customBg && !(await loadImg(`posters/arena-${rivalSlug}.jpg?v=69`)) && !(await loadImg("posters/arena-dk.jpg?v=69"))) {
      // Tinte épico de fuego + 2 retratos IA en el centro hasta que se genere/suba arte de mascota
      const fireOv = ctx.createLinearGradient(0, 0, 0, H);
      fireOv.addColorStop(0, "rgba(10, 12, 22, 0.55)");
      fireOv.addColorStop(0.55, "rgba(180, 45, 10, 0.35)");
      fireOv.addColorStop(1, "rgba(255, 100, 10, 0.55)");
      ctx.fillStyle = fireOv; ctx.fillRect(0, 0, W, H);
      const midY = st.format === "story" ? 410 : 330;
      const midH = H - midY - (st.format === "story" ? 360 : 280);
      const cw = (W - 112) / 2;
      [0, 1].forEach((i) => {
        const x = 44 + i * (cw + 24);
        ctx.save();
        roundRectPath(ctx, x, midY, cw, midH, 24);
        ctx.clip();
        if (pImgs[i]) drawCover(ctx, pImgs[i], x, midY, cw, midH, true);
        ctx.restore();
        ctx.save();
        roundRectPath(ctx, x, midY, cw, midH, 24);
        ctx.lineWidth = 3.5; ctx.strokeStyle = i === 0 ? "#ff6a00" : "#38bdf8"; ctx.stroke();
        ctx.restore();
      });
    }

    // Viñetas superior e inferior para legibilidad perfecta
    const topV = ctx.createLinearGradient(0, 0, 0, 390);
    topV.addColorStop(0, "rgba(6, 8, 14, 0.85)");
    topV.addColorStop(1, "rgba(6, 8, 14, 0)");
    ctx.fillStyle = topV;
    ctx.fillRect(0, 0, W, 390);

    const botV = ctx.createLinearGradient(0, H - 360, 0, H);
    botV.addColorStop(0, "rgba(8, 3, 2, 0)");
    botV.addColorStop(0.45, "rgba(8, 3, 2, 0.78)");
    botV.addColorStop(1, "rgba(8, 3, 2, 0.96)");
    ctx.fillStyle = botV;
    ctx.fillRect(0, H - 360, W, 360);

    const topY = st.format === "story" ? 210 : 165;
    drawCrestMedallion(ctx, leftCrest, 250, topY, 128, "#f5be35", "#0c121b");
    drawCrestMedallion(ctx, rightCrest, W - 250, topY, 128, "#38bdf8", "#0c121b");

    // VS llameante nítido entre los escudos
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "900 132px 'Bebas Neue', Impact, sans-serif";
    ctx.lineWidth = 12;
    ctx.strokeStyle = "#1c0500";
    ctx.shadowColor = "#ff6a00";
    ctx.shadowBlur = 18;
    const fireG = ctx.createLinearGradient(0, topY - 60, 0, topY + 60);
    fireG.addColorStop(0, "#fff5b8");
    fireG.addColorStop(0.5, "#ff9900");
    fireG.addColorStop(1, "#e62e00");
    ctx.strokeText("VS", W / 2, topY + 46);
    ctx.fillStyle = fireG;
    ctx.fillText("VS", W / 2, topY + 46);
    ctx.restore();

    // Pie de cartel nítido estilo @gameoveralcoy
    const footY = H - (st.format === "story" ? 240 : 180);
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
    // ======================== 2. MATCHDAY ORO ESTADIO PRO ========================
    const bgImg = st.customBg ? await loadImg(st.customBg) : await loadImg("posters/bg-stadium.jpg?v=69");
    if (bgImg) drawCover(ctx, bgImg, 0, 0, W, H, false);
    else {
      const g = ctx.createRadialGradient(W / 2, H * 0.25, 60, W / 2, H * 0.5, H * 0.85);
      g.addColorStop(0, "#194a33"); g.addColorStop(1, "#050d0a");
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    ctx.fillStyle = "rgba(5, 13, 10, 0.42)";
    ctx.fillRect(0, 0, W, H);

    const topPad = st.format === "story" ? 130 : 42;
    const gGold = ctx.createLinearGradient(0, topPad, 0, topPad + 240);
    gGold.addColorStop(0, "#fff6c2");
    gGold.addColorStop(0.5, "#f0b932");
    gGold.addColorStop(1, "#9a660c");

    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "900 250px 'Bebas Neue', Impact, sans-serif";
    ctx.fillStyle = gGold;
    ctx.shadowColor = "rgba(0,0,0,0.7)";
    ctx.shadowBlur = 18;
    ctx.fillText(roman, W / 2, topPad + 225);
    ctx.restore();

    drawCrestMedallion(ctx, leftCrest, 195, topPad + 145, 118, "#f0b932", "#091811");
    drawCrestMedallion(ctx, rightCrest, W - 195, topPad + 145, 118, "#28e07f", "#091811");

    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "900 132px 'Bebas Neue', Impact, sans-serif";
    ctx.fillStyle = gGold;
    ctx.shadowColor = "rgba(0,0,0,0.75)";
    ctx.shadowBlur = 12;
    ctx.fillText("MATCHDAY", W / 2, topPad + 355);
    ctx.font = "800 42px 'Bebas Neue', sans-serif";
    ctx.fillStyle = "#eef6f0";
    ctx.fillText(`${leftName}   VS   ${rightName}`, W / 2, topPad + 412);
    ctx.restore();

    const boxY = topPad + 442, boxX = 56, boxW = W - 112, boxH = 184;
    ctx.save();
    roundRectPath(ctx, boxX, boxY, boxW, boxH, 20);
    ctx.fillStyle = "rgba(6, 18, 12, 0.84)";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#e6b843";
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#f0c85a";
    ctx.font = "800 21px 'Inter', sans-serif";
    ctx.fillText("📅 FECHA", boxX + 34, boxY + 44);
    ctx.fillText("🕘 HORA", boxX + 34, boxY + 118);
    ctx.fillText("🏟️ INSTALACIÓN", boxX + 365, boxY + 44);
    ctx.fillText("📍 CAMPO", boxX + 365, boxY + 118);

    ctx.fillStyle = "#ffffff";
    ctx.font = "700 28px 'Inter', sans-serif";
    ctx.fillText(dateShort, boxX + 34, boxY + 80);
    ctx.fillText(timeTxt, boxX + 34, boxY + 154);
    ctx.font = "700 25px 'Inter', sans-serif";
    ctx.fillText(facility.slice(0, 32), boxX + 365, boxY + 80);
    ctx.fillText(court.slice(0, 32), boxX + 365, boxY + 154);
    ctx.restore();

    const botY = boxY + boxH + 28;
    const botH = H - botY - 82;
    const cardW = (W - 112 - 24) / 2;
    [0, 1].forEach((i) => {
      const x = 56 + i * (cardW + 24);
      ctx.save();
      roundRectPath(ctx, x, botY, cardW, botH, 24);
      ctx.clip();
      ctx.fillStyle = "#0a1218";
      ctx.fillRect(x, botY, cardW, botH);
      if (pImgs[i]) drawCover(ctx, pImgs[i], x, botY, cardW, botH, true);
      const fade = ctx.createLinearGradient(x, botY + botH * 0.72, x, botY + botH);
      fade.addColorStop(0, "rgba(5,13,10,0)");
      fade.addColorStop(1, "rgba(5,13,10,0.88)");
      ctx.fillStyle = fade;
      ctx.fillRect(x, botY, cardW, botH);
      ctx.restore();
      ctx.save();
      roundRectPath(ctx, x, botY, cardW, botH, 24);
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(240,179,35,0.6)";
      ctx.stroke();
      ctx.restore();
    });

    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "900 42px 'Bebas Neue', sans-serif";
    ctx.fillStyle = "#f5ce62";
    ctx.fillText(`${tagline} · ${jLabel}`, W / 2, H - 28);
    ctx.restore();
  } else if (st.style === "vice") {
    // ======================== 3. GTA VICE CITY PRO (SIN TAPAR CARAS) ========================
    const bgImg = st.customBg ? await loadImg(st.customBg) : await loadImg("posters/bg-arcade.jpg?v=69");
    if (bgImg) drawCover(ctx, bgImg, 0, 0, W, H, false);
    else {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, "#1c0836"); g.addColorStop(0.55, "#7e1869"); g.addColorStop(1, "#140724");
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    ctx.fillStyle = "rgba(14, 5, 28, 0.45)";
    ctx.fillRect(0, 0, W, H);

    // Cabecera limpia arriba: Escudos + MATCHDAY + JORNADA VIII (SIN TAPAR NINGUNA CARA!)
    const headY = st.format === "story" ? 135 : 42;
    drawCrestMedallion(ctx, leftCrest, 155, headY + 108, 102, "#ff4da6", "#120624");
    drawCrestMedallion(ctx, rightCrest, W - 155, headY + 108, 102, "#38bdf8", "#120624");

    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "900 118px 'Bebas Neue', Impact, sans-serif";
    ctx.lineWidth = 10;
    ctx.strokeStyle = "#0b0316";
    ctx.shadowColor = "rgba(255, 46, 147, 0.55)";
    ctx.shadowBlur = 12;
    const pinkG = ctx.createLinearGradient(0, headY, 0, headY + 110);
    pinkG.addColorStop(0, "#ffc2ea");
    pinkG.addColorStop(0.55, "#ff3b9a");
    pinkG.addColorStop(1, "#c8146b");
    ctx.strokeText("MATCHDAY", W / 2, headY + 104);
    ctx.fillStyle = pinkG;
    ctx.fillText("MATCHDAY", W / 2, headY + 104);

    ctx.font = "900 74px 'Bebas Neue', Impact, sans-serif";
    ctx.lineWidth = 8;
    const goldG = ctx.createLinearGradient(0, headY + 115, 0, headY + 195);
    goldG.addColorStop(0, "#fff4b0");
    goldG.addColorStop(0.55, "#f5be35");
    goldG.addColorStop(1, "#b5740a");
    ctx.shadowColor = "rgba(245, 190, 53, 0.45)";
    ctx.strokeText(`JORNADA ${roman}`, W / 2, headY + 184);
    ctx.fillStyle = goldG;
    ctx.fillText(`JORNADA ${roman}`, W / 2, headY + 184);
    ctx.restore();

    // 4 paneles de jugadores limpios 2x2 debajo de la cabecera
    const pad = 34, gap = 18;
    const gridTop = headY + 224;
    const boxH = 166;
    const gridH = H - gridTop - boxH - (st.format === "story" ? 190 : 120);
    const pw = (W - pad * 2 - gap) / 2;
    const ph = (gridH - gap) / 2;
    const borders = ["#ff4da6", "#38bdf8", "#f5be35", "#a855f7"];
    [0, 1, 2, 3].forEach((idx) => {
      const col = idx % 2, row = Math.floor(idx / 2);
      const x = pad + col * (pw + gap), y = gridTop + row * (ph + gap);
      ctx.save();
      roundRectPath(ctx, x, y, pw, ph, 20);
      ctx.clip();
      ctx.fillStyle = "#110820";
      ctx.fillRect(x, y, pw, ph);
      if (pImgs[idx]) drawCover(ctx, pImgs[idx], x, y, pw, ph, true);
      const tint = ctx.createLinearGradient(x, y + ph * 0.7, x, y + ph);
      tint.addColorStop(0, "rgba(18, 6, 36, 0)");
      tint.addColorStop(1, "rgba(18, 6, 36, 0.75)");
      ctx.fillStyle = tint;
      ctx.fillRect(x, y, pw, ph);
      ctx.restore();
      ctx.save();
      roundRectPath(ctx, x, y, pw, ph, 20);
      ctx.lineWidth = 4;
      ctx.strokeStyle = borders[idx];
      ctx.stroke();
      ctx.restore();
    });

    // Caja inferior de datos Vice City
    const boxY = gridTop + gridH + 22, boxX = 34, boxW = W - 68;
    ctx.save();
    roundRectPath(ctx, boxX, boxY, boxW, boxH, 22);
    ctx.fillStyle = "rgba(13, 5, 28, 0.92)";
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = "#ff4da6";
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#ff85c0";
    ctx.font = "800 22px 'Inter', sans-serif";
    ctx.fillText("FECHA", boxX + 30, boxY + 40);
    ctx.fillText("HORA", boxX + 30, boxY + 108);
    ctx.fillText("INSTALACIÓN", boxX + 320, boxY + 40);
    ctx.fillText("CAMPO", boxX + 320, boxY + 108);

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 34px 'Bebas Neue', sans-serif";
    ctx.fillText(dateShort, boxX + 30, boxY + 74);
    ctx.fillText(timeTxt, boxX + 30, boxY + 142);
    ctx.font = "800 26px 'Inter', sans-serif";
    ctx.fillText(facility.slice(0, 34), boxX + 320, boxY + 74);
    ctx.fillStyle = "#ffd166";
    ctx.fillText(court.slice(0, 34), boxX + 320, boxY + 142);

    ctx.textAlign = "center";
    ctx.font = "900 50px 'Bebas Neue', Impact, sans-serif";
    ctx.fillStyle = "#ffffff";
    ctx.fillText(tagline, W / 2, boxY + boxH + 60);
    ctx.restore();
  } else if (st.style === "arcade") {
    // ======================== 4. ARCADE GAME OVER (PLAYER 1 VS PLAYER 2) ========================
    const bgImg = st.customBg ? await loadImg(st.customBg) : await loadImg("posters/bg-arcade.jpg?v=69");
    if (bgImg) drawCover(ctx, bgImg, 0, 0, W, H, false);
    else { ctx.fillStyle = "#0e0620"; ctx.fillRect(0, 0, W, H); }
    ctx.fillStyle = "rgba(8, 4, 20, 0.52)";
    ctx.fillRect(0, 0, W, H);

    const topY = st.format === "story" ? 130 : 48;
    // Barra superior estilo máquina recreativa
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "800 30px 'Inter', sans-serif";
    ctx.fillStyle = "#38bdf8";
    ctx.fillText(`🕹️  INSERT COIN  ·  LEVEL ${roman}  ·  ${jLabel}  🕹️`, W / 2, topY + 34);
    ctx.font = "900 116px 'Bebas Neue', Impact, sans-serif";
    ctx.fillStyle = "#ffffff";
    ctx.lineWidth = 10;
    ctx.strokeStyle = "#e6196b";
    ctx.strokeText("GAME OVER MATCHDAY", W / 2, topY + 142);
    ctx.fillText("GAME OVER MATCHDAY", W / 2, topY + 142);
    ctx.restore();

    // Barras de vida P1 vs P2
    const barY = topY + 178;
    ctx.save();
    roundRectPath(ctx, 44, barY, 440, 34, 10);
    ctx.fillStyle = "#e6196b"; ctx.fill();
    roundRectPath(ctx, W - 484, barY, 440, 34, 10);
    ctx.fillStyle = "#0ea5e9"; ctx.fill();
    ctx.fillStyle = "#fff"; ctx.font = "800 20px 'Inter', sans-serif";
    ctx.textAlign = "left"; ctx.fillText(`P1 · ${leftName.slice(0, 18)}`, 58, barY + 24);
    ctx.textAlign = "right"; ctx.fillText(`${rightName.slice(0, 18)} · P2`, W - 58, barY + 24);
    ctx.restore();

    // 2 jugadores enfrentados + escudos en el centro
    const pTop = barY + 56;
    const pH = H - pTop - (st.format === "story" ? 360 : 285);
    const pW = (W - 112) / 2;
    [0, 1].forEach((i) => {
      const x = 44 + i * (pW + 24);
      ctx.save();
      roundRectPath(ctx, x, pTop, pW, pH, 22);
      ctx.clip();
      ctx.fillStyle = "#0b0918"; ctx.fillRect(x, pTop, pW, pH);
      if (pImgs[i]) drawCover(ctx, pImgs[i], x, pTop, pW, pH, true);
      ctx.restore();
      ctx.save();
      roundRectPath(ctx, x, pTop, pW, pH, 22);
      ctx.lineWidth = 4;
      ctx.strokeStyle = i === 0 ? "#e6196b" : "#38bdf8";
      ctx.stroke();
      ctx.restore();
    });

    // Escudos en las esquinas inferiores de cada panel + VS en el centro
    drawCrestMedallion(ctx, leftCrest, 150, pTop + pH - 95, 82, "#e6196b", "#0e0620");
    drawCrestMedallion(ctx, rightCrest, W - 150, pTop + pH - 95, 82, "#38bdf8", "#0e0620");

    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "900 130px 'Bebas Neue', Impact, sans-serif";
    ctx.lineWidth = 12;
    ctx.strokeStyle = "#0b0316";
    ctx.fillStyle = "#f5be35";
    ctx.strokeText("VS", W / 2, pTop + pH * 0.55);
    ctx.fillText("VS", W / 2, pTop + pH * 0.55);
    ctx.restore();

    // Pie retro
    const footY = H - (st.format === "story" ? 240 : 185);
    ctx.save();
    roundRectPath(ctx, 44, footY - 52, W - 88, 168, 20);
    ctx.fillStyle = "rgba(10, 5, 24, 0.9)";
    ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = "#f5be35"; ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff"; ctx.font = "900 58px 'Bebas Neue', sans-serif";
    ctx.fillText(dateLong, W / 2, footY + 12);
    ctx.fillStyle = "#38bdf8"; ctx.font = "800 32px 'Bebas Neue', sans-serif";
    ctx.fillText(`${facility.toUpperCase()} · ${court.toUpperCase()}`, W / 2, footY + 56);
    ctx.fillStyle = "#ff4da6"; ctx.font = "800 30px 'Bebas Neue', sans-serif";
    ctx.fillText(tagline, W / 2, footY + 96);
    ctx.restore();
  } else {
    // ======================== 5. NOCHE DE CHAMPIONS (BROADCAST EUROPEO) ========================
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#040d21");
    bg.addColorStop(0.5, "#0a1f44");
    bg.addColorStop(1, "#040a18");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Haces de luz diagonales Champions
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const g = ctx.createLinearGradient(i * 280, 0, i * 280 + 220, H * 0.7);
      g.addColorStop(0, "rgba(56, 189, 248, 0.16)");
      g.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(i * 290 - 40, 0);
      ctx.lineTo(i * 290 + 130, 0);
      ctx.lineTo(i * 290 + 380, H);
      ctx.lineTo(i * 290 + 160, H);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    const topY = st.format === "story" ? 130 : 48;
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "800 28px 'Inter', sans-serif";
    ctx.fillStyle = "#7dd3fc";
    ctx.fillText(`CUARTA DIVISIÓN · ${jLabel}`, W / 2, topY + 30);
    ctx.font = "900 132px 'Bebas Neue', Impact, sans-serif";
    ctx.fillStyle = "#ffffff";
    ctx.fillText("MATCHDAY", W / 2, topY + 146);
    ctx.restore();

    // 3 jugadores hero en abanico limpio
    const midY = topY + 185;
    const midH = H - midY - (st.format === "story" ? 450 : 370);
    const cw = (W - 104) / 3;
    [0, 1, 2].forEach((i) => {
      const x = 40 + i * (cw + 12);
      const y = i === 1 ? midY - 18 : midY + 14;
      const h = i === 1 ? midH + 18 : midH - 20;
      ctx.save();
      roundRectPath(ctx, x, y, cw, h, 22);
      ctx.clip();
      ctx.fillStyle = "#08142b"; ctx.fillRect(x, y, cw, h);
      if (pImgs[i]) drawCover(ctx, pImgs[i], x, y, cw, h, true);
      const fd = ctx.createLinearGradient(x, y + h * 0.72, x, y + h);
      fd.addColorStop(0, "rgba(4,10,24,0)"); fd.addColorStop(1, "rgba(4,10,24,0.88)");
      ctx.fillStyle = fd; ctx.fillRect(x, y, cw, h);
      ctx.restore();
      ctx.save();
      roundRectPath(ctx, x, y, cw, h, 22);
      ctx.lineWidth = 3;
      ctx.strokeStyle = i === 1 ? "#f0b323" : "rgba(125, 211, 252, 0.5)";
      ctx.stroke();
      ctx.restore();
    });

    // Tarjeta broadcast inferior estilo Champions con los 2 escudos
    const cardY = H - (st.format === "story" ? 390 : 325);
    ctx.save();
    roundRectPath(ctx, 44, cardY, W - 88, 245, 26);
    ctx.fillStyle = "rgba(6, 16, 38, 0.92)";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(125, 211, 252, 0.55)";
    ctx.stroke();
    ctx.restore();

    drawCrestMedallion(ctx, leftCrest, 155, cardY + 100, 76, "#f0b323", "#071329");
    drawCrestMedallion(ctx, rightCrest, W - 155, cardY + 100, 76, "#38bdf8", "#071329");

    ctx.save();
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 44px 'Bebas Neue', sans-serif";
    ctx.fillText(`${leftName}  VS  ${rightName}`, W / 2, cardY + 78);
    ctx.fillStyle = "#f5ce62";
    ctx.font = "900 48px 'Bebas Neue', sans-serif";
    ctx.fillText(dateLong, W / 2, cardY + 134);
    ctx.fillStyle = "#bae6fd";
    ctx.font = "700 26px 'Inter', sans-serif";
    ctx.fillText(`${facility} · ${court}`, W / 2, cardY + 184);
    ctx.fillStyle = "#7dd3fc";
    ctx.font = "900 34px 'Bebas Neue', sans-serif";
    ctx.fillText(tagline, W / 2, cardY + 230);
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
    ["arena", "🦍 DK vs Mascota"],
    ["gold", "🏆 Matchday Oro"],
    ["vice", "🌴 GTA Vice City"],
    ["arcade", "🕹️ Arcade Game Over"],
    ["champions", "🌌 Champions"],
  ];

  return `
    <div class="card hero">
      <div class="row-between">
        <h3>🎨 Generador de carteles Matchday</h3>
        <span class="tag gold">5 estilos HD</span>
      </div>
      <p class="muted small" style="margin:4px 0 10px">
        Detecta automáticamente el próximo partido, monta los escudos limpios en medallón y genera el cartel en HD.${rivalMascot ? ` <br>✨ <b>Mascota rival detectada:</b> ${esc(rivalMascot)}` : ""}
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

      ${st.style !== "arena" ? `
        <div class="row-between" style="margin-top:12px">
          <label style="margin:0">👥 Protagonistas (${st.players.length}/4)</label>
          <button type="button" class="btn sm" data-act="poster-rand">🎲 Aleatorios</button>
        </div>
        <div class="perm-chips" style="margin-top:6px">
          ${pool.map((p) => {
            const on = st.players.includes(p.id);
            return `<button type="button" class="perm-chip ${on ? "on" : ""}" data-act="poster-player" data-id="${p.id}">${on ? "✓ " : ""}#${esc(p.number)} ${esc(p.name)}</button>`;
          }).join("")}
        </div>` : `
        <div class="lab-meta" style="margin-top:10px">
          <div>🦍 <b>Modo DK vs Mascota:</b> usa el arte IA de Coliseo de Fuego${rivalMascot ? ` (DK vs ${esc(rivalMascot)})` : ""}. También puedes subir un fondo IA propio abajo.</div>
        </div>`}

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
