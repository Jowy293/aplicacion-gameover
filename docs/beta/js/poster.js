// =====================================================================
//  GENERADOR DE CARTELES MATCHDAY HD (SOLO ADMINS) · Game Over FC
//  3 plantillas inspiradas en @gameoveralcoy:
//   - vice:  GTA Vice City Neón con 4 retratos IA de la plantilla
//   - gold:  Matchday Oro Estadio con número romano gigante + 2 jugadores
//   - arena: Coliseo de Fuego & Rayos con VS llameante + 3 jugadores
//  Formatos: Post Instagram 4:5 (1080x1350) y Story/WhatsApp 9:16 (1080x1920)
// =====================================================================
import { esc, toDate, fmtDay, fmtTime, cap } from "./utils.js?v=68";

const ROMANS = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV", "XVI", "XVII", "XVIII", "XIX", "XX", "XXI", "XXII", "XXIII", "XXIV", "XXV", "XXVI"];
const toRoman = (n) => ROMANS[Number(n)] || String(n || "");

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

function drawContain(ctx, img, cx, cy, size) {
  if (!img) return;
  const sc = Math.min(size / img.width, size / img.height);
  const w = img.width * sc, h = img.height * sc;
  ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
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

function drawCrestBadge(ctx, img, cx, cy, size, glow = "#f0b323") {
  ctx.save();
  ctx.shadowColor = glow;
  ctx.shadowBlur = 32;
  if (img) drawContain(ctx, img, cx, cy, size);
  ctx.restore();
}

function drawPalm(ctx, x, y, scale = 1, flip = 1, color = "#130724") {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale * flip, scale);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-12, 0);
  ctx.quadraticCurveTo(10, -110, 26, -210);
  ctx.lineTo(12, -210);
  ctx.quadraticCurveTo(-6, -110, -24, 0);
  ctx.closePath();
  ctx.fill();
  const fronds = [[-95, -230, -40, -245], [-85, -185, -35, -215], [105, -235, 55, -250], [100, -185, 55, -220], [15, -268, 22, -240], [-35, -265, -5, -240]];
  for (const [ex, ey, cx, cy] of fronds) {
    ctx.beginPath();
    ctx.moveTo(18, -208);
    ctx.quadraticCurveTo(cx, cy, ex, ey);
    ctx.quadraticCurveTo(cx, cy + 16, 18, -198);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawLightning(ctx, x0, y0, x1, y1, color = "#e6f7ff") {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.shadowColor = "#7ce8ff";
  ctx.shadowBlur = 22;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  const steps = 6;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const jx = (Math.sin(i * 7.3 + x0) * 34);
    ctx.lineTo(x0 + (x1 - x0) * t + jx, y0 + (y1 - y0) * t);
  }
  ctx.lineTo(x1, y1);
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
    style: "vice",     // vice | gold | arena
    format: "post",    // post (1080x1350) | story (1080x1920)
    players: pool.slice(0, 4),
    tagline: "¡A POR LOS 3 PUNTOS!",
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

  // Asegurar fuentes cargadas
  try { await document.fonts.ready; } catch (_) {}

  const goCrest = await loadImg("crests/game-over-fc.png");
  const rivCrestPath = m.crest || teamCrest(m.rival);
  const rivCrest = await loadImg(rivCrestPath);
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

  if (st.style === "vice") {
    // ======================== ESTILO 1: GTA VICE CITY ========================
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#1c0836");
    bg.addColorStop(0.45, "#7e1869");
    bg.addColorStop(0.75, "#f0586d");
    bg.addColorStop(1, "#140724");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // 4 paneles de jugadores (2x2)
    const pad = 26, gap = 20;
    const topY = st.format === "story" ? 130 : 32;
    const gridH = st.format === "story" ? 1280 : 980;
    const pw = (W - pad * 2 - gap) / 2;
    const ph = (gridH - gap) / 2;
    const panels = [
      [pad, topY, "#ff6b9d", "#ffb347"],
      [pad + pw + gap, topY, "#6d28d9", "#ec4899"],
      [pad, topY + ph + gap, "#f43f5e", "#f59e0b"],
      [pad + pw + gap, topY + ph + gap, "#0ea5e9", "#a855f7"],
    ];
    panels.forEach(([x, y, c1, c2], idx) => {
      ctx.save();
      roundRectPath(ctx, x, y, pw, ph, 20);
      ctx.clip();
      const g = ctx.createLinearGradient(x, y, x, y + ph);
      g.addColorStop(0, c1);
      g.addColorStop(1, c2);
      ctx.fillStyle = g;
      ctx.fillRect(x, y, pw, ph);
      drawPalm(ctx, x + (idx % 2 === 0 ? 55 : pw - 55), y + ph + 10, 1.05, idx % 2 === 0 ? 1 : -1, "rgba(22,6,40,0.42)");
      if (pImgs[idx]) {
        drawCover(ctx, pImgs[idx], x, y, pw, ph, true);
        // Sutil tinte neón inferior
        const tint = ctx.createLinearGradient(x, y + ph * 0.55, x, y + ph);
        tint.addColorStop(0, "rgba(236,72,153,0)");
        tint.addColorStop(1, "rgba(24,6,42,0.72)");
        ctx.fillStyle = tint;
        ctx.fillRect(x, y, pw, ph);
      }
      ctx.restore();
      ctx.save();
      roundRectPath(ctx, x, y, pw, ph, 20);
      ctx.lineWidth = 7;
      ctx.strokeStyle = "#090412";
      ctx.stroke();
      ctx.restore();
    });

    // Centro: MATCHDAY rosa neón + número romano dorado + JORNADA + 2 escudos
    const midY = topY + gridH * 0.5;
    // Banda oscura sutil tras el título
    const band = ctx.createRadialGradient(W / 2, midY, 40, W / 2, midY, 540);
    band.addColorStop(0, "rgba(18,5,34,0.86)");
    band.addColorStop(1, "rgba(18,5,34,0)");
    ctx.fillStyle = band;
    ctx.fillRect(0, midY - 260, W, 520);

    // Escudos laterales
    drawCrestBadge(ctx, leftCrest, 185, midY + 45, 225, "#ff4da6");
    drawCrestBadge(ctx, rightCrest, W - 185, midY + 45, 225, "#38bdf8");

    // MATCHDAY texto estilo GTA
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "900 132px 'Bebas Neue', Impact, sans-serif";
    ctx.lineWidth = 18;
    ctx.strokeStyle = "#0b0316";
    ctx.shadowColor = "#ff2e93";
    ctx.shadowBlur = 28;
    ctx.strokeText("MATCHDAY", W / 2, midY - 58);
    const pinkG = ctx.createLinearGradient(0, midY - 165, 0, midY - 55);
    pinkG.addColorStop(0, "#ff99df");
    pinkG.addColorStop(0.55, "#ff3b9a");
    pinkG.addColorStop(1, "#c8146b");
    ctx.fillStyle = pinkG;
    ctx.fillText("MATCHDAY", W / 2, midY - 58);
    ctx.restore();

    // Número romano gigante dorado
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "900 220px 'Bebas Neue', Impact, sans-serif";
    ctx.lineWidth = 16;
    ctx.strokeStyle = "#160726";
    ctx.shadowColor = "#f0b323";
    ctx.shadowBlur = 26;
    ctx.strokeText(roman, W / 2, midY + 128);
    const goldG = ctx.createLinearGradient(0, midY - 40, 0, midY + 135);
    goldG.addColorStop(0, "#fff2a8");
    goldG.addColorStop(0.5, "#f5be35");
    goldG.addColorStop(1, "#a86b08");
    ctx.fillStyle = goldG;
    ctx.fillText(roman, W / 2, midY + 128);

    ctx.font = "900 76px 'Bebas Neue', Impact, sans-serif";
    ctx.lineWidth = 12;
    ctx.strokeText("JORNADA", W / 2, midY + 195);
    ctx.fillText("JORNADA", W / 2, midY + 195);
    ctx.restore();

    // Caja inferior estilo Vice City con fecha, hora, pabellón
    const boxY = H - (st.format === "story" ? 370 : 285);
    const boxW = W - 84, boxH = 175, boxX = 42;
    ctx.save();
    roundRectPath(ctx, boxX, boxY, boxW, boxH, 24);
    ctx.fillStyle = "rgba(13, 5, 28, 0.9)";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#ff4da6";
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#ff85c0";
    ctx.font = "800 24px 'Inter', sans-serif";
    ctx.fillText("FECHA", boxX + 34, boxY + 42);
    ctx.fillText("HORA", boxX + 34, boxY + 114);
    ctx.fillText("INSTALACIÓN", boxX + 350, boxY + 42);
    ctx.fillText("CAMPO", boxX + 350, boxY + 114);

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 36px 'Bebas Neue', sans-serif";
    ctx.fillText(dateShort, boxX + 34, boxY + 78);
    ctx.fillText(timeTxt, boxX + 34, boxY + 150);
    ctx.font = "800 28px 'Inter', sans-serif";
    ctx.fillText(facility.slice(0, 32), boxX + 350, boxY + 78);
    ctx.fillStyle = "#ffd166";
    ctx.fillText(court.slice(0, 32), boxX + 350, boxY + 150);

    // Tagline abajo
    ctx.textAlign = "center";
    ctx.font = "900 56px 'Bebas Neue', Impact, sans-serif";
    ctx.fillStyle = "#ffffff";
    ctx.shadowColor = "#ff2e93";
    ctx.shadowBlur = 18;
    ctx.fillText(tagline, W / 2, boxY + boxH + 66);
    ctx.restore();
  } else if (st.style === "gold") {
    // ======================== ESTILO 2: MATCHDAY ORO ESTADIO ========================
    const bg = ctx.createRadialGradient(W / 2, H * 0.25, 60, W / 2, H * 0.5, H * 0.85);
    bg.addColorStop(0, "#194a33");
    bg.addColorStop(0.5, "#0b2419");
    bg.addColorStop(1, "#050d0a");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Chispas doradas sutiles
    ctx.save();
    for (let i = 0; i < 65; i++) {
      const sx = ((i * 197) % W), sy = ((i * 311) % H);
      const sr = 1.5 + (i % 4);
      ctx.fillStyle = `rgba(245, 206, 98, ${0.18 + (i % 5) * 0.12})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    const topPad = st.format === "story" ? 130 : 48;
    // Número romano gigante en oro
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "900 290px 'Bebas Neue', Impact, sans-serif";
    const gGold = ctx.createLinearGradient(0, topPad, 0, topPad + 270);
    gGold.addColorStop(0, "#fff3b8");
    gGold.addColorStop(0.45, "#f0b932");
    gGold.addColorStop(1, "#8c5c0c");
    ctx.fillStyle = gGold;
    ctx.shadowColor = "rgba(240, 179, 35, 0.55)";
    ctx.shadowBlur = 35;
    ctx.fillText(roman, W / 2, topPad + 245);
    ctx.restore();

    // Escudos a ambos lados del número romano
    drawCrestBadge(ctx, leftCrest, 205, topPad + 150, 250, "#f0b323");
    drawCrestBadge(ctx, rightCrest, W - 205, topPad + 150, 250, "#28e07f");

    // MATCHDAY
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "900 148px 'Bebas Neue', Impact, sans-serif";
    ctx.fillStyle = gGold;
    ctx.shadowColor = "rgba(0,0,0,0.65)";
    ctx.shadowBlur = 18;
    ctx.fillText("MATCHDAY", W / 2, topPad + 388);

    // Enfrentamiento
    ctx.font = "800 44px 'Bebas Neue', sans-serif";
    ctx.fillStyle = "#eef6f0";
    ctx.fillText(`${leftName}  VS  ${rightName}`, W / 2, topPad + 448);
    ctx.restore();

    // Caja dorada de datos
    const boxY = topPad + 480, boxX = 64, boxW = W - 128, boxH = 190;
    ctx.save();
    roundRectPath(ctx, boxX, boxY, boxW, boxH, 20);
    ctx.fillStyle = "rgba(7, 20, 14, 0.78)";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#e6b843";
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#f0c85a";
    ctx.font = "800 22px 'Inter', sans-serif";
    ctx.fillText("📅 FECHA", boxX + 34, boxY + 46);
    ctx.fillText("🕘 HORA", boxX + 34, boxY + 122);
    ctx.fillText("🏟️ INSTALACIÓN", boxX + 380, boxY + 46);
    ctx.fillText("📍 CAMPO", boxX + 380, boxY + 122);

    ctx.fillStyle = "#ffffff";
    ctx.font = "700 30px 'Inter', sans-serif";
    ctx.fillText(dateShort, boxX + 34, boxY + 84);
    ctx.fillText(timeTxt, boxX + 34, boxY + 160);
    ctx.font = "700 26px 'Inter', sans-serif";
    ctx.fillText(facility.slice(0, 30), boxX + 380, boxY + 84);
    ctx.fillText(court.slice(0, 30), boxX + 380, boxY + 160);
    ctx.restore();

    // 2 retratos IA grandes abajo estilo broadcast
    const botY = boxY + boxH + 34;
    const botH = H - botY - 82;
    const cardW = (W - 128 - 24) / 2;
    [0, 1].forEach((i) => {
      const x = 64 + i * (cardW + 24);
      ctx.save();
      roundRectPath(ctx, x, botY, cardW, botH, 24);
      ctx.clip();
      ctx.fillStyle = "#0a1218";
      ctx.fillRect(x, botY, cardW, botH);
      if (pImgs[i]) drawCover(ctx, pImgs[i], x, botY, cardW, botH, true);
      const fade = ctx.createLinearGradient(x, botY + botH * 0.65, x, botY + botH);
      fade.addColorStop(0, "rgba(5,13,10,0)");
      fade.addColorStop(1, "rgba(5,13,10,0.9)");
      ctx.fillStyle = fade;
      ctx.fillRect(x, botY, cardW, botH);
      ctx.restore();
      ctx.save();
      roundRectPath(ctx, x, botY, cardW, botH, 24);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "rgba(240,179,35,0.5)";
      ctx.stroke();
      ctx.restore();
    });

    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "900 44px 'Bebas Neue', sans-serif";
    ctx.fillStyle = "#f5ce62";
    ctx.fillText(`${tagline} · ${jLabel}`, W / 2, H - 28);
    ctx.restore();
  } else {
    // ======================== ESTILO 3: ARENA / COLISEO DE FUEGO ========================
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#0b111d");
    bg.addColorStop(0.45, "#1d121e");
    bg.addColorStop(0.75, "#4d140a");
    bg.addColorStop(1, "#180603");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Resplandor de lava inferior
    const lava = ctx.createRadialGradient(W / 2, H * 0.88, 60, W / 2, H * 0.88, 680);
    lava.addColorStop(0, "rgba(255, 120, 20, 0.72)");
    lava.addColorStop(0.55, "rgba(220, 45, 10, 0.35)");
    lava.addColorStop(1, "rgba(20, 4, 2, 0)");
    ctx.fillStyle = lava;
    ctx.fillRect(0, 0, W, H);

    // Rayos eléctricos arriba
    drawLightning(ctx, 130, 0, 70, 390);
    drawLightning(ctx, W - 140, 0, W - 65, 370);
    drawLightning(ctx, W / 2 + 120, 0, W / 2 + 40, 290);

    const topPad = st.format === "story" ? 130 : 46;
    // Dos escudos enormes arriba
    drawCrestBadge(ctx, leftCrest, 280, topPad + 165, 290, "#ff6a00");
    drawCrestBadge(ctx, rightCrest, W - 280, topPad + 165, 290, "#ff2e93");

    // 3 jugadores épicos en fila central
    const midY = topPad + 340;
    const midH = st.format === "story" ? 860 : 560;
    const cw = (W - 96) / 3;
    [0, 1, 2].forEach((i) => {
      const x = 36 + i * (cw + 12);
      const y = i === 1 ? midY - 24 : midY + 14;
      const h = i === 1 ? midH + 24 : midH - 28;
      ctx.save();
      roundRectPath(ctx, x, y, cw, h, 24);
      ctx.clip();
      ctx.fillStyle = "#0a1016";
      ctx.fillRect(x, y, cw, h);
      if (pImgs[i]) drawCover(ctx, pImgs[i], x, y, cw, h, true);
      const fireF = ctx.createLinearGradient(x, y + h * 0.62, x, y + h);
      fireF.addColorStop(0, "rgba(255,90,0,0)");
      fireF.addColorStop(1, "rgba(255,75,0,0.58)");
      ctx.fillStyle = fireF;
      ctx.fillRect(x, y, cw, h);
      ctx.restore();
      ctx.save();
      roundRectPath(ctx, x, y, cw, h, 24);
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = i === 1 ? "#ffb703" : "rgba(255, 115, 29, 0.7)";
      ctx.stroke();
      ctx.restore();
    });

    // VS llameante superpuesto
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "900 185px 'Bebas Neue', Impact, sans-serif";
    ctx.lineWidth = 16;
    ctx.strokeStyle = "#2b0600";
    ctx.shadowColor = "#ff6a00";
    ctx.shadowBlur = 35;
    const fireG = ctx.createLinearGradient(0, midY - 20, 0, midY + 160);
    fireG.addColorStop(0, "#fff5b8");
    fireG.addColorStop(0.5, "#ff9100");
    fireG.addColorStop(1, "#d92600");
    ctx.strokeText("VS", W / 2, topPad + 230);
    ctx.fillStyle = fireG;
    ctx.fillText("VS", W / 2, topPad + 230);
    ctx.restore();

    // Fecha, pabellón y jornada abajo
    const footY = H - (st.format === "story" ? 270 : 205);
    ctx.save();
    ctx.textAlign = "center";
    ctx.shadowColor = "#000";
    ctx.shadowBlur = 18;
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 68px 'Bebas Neue', Impact, sans-serif";
    ctx.fillText(dateLong, W / 2, footY);
    ctx.fillStyle = "#ffd166";
    ctx.font = "800 38px 'Bebas Neue', sans-serif";
    ctx.fillText(`${facility.toUpperCase()} · ${court.toUpperCase()}`, W / 2, footY + 52);
    ctx.fillStyle = "#ff8fa3";
    ctx.font = "800 36px 'Bebas Neue', sans-serif";
    ctx.fillText(`${jLabel} · ${tagline}`, W / 2, footY + 100);
    ctx.restore();
  }
}

export function renderPosterAdminView(ctx) {
  const { S, sortedPlayers, isStaff } = ctx;
  const st = defaultPosterState(S, sortedPlayers, isStaff);
  const matches = [...S.matches].sort((a, b) => (a.jornada || 99) - (b.jornada || 99));
  const curM = matches.find((m) => m.id === st.matchId) || matches[0];
  const pool = sortedPlayers().filter((p) => !isStaff(p) && /^\d+$/.test(String(p.number || "").trim()));
  const styles = [
    ["vice", "🌴 GTA Vice City"],
    ["gold", "🏆 Matchday Oro"],
    ["arena", "🔥 Arena de Fuego"],
  ];

  return `
    <div class="card hero">
      <div class="row-between">
        <h3>🎨 Generador de carteles Matchday</h3>
        <span class="tag gold">HD Instagram</span>
      </div>
      <p class="muted small" style="margin:4px 0 10px">Detecta automáticamente el próximo partido, monta los escudos oficiales y vuestros retratos IA y descarga el cartel listo para subir a redes.</p>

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

      <div class="row-between" style="margin-top:12px">
        <label style="margin:0">👥 Protagonistas (${st.players.length}/4)</label>
        <button type="button" class="btn sm" data-act="poster-rand">🎲 Aleatorios</button>
      </div>
      <div class="perm-chips" style="margin-top:6px">
        ${pool.map((p) => {
          const on = st.players.includes(p.id);
          return `<button type="button" class="perm-chip ${on ? "on" : ""}" data-act="poster-player" data-id="${p.id}">${on ? "✓ " : ""}#${esc(p.number)} ${esc(p.name)}</button>`;
        }).join("")}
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
