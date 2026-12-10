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
import { esc, toDate, fmtDay, fmtTime, cap, slug } from "./utils.js?v=79";

export const STYLE_MAX_PLAYERS = {
  gold: 5, vice: 6, squad: 8, champions: 5, arcade: 4, arena: 0,
  press: 5, fireice: 6, cinema: 4, comic: 6, cabinet: 2,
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
    mode: "previa",    // previa | post
    matchId: nextM?.id || "",
    postMatchId: [...S.matches].reverse().find((m) => m.golesGO != null && m.golesRival != null)?.id || "",
    tone: "manolo",    // manolo | gamer | champagne | chiringuito | cine | prensa | epica | vacile
    chronSeed: 0,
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

export function buildAiPromptForMatch(m, st = null, S = null) {
  if (!m) return "";
  const k = slug(m.rival || "");
  const mascotEs = RIVAL_MASCOTS[k]?.name || `una mascota guerrera inspirada en el equipo ${m.rival}`;
  const d = toDate(m.date);
  const fecha = d ? cap(fmtDay(d)).toUpperCase() : "PRÓXIMAMENTE";
  const hora = d && m.timeKnown ? `${fmtTime(d)}h` : "HORA POR CONFIRMAR";
  const lugar = (m.venue || "POLIDEPORTIVO POR CONFIRMAR").toUpperCase();
  const jornada = m.jornada ? `JORNADA ${m.jornada}` : "LIGA COMARCAL";
  const left = m.isHome !== false ? "GAME OVER FC ALCOY" : String(m.rival || "").toUpperCase();
  const right = m.isHome !== false ? String(m.rival || "").toUpperCase() : "GAME OVER FC ALCOY";

  if (st?.style === "cabinet") {
    const homeTeamName = m.isHome !== false ? "Game Over FC" : (m.rival || "");
    const homeRow = (S?.clas?.teams || []).find((t) => slug(t.name) === slug(homeTeamName) || (m.isHome !== false && /game\s*over/i.test(t.name)));
    const pts = homeRow?.pts ?? 0;
    const p1 = S?.players?.get(st.players?.[0]);
    const p2 = S?.players?.get(st.players?.[1]);
    const p1Txt = p1 ? `"${String(p1.name).toUpperCase()}" con el dorsal "${p1.number}"` : `"YOSHI" con el dorsal "9"`;
    const p2Txt = p2 ? `"${String(p2.name).toUpperCase()}" con el dorsal "${p2.number}"` : `"JOWY" con el dorsal "22"`;
    return `Crea un cartel fotográfico hiperrealista de partido de fútbol sala (formato vertical 4:5 para Instagram) estilo fotografía cinematográfica en una sala oscura de recreativas.
- En primer plano (izquierda y derecha): 2 jugadores jóvenes vistos de espaldas jugando a una máquina recreativa retro con joystick rojo y botones iluminados entre ambos. Ambos llevan la camiseta negra de GAME OVER FC con mangas de grietas magenta fucsia y cuello blanco:
  · Jugador izquierdo: en la espalda pone ${p1Txt}.
  · Jugador derecho: en la espalda pone ${p2Txt}.
- En la marquesina luminosa superior de la máquina: "GAME OVER NIGHTS" en oro con estrellas y focos de estadio.
- En la pantalla CRT retro pixel-art (estilo 16-bit con sutil reflejo de cristal):
  · Arriba de la pantalla: "${fecha}  ·  ${lugar}  ·  ${hora}"
  · En el centro: los escudos pixel-art de "${left}" y "${right}" sobre un estadio pixelado con 2 jugadores 16-bit y un balón en césped verde.
  · Abajo izquierda de la pantalla en grande: "${pts} PTS"
  · Abajo centro de la pantalla: "${jornada}"`;
  }

  return `Crea un cartel épico de partido de fútbol sala (formato vertical 4:5 para Instagram) estilo ilustración de videojuego dentro de un Coliseo Romano oscuro de noche con grietas de lava naranja en el suelo y rayos eléctricos en el cielo tormentoso.
- A la izquierda: un gorila musculoso estilo Donkey Kong con la camiseta negra de mangas con grietas magenta y corbata roja de GAME OVER FC, envuelto en llamas doradas y en postura de combate.
- A la derecha: ${mascotEs} representando a ${m.rival}, en postura desafiante.
- En el centro: un balón de fútbol sala Joma en el suelo y un enorme "VS" en llamas entre ambos.
- Arriba: espacio épico con los nombres "${left}" vs "${right}".
- Abajo en tipografía blanca grande, muy legible y sin faltas de ortografía, escribe exactamente:
  ${fecha} - ${hora}
  ${lugar}
  ${jornada}`;
}

export function buildMatchChronicle(m, ctxApp, tone = "manolo", seed = 0) {
  if (!m || m.golesGO == null || m.golesRival == null) return "";
  const { S, pname, matchRatings } = ctxApp;
  const us = Number(m.golesGO), them = Number(m.golesRival);
  const res = us > them ? "win" : us < them ? "loss" : "draw";
  const isHome = m.isHome !== false;
  const left = isHome
    ? `GAME OVER ALCOY ${us}-${them} ${String(m.rival || "").toUpperCase()}`
    : `${String(m.rival || "").toUpperCase()} ${them}-${us} GAME OVER ALCOY`;
  const jTxt = m.jornada ? `Jornada ${m.jornada}` : "Liga Comarcal";
  const d = toDate(m.date);
  const venue = m.venue || "la pista";
  let salt = Math.abs((seed || 0) * 13 + (m.jornada || 1) * 7 + us * 3 + them);
  const pick = (arr, extra = 0) => arr[Math.abs(salt + extra) % arr.length];

  const scorers = Object.entries(m.goals || {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const cards = Object.entries(m.cards || {}).filter(([, c]) => (c?.y || 0) > 0 || (c?.r || 0) > 0);
  const rats = matchRatings ? matchRatings(m.id) : {};
  const mvpEntry = Object.entries(rats).filter(([, v]) => v.avg != null).sort((a, b) => b[1].avg - a[1].avg)[0];
  const mvpName = mvpEntry ? pname(mvpEntry[0]) : null;
  const mvpScore = mvpEntry ? mvpEntry[1].avg.toFixed(1).replace(".", ",") : null;

  // Mapear nombre completo del acta -> nombre de camiseta del equipo
  const normTxt = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const findGoNick = (fullName) => {
    const fn = normTxt(fullName);
    for (const p of S.players.values()) {
      const pf = normTxt(p.fullName || "");
      const pn = normTxt(p.name || "");
      if ((pf && (pf === fn || fn.includes(pf) || pf.includes(fn))) || (pn && fn.includes(pn))) return p.name;
    }
    return String(fullName || "").split(" ")[0].toUpperCase();
  };

  // Extraer línea temporal real minuto a minuto desde el acta de S.leagueCal
  let timeline = [];
  let rivalCards = { y: 0, r: 0 };
  if (S.leagueCal?.jornadas) {
    for (const j of S.leagueCal.jornadas) {
      const lm = (j.matches || []).find((x) => (m.matchUrl && x.url === m.matchUrl) || (x.isGameOver && j.numero === m.jornada));
      if (lm?.acta) {
        const goList = isHome ? (lm.acta.home || []) : (lm.acta.away || []);
        const rvList = isHome ? (lm.acta.away || []) : (lm.acta.home || []);
        for (const e of goList) {
          const nick = findGoNick(e.n);
          for (const minStr of (e.m || [])) {
            const min = parseInt(minStr, 10) || 0;
            timeline.push({ min, team: "go", who: nick });
          }
        }
        for (const e of rvList) {
          rivalCards.y += Number(e.y || 0);
          rivalCards.r += Number(e.r || 0);
          for (const minStr of (e.m || [])) {
            const min = parseInt(minStr, 10) || 0;
            timeline.push({ min, team: "rv", who: e.n || m.rival });
          }
        }
        break;
      }
    }
  }
  timeline.sort((a, b) => a.min - b.min);

  // Bancos de comentarios con chicha estilo @gameoveralcoy
  const goalJokes1 = [
    (w, min, sc) => `⚽ ${min}' ¡¡GOL DE ${w}!! (${sc}) Misil teledirigido que todavía está vibrando la red 🚀`,
    (w, min, sc) => `⚽ ${min}' ¡¡${w} ENCHUFA!! (${sc}) Fútbol champagne y a callar bocas en ${venue} 🥂`,
    (w, min, sc) => `⚽ ${min}' ¡¡GOOOOL DE ${w}!! (${sc}) Cuando la engancha así no la para ni el portero del FIFA 🎮🔥`,
    (w, min, sc) => `⚽ ${min}' ¡¡APARECE ${w}!! (${sc}) Definición con smoking y pajarita 🎯`,
    (w, min, sc) => `⚽ ${min}' ¡¡${w} PARA DENTRO!! (${sc}) Pase de temporada premium desbloqueado 🔓⚽`,
  ];
  const goalJokes2 = [
    (w, min, sc) => `⚽ ${min}' ¡¡${w} OTRA VEZ!! (${sc}) Doblete en modo bestia, caños para todos y goles para todos ⚡🔥`,
    (w, min, sc) => `⚽ ${min}' ¡¡DOBLETE DE ${w}!! (${sc}) Está en racha, Paco, ¡renuévamelo ya antes de que se lo lleve Primera! ✍️🔥`,
    (w, min, sc) => `⚽ ${min}' ¡¡SEGUNDO DE ${w}!! (${sc}) Combo ×2 activado, hoy duerme con el balón ⚽⚡`,
  ];
  const goalJokes3 = [
    (w, min, sc) => `⚽ ${min}' ¡¡HAT-TRICK DE ${w}!! (${sc}) ¡Paco, apaga y vámonos! Balón firmado y a pagar la ronda 🎩🍾🔥`,
    (w, min, sc) => `⚽ ${min}' ¡¡LOCURA DE ${w}!! (${sc}) Tres chicharros como tres soles, modo leyenda desbloqueado 👑🔥`,
  ];
  const rvEarlyJokes = [
    (min, sc) => `Minuto ${min}': gol de ellos (${sc}). Aún había gente atándose las botas, Paco 😅`,
    (min, sc) => `Minuto ${min}': se adelantan (${sc}). Nada nuevo, al Game Over le gusta empezar en modo difícil 🎮`,
  ];
  const rvMidJokes = [
    (min, sc) => `${min}': marca ${m.rival} (${sc}). Toca remangarse y apretar los dientes.`,
    (min, sc) => `${min}': golpe del rival (${sc}). ¡Nadie dijo que esto fuera fácil, Manolo!`,
    (min, sc) => `${min}': gol de ellos (${sc}). Partido de locos con más giros que una telenovela.`,
  ];
  const rvLateJokes = [
    (min, sc) => `${min}': gol de ellos sobre la bocina (${sc}). ¡Qué drama en ${venue}, Paco! 😭`,
    (min, sc) => `${min}': golpe durísimo al final (${sc}). Cuando ya olía a gloria nos cayó el jarro de agua fría.`,
  ];
  const yellowJokes = [
    (w) => `🟨 Amarilla para ${w}. No tiene remedio, Paco, le pesa la pierna más que la conciencia 😂`,
    (w) => `🟨 Amarilla para ${w}. Tradición familiar. ¿Alguien tiene el correo de la federación? 📩😂`,
    (w) => `🟨 Amarilla para ${w} para que nadie se quede sin cromo en el álbum 📒🟨`,
    (w) => `🟨 Amarilla para ${w}. Entrada con cariño… pero el árbitro no entendió el gesto 🤷‍♂️😂`,
    (w) => `🟨 Amarilla para ${w}. El tesorero frotándose las manos mirando la hucha de la cena 🐷💸`,
    (w) => `🟨 Amarilla para ${w}. Si no se lleva una tarjeta parece que no ha jugado el partido 😂`,
  ];
  const redJokes = [
    (w) => `🟥 ¡ROJA PARA ${w}! Speedrun a la ducha antes que nadie, Paco. Agua caliente asegurada 🚿🟥`,
    (w) => `🟥 ¡EXPULSADO ${w}! Ni el VAR nos salva de esta, directo al vestuario a preparar la cena 😂🟥`,
  ];

  const lines = [];
  if (tone === "manolo") {
    lines.push(`🎮 ${left} 🎮`);
    lines.push(res === "win" ? `LEVEL CLEARED! 🏆` : res === "draw" ? `EMPATE DE INFARTO ⚖️` : `INSERT COIN 🪙`);
    lines.push(``);
    lines.push(`—Manolo, ¿qué tenemos hoy en ${venue}?`);
    lines.push(res === "win"
      ? pick([
          `—Fútbol champagne, caños y +3 puntos para casa, Paco. El Game Over en modo historia.`,
          `—Exhibición, Paco. Hoy hasta los de la grada pedían autógrafos en ${venue}.`,
          `—Una masterclass de las que se estudian en Alcoy, Paco. Puro caviar.`,
        ])
      : res === "draw"
      ? pick([
          `—Un punto sudado con sangre, sudor y alguna que otra ruleta en ${venue}, Paco.`,
          `—Montaña rusa con final abierto, Paco. Nadie se aburre viendo al Game Over.`,
        ])
      : pick([
          `—Goles, tarjetas y tragedia griega, Paco. Un fin de semana normal en el Game Over.`,
          `—De todo menos tranquilidad, Paco. Si nos dan un partido aburrido no sabemos qué hacer.`,
          `—Drama puro y duro, Paco. Pero oye, ¡qué bien nos lo pasamos sufriendo!`,
        ]));
  } else if (tone === "champagne") {
    lines.push(`🥂 ${left} 🥂`);
    lines.push(`FÚTBOL CHAMPAGNE · ${jTxt.toUpperCase()}`);
    lines.push(``);
    lines.push(res === "win"
      ? pick([
          `Pase de temporada premium en ${venue}: ruleta, bicicleta, croqueta y los 3 puntos en el bolsillo. 🎩⚽`,
          `Caviar puro en la pista de ${venue}. Hoy jugamos con smoking y la equipación negra. 🖤🩷`,
        ])
      : res === "draw"
      ? `Reparto de puntos en ${venue}, pero en estilo y clase seguimos invictos. 🥂✨`
      : `Se escaparon los puntos en ${venue}, pero el espectáculo no nos lo quita nadie. Fútbol champagne aunque duela. 🥂🔥`);
  } else if (tone === "chiringuito") {
    lines.push(`🚨 ¡EXCLUSIVA! ${left} 🚨`);
    lines.push(`📺 EN DIRECTO DESDE ${venue.toUpperCase()} (${jTxt.toUpperCase()})`);
    lines.push(``);
    lines.push(res === "win"
      ? `¡PERO QUÉ LOCURA ES ESTA! ¡BECARIO, PONME LA CLASIFICACIÓN EN PANTALLA QUE EL GAME OVER HA GANADO A ${String(m.rival || "").toUpperCase()}! 🔥`
      : res === "draw"
      ? `¡TERTULIA ENCENDIDA! Empate ante ${m.rival} y debate hasta las 3 de la madrugada. ¡Vaya partidazo! ⚖️`
      : `¡ESTO ES INADMISIBLE, BECARIO! Derrota ante ${m.rival} en un partido con más giros de guion que una telenovela. ¡Que hable el vestuario! 🎙️`);
  } else if (tone === "cine") {
    lines.push(`🎬 ${left} 🎬`);
    lines.push(`CAPÍTULO ${m.jornada || ""} · UNA PRODUCCIÓN DE GAME OVER FC`);
    lines.push(``);
    lines.push(res === "win"
      ? `En un pabellón donde nadie regalaba nada (${venue}), los de negro y magenta firmaron una noche digna de Óscar. 🏆`
      : res === "draw"
      ? `Suspense hasta el último plano en ${venue}. Final abierto y empate frente a ${m.rival}. 🎥`
      : `Drama, épica y corazón en ${venue}. No hubo final feliz hoy, pero ya estamos rodando la secuela. 🎬🔥`);
  } else if (tone === "prensa") {
    lines.push(`📰 CRÓNICA ${jTxt.toUpperCase()} · ${left}`);
    lines.push(`📍 ${venue}${d ? ` · ${cap(fmtDay(d))}` : ""}`);
    lines.push(``);
    lines.push(res === "win"
      ? `Victoria de autoridad del Game Over FC frente a ${m.rival} en un partido muy serio de principio a fin.`
      : res === "draw"
      ? `Tablas entre Game Over FC y ${m.rival} tras un duelo igualadísimo que pudo caer de cualquier lado.`
      : `El Game Over FC compitió hasta el final ante ${m.rival}, pero acabó cediendo en los detalles decisivos.`);
  } else if (tone === "vacile") {
    lines.push(`😂🦍 ${left} 🦍😂`);
    lines.push(`${jTxt.toUpperCase()} · MODO VESTUARIO ACTIVADO`);
    lines.push(``);
    lines.push(res === "win"
      ? pick([
          `¡Ganamos! Confirmado: esta semana el míster Toni no nos hace correr tanto el miércoles (o sí 😅).`,
          `Victoria y a celebrarlo. Hoy nadie mira la hucha de las multas, hoy se cena fuerte 🍻🔥.`,
        ])
      : res === "draw"
      ? `Ni pa ti ni pa mí. Un puntito para el bote y todos contentos en ${venue} 🤝.`
      : pick([
          `Nos faltó puntería… menos mal que había red detrás de la portería. ¡A la próxima todos a entrenar! 😂`,
          `Partido loco en ${venue}. ¿Alguien tiene el correo de la federación? Es para un amigo 📩😂.`,
        ]));
  } else if (tone === "epica") {
    lines.push(`🔥🏁 ${left} 🏁🔥`);
    lines.push(`${jTxt.toUpperCase()} · ${d ? cap(fmtDay(d)) : ""} · ${venue}`);
    lines.push(``);
    lines.push(res === "win"
      ? `¡VICTORIA DE EQUIPO! Orgullo, sacrificio y +3 puntos clave frente a ${m.rival}.`
      : res === "draw"
      ? `Un punto luchado con garra hasta el último segundo ante ${m.rival}.`
      : `Caímos peleando cada balón ante ${m.rival}. Cabeza arriba, este equipo no se rinde nunca.`);
  } else {
    lines.push(`🎮 ${left} 🎮`);
    lines.push(res === "win" ? `🏆 LEVEL CLEARED! +3 PTS` : res === "draw" ? `⚖️ MATCH TIED · +1 PT` : `🪙 CONTINUE? INSERT COIN`);
    lines.push(``);
    lines.push(res === "win"
      ? `Boss de la ${jTxt} derrotado en ${venue}. ¡HIGH SCORE desbloqueado para Game Over FC! 🔥`
      : res === "draw"
      ? `Partida empatada en ${venue} (${jTxt}). Guardamos progreso y a por el siguiente nivel. 💾`
      : `Nivel difícil en ${venue} (${jTxt}) contra ${m.rival}. Toca recargar barra de vida y volver a por la revancha.`);
  }

  // Narración minuto a minuto si el acta tiene los minutos exactos!
  lines.push(``);
  if (timeline.length) {
    let gUs = 0, gRv = 0, lastGoMin = -99;
    const goCounts = {};
    timeline.forEach((ev, idx) => {
      if (ev.team === "go") {
        gUs++;
        goCounts[ev.who] = (goCounts[ev.who] || 0) + 1;
        const sc = isHome ? `${gUs}-${gRv}` : `${gRv}-${gUs}`;
        const cnt = goCounts[ev.who];
        if (cnt >= 3) lines.push(pick(goalJokes3, idx)(ev.who, ev.min, sc));
        else if (cnt === 2) lines.push(pick(goalJokes2, idx)(ev.who, ev.min, sc));
        else if (ev.min - lastGoMin <= 2 && lastGoMin > 0) lines.push(`⚽ ${ev.min}' ¡¡OTRO MÁS, ${ev.who}!! (${sc}) ¡Dos goles seguidos! Eso no lo hacemos ni entrenando 🔥`);
        else lines.push(pick(goalJokes1, idx)(ev.who, ev.min, sc));
        lastGoMin = ev.min;
      } else {
        gRv++;
        const sc = isHome ? `${gUs}-${gRv}` : `${gRv}-${gUs}`;
        if (ev.min <= 6) lines.push(pick(rvEarlyJokes, idx)(ev.min, sc));
        else if (ev.min >= 44) lines.push(pick(rvLateJokes, idx)(ev.min, sc));
        else lines.push(pick(rvMidJokes, idx)(ev.min, sc));
      }
    });
  } else if (scorers.length) {
    lines.push(`⚽ *Goles del Game Over FC:*`);
    scorers.forEach(([pid, n], idx) => {
      const nm = pname(pid);
      if (n >= 3) lines.push(`• ⚽ ${nm} (×${n}) — ¡Hat-trick y balón firmado para casa! 🎩🔥`);
      else if (n === 2) lines.push(`• ⚽ ${nm} (×${n}) — ¡Doblete en modo bestia! ⚡`);
      else lines.push(`• ⚽ ${nm} — ${pick(["Misil a la red 🚀", "Definición con clase 🎯", "Golazo de fútbol champagne 🥂"], idx)}`);
    });
  } else {
    lines.push(`⚽ Hoy la portería rival estaba embrujada. ¡La próxima entran todas!`);
  }

  // Tarjetas con vacile personalizado por jugador
  if (cards.length) {
    lines.push(``);
    cards.forEach(([pid, c], idx) => {
      const nm = pname(pid);
      if (c.r) lines.push(pick(redJokes, idx)(nm));
      if (c.y) lines.push(pick(yellowJokes, idx + 3)(nm));
    });
  }
  if (rivalCards.r > 0) {
    lines.push(`🟥 Al rival también le enseñaron ${rivalCards.r === 1 ? "una roja" : rivalCards.r + " rojas"}… ¡partido calentito!`);
  }

  if (mvpName) {
    lines.push(``);
    lines.push(pick([
      `⭐ *MVP del vestuario:* ${mvpName} (${mvpScore}/10) — hoy jugó con smoking y pase VIP.`,
      `⭐ *Crack del partido:* ${mvpName} (${mvpScore}/10) — nivel balón de oro en Alcoy.`,
    ]));
  }
  if (m.actaPlayers?.length) {
    lines.push(`👥 *Convocados:* ${m.actaPlayers.length} guerreros en acta.`);
  }

  lines.push(``);
  lines.push(`📝 [Añade aquí alguna anécdota del partido si quieres…]`);
  lines.push(``);
  if (tone === "manolo") {
    lines.push(`—¿Y qué nos llevamos hoy, Manolo?`);
    lines.push(res === "win"
      ? `—Los 3 puntos, la sonrisa de oreja a oreja y unas risas en el tercer tiempo, Paco. 🏆🍻`
      : res === "draw"
      ? `—Un puntito de oro y la sensación de que este equipo compite contra cualquiera, Paco. 💪`
      : `—Que perdimos una vida, pero no la partida. Nos quedan créditos, Paco. 🦍🪙`);
    lines.push(``);
  }
  if (res === "win") {
    lines.push(pick([`¡Seguimos sumando! HIGH SCORE 🦍🏆🔥`, `Fútbol champagne y +3 puntos. LEEEETSGOOOO 🥂🔥`]));
  } else if (res === "draw") {
    lines.push(`Punto a punto se hace el camino. ¡A por la siguiente jornada! 🦍⚽`);
  } else {
    lines.push(pick([
      `Perdimos una vida, no la partida. Nos quedan créditos 🦍🪙\nCONTINUE? ✅ LEEEETSGOOOO 🔥`,
      `Gracias a ${m.rival} por el partidazo. ¡Nos vemos en la vuelta! 🦍🪙\nCONTINUE? ✅`,
    ]));
  }
  lines.push(`#GameOverFC #FutbolSala #Alcoy #LigaComarcal #${jTxt.replace(/\s+/g, "")}`);
  return lines.join("\n");
}

async function renderPostMatchCanvas(canvas, ctxApp) {
  const { S, sortedPlayers, isStaff, teamCrest, pname, matchRatings } = ctxApp;
  const st = defaultPosterState(S, sortedPlayers, isStaff);
  const played = [...S.matches].filter((x) => x.golesGO != null && x.golesRival != null).reverse();
  const m = played.find((x) => x.id === st.postMatchId) || played[0];
  if (!m || !canvas) return;

  const W = 1080;
  const H = st.format === "story" ? 1920 : 1350;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  try { await document.fonts.ready; } catch (_) {}

  const us = Number(m.golesGO), them = Number(m.golesRival);
  const res = us > them ? "win" : us < them ? "loss" : "draw";
  const isHome = m.isHome !== false;
  const leftScore = isHome ? us : them;
  const rightScore = isHome ? them : us;
  const leftName = isHome ? "GAME OVER ALCOY" : String(m.rival || "").toUpperCase();
  const rightName = isHome ? String(m.rival || "").toUpperCase() : "GAME OVER ALCOY";

  const goCrest = (await loadImg("icons/logo.png?v=5")) || (await loadImg("crests/game-over-fc.png"));
  const rivCrest = await loadImg(m.crest || teamCrest(m.rival));
  const leftCrest = isHome ? goCrest : rivCrest;
  const rightCrest = isHome ? rivCrest : goCrest;

  // Fondo según resultado
  const bgImg = await loadImg(res === "loss" ? "posters/bg-arcade.jpg?v=69" : "posters/bg-stadium.jpg?v=69");
  if (bgImg) drawCover(ctx, bgImg, 0, 0, W, H, false);
  const ov = ctx.createLinearGradient(0, 0, 0, H);
  if (res === "win") {
    ov.addColorStop(0, "rgba(4, 24, 14, 0.72)"); ov.addColorStop(0.55, "rgba(6, 36, 20, 0.62)"); ov.addColorStop(1, "rgba(4, 14, 10, 0.94)");
  } else if (res === "draw") {
    ov.addColorStop(0, "rgba(6, 16, 36, 0.78)"); ov.addColorStop(0.55, "rgba(10, 28, 56, 0.66)"); ov.addColorStop(1, "rgba(4, 10, 22, 0.94)");
  } else {
    ov.addColorStop(0, "rgba(14, 6, 22, 0.78)"); ov.addColorStop(0.55, "rgba(48, 10, 24, 0.66)"); ov.addColorStop(1, "rgba(10, 4, 12, 0.96)");
  }
  ctx.fillStyle = ov; ctx.fillRect(0, 0, W, H);

  const accent = res === "win" ? "#28e07f" : res === "draw" ? "#38bdf8" : "#ffb703";
  const topY = st.format === "story" ? 130 : 42;

  // Marcador superior estilo arcade/broadcast
  ctx.save();
  roundRectPath(ctx, 44, topY, W - 88, 134, 22);
  ctx.fillStyle = "rgba(8, 12, 20, 0.9)"; ctx.fill();
  ctx.lineWidth = 4; ctx.strokeStyle = accent; ctx.stroke();
  ctx.restore();

  drawCrestMedallion(ctx, leftCrest, 126, topY + 67, 68, accent, "#0b1118");
  drawCrestMedallion(ctx, rightCrest, W - 126, topY + 67, 68, accent, "#0b1118");

  ctx.save();
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 78px 'Bebas Neue', Impact, sans-serif";
  ctx.fillText(`${leftScore}  -  ${rightScore}`, W / 2, topY + 86);
  ctx.font = "800 22px 'Inter', sans-serif";
  ctx.fillStyle = "#cfd9e0";
  ctx.textAlign = "left"; ctx.fillText(leftName.slice(0, 17), 210, topY + 75);
  ctx.textAlign = "right"; ctx.fillText(rightName.slice(0, 17), W - 210, topY + 75);
  ctx.restore();

  // Gran titular según resultado (LEVEL CLEARED! / EMPATE / CONTINUE?)
  const headY = topY + 258;
  const headline = res === "win" ? "LEVEL CLEARED!" : res === "draw" ? "EMPATE EN PISTA" : "CONTINUE?";
  ctx.save();
  ctx.textAlign = "center";
  ctx.font = "900 144px 'Bebas Neue', Impact, sans-serif";
  ctx.lineWidth = 14; ctx.strokeStyle = "#080b10";
  ctx.shadowColor = accent; ctx.shadowBlur = 18;
  const hG = ctx.createLinearGradient(0, headY - 120, 0, headY + 10);
  if (res === "win") { hG.addColorStop(0, "#d8ffea"); hG.addColorStop(0.5, "#28e07f"); hG.addColorStop(1, "#0b8a4b"); }
  else if (res === "draw") { hG.addColorStop(0, "#e0f6ff"); hG.addColorStop(0.5, "#38bdf8"); hG.addColorStop(1, "#0369a1"); }
  else { hG.addColorStop(0, "#fff5b8"); hG.addColorStop(0.5, "#ffb703"); hG.addColorStop(1, "#e85d04"); }
  ctx.strokeText(headline, W / 2, headY);
  ctx.fillStyle = hG; ctx.fillText(headline, W / 2, headY);
  ctx.restore();

  // Elegir protagonistas reales del partido: goleadores + MVP + convocados del acta
  const scorers = Object.entries(m.goals || {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const rats = matchRatings ? matchRatings(m.id) : {};
  const mvpIds = Object.entries(rats).filter(([, v]) => v.avg != null).sort((a, b) => b[1].avg - a[1].avg).map(([pid]) => pid);
  const acta = Array.isArray(m.actaPlayers) ? m.actaPlayers : [];
  const heroIds = [...new Set([...scorers.map(([pid]) => pid), ...mvpIds, ...acta])].filter((pid) => S.players.has(pid)).slice(0, 4);
  const heroObjs = heroIds.map((id) => S.players.get(id)).filter(Boolean);
  const heroImgs = await Promise.all(heroIds.map(loadPlayerImg));

  const gridTop = headY + 30;
  const gridH = H - gridTop - (st.format === "story" ? 490 : 370);
  const cols = Math.max(1, heroObjs.length);
  drawPlayerGrid(ctx, heroImgs, heroObjs, {
    x: 44, y: gridTop, w: W - 88, h: gridH, cols, rows: 1, gap: 14,
    borders: [accent, "#e6196b"], fadeColor: "rgba(8, 10, 16, 0.9)",
  });

  // Caja de goleadores + tarjetas
  const infoY = gridTop + gridH + 22;
  const infoH = 175;
  ctx.save();
  roundRectPath(ctx, 44, infoY, W - 88, infoH, 20);
  ctx.fillStyle = "rgba(8, 12, 20, 0.9)"; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = accent; ctx.stroke();
  ctx.textAlign = "center";
  const goalLine = scorers.length
    ? "⚽ " + scorers.map(([pid, n]) => `${pname(pid)}${n > 1 ? " ×" + n : ""}`).join("  ·  ")
    : "⚽ Sin goles a favor en este partido";
  const cardEntries = Object.entries(m.cards || {}).filter(([, c]) => (c?.y || 0) > 0 || (c?.r || 0) > 0);
  const cardLine = cardEntries.length
    ? cardEntries.map(([pid, c]) => `${c.y ? "🟨".repeat(c.y) : ""}${c.r ? "🟥".repeat(c.r) : ""} ${pname(pid)}`).join("   ")
    : "✅ Juego limpio · Sin tarjetas";

  ctx.fillStyle = "#ffffff"; ctx.font = "800 30px 'Inter', sans-serif";
  ctx.fillText(goalLine.slice(0, 52), W / 2, infoY + 62);
  ctx.fillStyle = "#ffd166"; ctx.font = "700 24px 'Inter', sans-serif";
  ctx.fillText(cardLine.slice(0, 58), W / 2, infoY + 112);
  ctx.fillStyle = "#9fb3c8"; ctx.font = "700 21px 'Inter', sans-serif";
  ctx.fillText(`${m.jornada ? "JORNADA " + m.jornada + " · " : ""}${m.venue || "LIGA COMARCAL ALCOY"}`.toUpperCase().slice(0, 62), W / 2, infoY + 150);
  ctx.restore();

  // Lema final estilo @gameoveralcoy
  const footY = H - (st.format === "story" ? 120 : 54);
  const footTxt = res === "win"
    ? "¡VICTORIA! +3 PUNTOS AL MARCADOR · HIGH SCORE"
    : res === "draw"
    ? "UN PUNTO TRABAJADO · ¡A SEGUIR SUMANDO!"
    : "SÓLO HEMOS PERDIDO UNA VIDA. NOS QUEDAN CRÉDITOS.";
  ctx.save();
  ctx.textAlign = "center";
  ctx.font = "900 48px 'Bebas Neue', Impact, sans-serif";
  ctx.fillStyle = accent;
  ctx.shadowColor = "rgba(0,0,0,0.9)"; ctx.shadowBlur = 12;
  ctx.fillText(footTxt, W / 2, footY);
  ctx.restore();
}

export async function renderPosterCanvas(canvas, ctxApp) {
  const { S, sortedPlayers, isStaff, teamCrest } = ctxApp;
  const st = defaultPosterState(S, sortedPlayers, isStaff);
  if (st.mode === "post") return renderPostMatchCanvas(canvas, ctxApp);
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
  } else if (st.style === "cabinet") {
    // ======================== 11. MÁQUINA RECREATIVA CRT (2 JUGADORES DE ESPALDAS) ========================
    const bg = ctx.createRadialGradient(W / 2, H * 0.35, 80, W / 2, H * 0.5, H * 0.78);
    bg.addColorStop(0, "#1c1328"); bg.addColorStop(0.55, "#0c0a12"); bg.addColorStop(1, "#040407");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    // Puntos reales del equipo local desde S.clas
    const homeTeamName = m.isHome !== false ? "Game Over FC" : (m.rival || "");
    const homeRow = (S.clas?.teams || []).find((t) => slug(t.name) === slug(homeTeamName) || (m.isHome !== false && /game\s*over/i.test(t.name)));
    const homePts = homeRow?.pts ?? 0;

    const cabTop = st.format === "story" ? 185 : 58;
    const cabX = 68, cabW = W - 136;

    // Carcasa de la máquina recreativa
    ctx.save();
    roundRectPath(ctx, cabX, cabTop, cabW, H - cabTop - 160, 28);
    ctx.fillStyle = "#171821"; ctx.fill();
    ctx.lineWidth = 5; ctx.strokeStyle = "#2b2d3c"; ctx.stroke();
    // Laterales rojos/magenta estilo recreativa
    ctx.fillStyle = "#c81458";
    ctx.fillRect(cabX - 10, cabTop + 20, 14, 240);
    ctx.fillRect(cabX + cabW - 4, cabTop + 20, 14, 240);
    ctx.restore();

    // Marquesina superior iluminada ("GAME OVER NIGHTS")
    const mqX = cabX + 26, mqY = cabTop + 22, mqW = cabW - 52, mqH = 148;
    ctx.save();
    roundRectPath(ctx, mqX, mqY, mqW, mqH, 14);
    ctx.clip();
    const mqG = ctx.createLinearGradient(mqX, mqY, mqX + mqW, mqY + mqH);
    mqG.addColorStop(0, "#12082a"); mqG.addColorStop(0.5, "#3b0a45"); mqG.addColorStop(1, "#0e1b3d");
    ctx.fillStyle = mqG; ctx.fillRect(mqX, mqY, mqW, mqH);
    // Estrellas doradas en la marquesina
    ctx.fillStyle = "#ffd166"; ctx.textAlign = "center"; ctx.font = "900 22px 'Inter', sans-serif";
    ctx.fillText("★  ★  ★  ★  ★", W / 2, mqY + 34);
    ctx.font = "900 84px 'Bebas Neue', Impact, sans-serif";
    ctx.lineWidth = 8; ctx.strokeStyle = "#080312";
    const titleG = ctx.createLinearGradient(0, mqY + 40, 0, mqY + 125);
    titleG.addColorStop(0, "#fff5b8"); titleG.addColorStop(0.5, "#f5be35"); titleG.addColorStop(1, "#e6196b");
    ctx.strokeText("GAME OVER NIGHTS", W / 2, mqY + 114);
    ctx.fillStyle = titleG; ctx.fillText("GAME OVER NIGHTS", W / 2, mqY + 114);
    ctx.restore();
    ctx.save();
    roundRectPath(ctx, mqX, mqY, mqW, mqH, 14);
    ctx.lineWidth = 4; ctx.strokeStyle = "#f5be35"; ctx.stroke();
    ctx.restore();

    // Pantalla CRT retro
    const scX = cabX + 38, scY = mqY + mqH + 26, scW = cabW - 76, scH = st.format === "story" ? 720 : 515;
    ctx.save();
    roundRectPath(ctx, scX, scY, scW, scH, 24);
    ctx.clip();
    // Cielo pixelado azul estadio
    const skyG = ctx.createLinearGradient(scX, scY, scX, scY + scH * 0.65);
    skyG.addColorStop(0, "#0a2463"); skyG.addColorStop(0.6, "#1e56a0"); skyG.addColorStop(1, "#38bdf8");
    ctx.fillStyle = skyG; ctx.fillRect(scX, scY, scW, scH);

    // Grada pixelada roja/negra
    const standY = scY + scH * 0.54;
    ctx.fillStyle = "#161a24"; ctx.fillRect(scX, standY, scW, scH * 0.2);
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 28; c++) {
        ctx.fillStyle = (c + r) % 3 === 0 ? "#e6196b" : (c % 2 === 0 ? "#242b3d" : "#f5be35");
        ctx.fillRect(scX + 12 + c * 31, standY + 10 + r * 16, 22, 10);
      }
    }
    // Césped / pista verde retro abajo de la pantalla
    const pitchY = scY + scH * 0.72;
    const pG = ctx.createLinearGradient(scX, pitchY, scX, scY + scH);
    pG.addColorStop(0, "#12a148"); pG.addColorStop(1, "#08632a");
    ctx.fillStyle = pG; ctx.fillRect(scX, pitchY, scW, scY + scH - pitchY);

    // Barra superior de la pantalla CRT: FECHA · PABELLÓN · HORA
    ctx.fillStyle = "rgba(6, 12, 28, 0.78)";
    ctx.fillRect(scX, scY, scW, 54);
    ctx.fillStyle = "#e0f2fe"; ctx.font = "800 20px 'Inter', sans-serif";
    ctx.textAlign = "left"; ctx.fillText(`✦ ${dateShort}`, scX + 20, scY + 34);
    ctx.textAlign = "center"; ctx.fillStyle = "#ffd166"; ctx.fillText(facility.toUpperCase().slice(0, 26), W / 2, scY + 34);
    ctx.textAlign = "right"; ctx.fillStyle = "#e0f2fe"; ctx.fillText(`${timeTxt} ✦`, scX + scW - 20, scY + 34);

    // Escudos oficiales dentro de la pantallita
    const crY = scY + scH * 0.36;
    drawCrestMedallion(ctx, leftCrest, W / 2 - 145, crY, 92, "#f5be35", "#0c1424");
    drawCrestMedallion(ctx, rightCrest, W / 2 + 145, crY, 92, "#38bdf8", "#0c1424");

    // Dos muñequitos pixel-art + balón en el centro de la pantalla
    const drawPixelPlayer = (px, py, shirtC, stripeC) => {
      const s = 10;
      ctx.fillStyle = "#1a1410"; ctx.fillRect(px - 2 * s, py - 6 * s, 4 * s, 1.5 * s); // pelo
      ctx.fillStyle = "#f2c19b"; ctx.fillRect(px - 2 * s, py - 4.5 * s, 4 * s, 2.5 * s); // cara
      ctx.fillStyle = "#111"; ctx.fillRect(px - s, py - 3.5 * s, 6, 6); ctx.fillRect(px + s - 6, py - 3.5 * s, 6, 6); // ojos
      ctx.fillStyle = shirtC; ctx.fillRect(px - 2.2 * s, py - 2 * s, 4.4 * s, 3.2 * s); // camiseta
      ctx.fillStyle = stripeC; ctx.fillRect(px - 0.6 * s, py - 2 * s, 1.2 * s, 3.2 * s); // detalle
      ctx.fillStyle = "#111"; ctx.fillRect(px - 2 * s, py + 1.2 * s, 1.6 * s, 2 * s); ctx.fillRect(px + 0.4 * s, py + 1.2 * s, 1.6 * s, 2 * s); // piernas
    };
    drawPixelPlayer(W / 2 - 64, pitchY + 42, "#151518", "#e6196b");
    drawPixelPlayer(W / 2 + 64, pitchY + 42, "#1d4ed8", "#ffffff");
    // Balón pixelado
    ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(W / 2, pitchY + 62, 16, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = "#111"; ctx.stroke();

    // Puntos reales del equipo local abajo izquierda (como "15 PTS" en el cartel del Bournemouth!)
    ctx.save();
    ctx.textAlign = "left";
    ctx.font = "900 72px 'Bebas Neue', Impact, sans-serif";
    ctx.fillStyle = "#ffffff"; ctx.lineWidth = 8; ctx.strokeStyle = "#082914";
    ctx.strokeText(String(homePts), scX + 26, scY + scH - 22);
    ctx.fillText(String(homePts), scX + 26, scY + scH - 22);
    ctx.font = "900 24px 'Bebas Neue', sans-serif"; ctx.fillStyle = "#ffd166";
    ctx.fillText("PTS", scX + 26 + (String(homePts).length > 1 ? 66 : 38), scY + scH - 24);

    // Jornada abajo centro de la pantalla
    ctx.textAlign = "center";
    ctx.font = "900 32px 'Bebas Neue', sans-serif";
    ctx.fillStyle = "#ffffff";
    ctx.fillText(`${jLabel} · ${court.toUpperCase()}`, W / 2, scY + scH - 24);
    ctx.restore();

    // Líneas scanlines CRT sutiles
    ctx.fillStyle = "rgba(0, 0, 0, 0.14)";
    for (let y = scY; y < scY + scH; y += 6) ctx.fillRect(scX, y, scW, 2);
    ctx.restore();

    // Marco brillante de la pantalla CRT
    ctx.save();
    roundRectPath(ctx, scX, scY, scW, scH, 24);
    ctx.lineWidth = 6; ctx.strokeStyle = "#334155"; ctx.stroke();
    ctx.restore();

    // Consola de mando con Joystick rojo y botones arcade
    const deckY = scY + scH + 16;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cabX + 24, deckY);
    ctx.lineTo(cabX + cabW - 24, deckY);
    ctx.lineTo(cabX + cabW + 18, deckY + 115);
    ctx.lineTo(cabX - 18, deckY + 115);
    ctx.closePath();
    const deckG = ctx.createLinearGradient(0, deckY, 0, deckY + 115);
    deckG.addColorStop(0, "#dbe2ea"); deckG.addColorStop(1, "#8c96a6");
    ctx.fillStyle = deckG; ctx.fill();
    // Palanca joystick roja
    ctx.fillStyle = "#1e293b"; ctx.beginPath(); ctx.ellipse(W / 2 - 58, deckY + 62, 26, 12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#cbd5e1"; ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(W / 2 - 58, deckY + 60); ctx.lineTo(W / 2 - 58, deckY + 12); ctx.stroke();
    ctx.fillStyle = "#e11d48"; ctx.beginPath(); ctx.arc(W / 2 - 58, deckY + 6, 22, 0, Math.PI * 2); ctx.fill();
    // Botones arcade
    [[W / 2 + 22, deckY + 46, "#e6196b"], [W / 2 + 72, deckY + 38, "#f5be35"], [W / 2 + 56, deckY + 72, "#28e07f"]].forEach(([bx, by, bc]) => {
      ctx.fillStyle = "#1e293b"; ctx.beginPath(); ctx.ellipse(bx, by + 5, 20, 10, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = bc; ctx.beginPath(); ctx.ellipse(bx, by, 18, 9, 0, 0, Math.PI * 2); ctx.fill();
    });
    ctx.restore();

    // 2 JUGADORES DE ESPALDAS CON SU NOMBRE Y DORSAL REALES EN LA CAMISETA NEGRA DE GAME OVER FC!
    const drawPlayerBack = (cx, pObj, side) => {
      if (!pObj) return;
      const shoulderY = H - (st.format === "story" ? 650 : 460);
      const bodyW = 420, bodyH = H - shoulderY + 30;
      ctx.save();
      // Cabeza / nuca estilizada en primer plano
      ctx.fillStyle = "#2b1e17";
      ctx.beginPath(); ctx.ellipse(cx, shoulderY - 108, 92, 110, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#c99674";
      ctx.fillRect(cx - 46, shoulderY - 34, 92, 54);
      // Hombros y camiseta negra oficial
      ctx.beginPath();
      ctx.moveTo(cx - bodyW * 0.54, H + 10);
      ctx.quadraticCurveTo(cx - bodyW * 0.56, shoulderY + 18, cx - bodyW * 0.24, shoulderY - 6);
      ctx.lineTo(cx + bodyW * 0.24, shoulderY - 6);
      ctx.quadraticCurveTo(cx + bodyW * 0.56, shoulderY + 18, cx + bodyW * 0.54, H + 10);
      ctx.closePath();
      ctx.save();
      ctx.clip();
      const shG = ctx.createLinearGradient(cx - bodyW / 2, shoulderY, cx + bodyW / 2, H);
      shG.addColorStop(0, "#1d1d22"); shG.addColorStop(0.5, "#111115"); shG.addColorStop(1, "#09090c");
      ctx.fillStyle = shG; ctx.fillRect(cx - bodyW, shoulderY - 20, bodyW * 2, bodyH + 40);
      // Grietas magenta en las mangas (equipación oficial!)
      ctx.strokeStyle = "#e6196b"; ctx.lineWidth = 4; ctx.globalAlpha = 0.72;
      for (let k = 0; k < 6; k++) {
        const y0 = shoulderY + 25 + k * 42;
        ctx.beginPath(); ctx.moveTo(cx - bodyW * 0.54, y0); ctx.lineTo(cx - bodyW * 0.34, y0 + 20); ctx.lineTo(cx - bodyW * 0.42, y0 + 44); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx + bodyW * 0.54, y0); ctx.lineTo(cx + bodyW * 0.34, y0 + 20); ctx.lineTo(cx + bodyW * 0.42, y0 + 44); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      // Cuello blanco oficial
      ctx.strokeStyle = "#f7f5f2"; ctx.lineWidth = 10;
      ctx.beginPath(); ctx.arc(cx, shoulderY - 12, 56, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
      ctx.restore();

      // Sombra de contorno
      ctx.strokeStyle = "rgba(255,255,255,0.12)"; ctx.lineWidth = 3; ctx.stroke();

      // NOMBRE Y DORSAL GIGANTES EN LA ESPALDA
      ctx.textAlign = "center";
      ctx.fillStyle = "#f7f5f2";
      ctx.strokeStyle = "#e6196b";
      ctx.lineWidth = 4;
      const nm = String(pObj.name || "").toUpperCase();
      ctx.font = `900 ${nm.length > 9 ? 54 : 68}px 'Bebas Neue', Impact, sans-serif`;
      ctx.strokeText(nm, cx + (side === "L" ? 18 : -18), shoulderY + 112);
      ctx.fillText(nm, cx + (side === "L" ? 18 : -18), shoulderY + 112);

      ctx.font = "900 220px 'Bebas Neue', Impact, sans-serif";
      ctx.lineWidth = 8;
      ctx.strokeText(String(pObj.number || ""), cx + (side === "L" ? 18 : -18), shoulderY + 318);
      ctx.fillText(String(pObj.number || ""), cx + (side === "L" ? 18 : -18), shoulderY + 318);
      ctx.restore();
    };

    drawPlayerBack(195, pObjs[0], "L");
    drawPlayerBack(W - 195, pObjs[1] || pObjs[0], "R");
  }
}

export function renderPosterAdminView(ctx) {
  const { S, sortedPlayers, isStaff } = ctx;
  const st = defaultPosterState(S, sortedPlayers, isStaff);
  const mode = st.mode || "previa";
  const matches = [...S.matches].sort((a, b) => (a.jornada || 99) - (b.jornada || 99));
  const playedMatches = matches.filter((m) => m.golesGO != null && m.golesRival != null).reverse();

  const modeTabs = `<div class="subtabs" style="margin-bottom:10px">
    <button type="button" class="btn sm ${mode === "previa" ? "on" : ""}" data-act="poster-mode" data-k="previa">📣 Previa Matchday (10 escenas)</button>
    <button type="button" class="btn sm ${mode === "post" ? "on" : ""}" data-act="poster-mode" data-k="post">🏁 Post-Partido (Resultado + Crónica)</button>
  </div>`;

  if (mode === "post") {
    const pm = playedMatches.find((m) => m.id === st.postMatchId) || playedMatches[0];
    if (!pm) return `${modeTabs}<div class="card empty">Todavía no hay partidos terminados con resultado para generar crónica.</div>`;
    const chronicle = buildMatchChronicle(pm, ctx, st.tone || "manolo", st.chronSeed || 0);
    const res = pm.golesGO > pm.golesRival ? "🏆 VICTORIA · LEVEL CLEARED" : pm.golesGO < pm.golesRival ? "🪙 DERROTA · CONTINUE?" : "⚖️ EMPATE";
    const tones = [
      ["manolo", "🎙️ Manolo y Paco"],
      ["gamer", "🎮 Arcade / Gamer"],
      ["champagne", "🥂 Fútbol Champagne"],
      ["chiringuito", "📺 El Chiringuito"],
      ["vacile", "😂 Vacile Vestuario"],
      ["cine", "🎬 Tráiler Cine"],
      ["prensa", "📰 Prensa Deportiva"],
      ["epica", "🔥 Épica / Club"],
    ];
    return `${modeTabs}
      <div class="card hero">
        <div class="row-between"><h3>🏁 Cartel y Crónica Post-Partido</h3><span class="tag gold">${res}</span></div>
        <p class="muted small" style="margin:4px 0 10px">Genera automáticamente el cartel con el marcador y la crónica al más puro estilo <b>@gameoveralcoy</b> (8 tonos distintos) leyendo goles, tarjetas y MVP reales.</p>
        <label>Partido terminado</label>
        <select data-poster-field="postMatchId">
          ${playedMatches.map((m) => `<option value="${esc(m.id)}" ${m.id === pm.id ? "selected" : ""}>${m.jornada ? "J" + m.jornada + " · " : ""}${m.isHome !== false ? "vs" : "@"} ${esc(m.rival)} (${m.golesGO}-${m.golesRival})</option>`).join("")}
        </select>
        <div class="row2" style="margin-top:8px">
          <div>
            <label>Formato imagen</label>
            <select data-poster-field="format">
              <option value="post" ${st.format === "post" ? "selected" : ""}>📸 Post IG 4:5 (1080×1350)</option>
              <option value="story" ${st.format === "story" ? "selected" : ""}>📱 Historia / WhatsApp 9:16</option>
            </select>
          </div>
          <div>
            <label>Tono de la crónica (8 estilos)</label>
            <select data-poster-field="tone">
              ${tones.map(([k, l]) => `<option value="${k}" ${(st.tone || "manolo") === k ? "selected" : ""}>${l}</option>`).join("")}
            </select>
          </div>
        </div>
      </div>

      <div class="card" style="text-align:center">
        <canvas id="posterCanvas" class="poster-canvas"></canvas>
        <div class="acts" style="margin-top:12px">
          <button type="button" class="btn primary block" data-act="poster-dl">⬇️ Descargar cartel de resultado HD (PNG)</button>
        </div>
      </div>

      <div class="card">
        <div class="row-between" style="margin-bottom:6px;gap:6px;flex-wrap:wrap">
          <h3>📝 Crónica automática (editable)</h3>
          <div style="display:flex;gap:6px">
            <button type="button" class="btn sm" data-act="chronicle-regen">🎲 Otra versión</button>
            <button type="button" class="btn sm gold" data-act="chronicle-copy">📋 Copiar crónica</button>
          </div>
        </div>
        <p class="muted small" style="margin:0 0 8px">Revisa los goles y tarjetas ya rellenados, pulsa «🎲 Otra versión» si quieres otro vacile, añade tus anécdotas y copia para Instagram.</p>
        <textarea id="chronicleBox" rows="15" style="width:100%;font-size:13px;line-height:1.45">${esc(chronicle)}</textarea>
      </div>`;
  }

  const curM = matches.find((m) => m.id === st.matchId) || matches[0];
  const pool = sortedPlayers().filter((p) => !isStaff(p) && /^\d+$/.test(String(p.number || "").trim()));
  const rivalMascot = RIVAL_MASCOTS[slug(curM?.rival || "")]?.name;
  const styles = [
    ["cabinet", "🕹️ Recreativa CRT (2)"],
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

  return `${modeTabs}
    <div class="card hero">
      <div class="row-between">
        <h3>🎨 Generador de carteles Matchday</h3>
        <span class="tag gold">11 estilos HD</span>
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
