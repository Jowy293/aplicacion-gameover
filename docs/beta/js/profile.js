// Carta estilo FIFA / EA FC animada + Historial personal de evolución para el Perfil
import { esc, toDate } from "./utils.js";

export const PLAYER_PROFILES = {
  "samuel-4": { pos: "CIE", posFull: "Cierre", pose: "pose-power", tag: "Muro Firme" },
  "victor-5": { pos: "PIV", posFull: "Pívot", pose: "pose-punch", tag: "Rematador" },
  "valero-7": { pos: "ALA", posFull: "Ala", pose: "pose-badge", tag: "Escudo" },
  "mauro-8": { pos: "CIE", posFull: "Cierre", pose: "pose-hero", tag: "Titán" },
  "yoshi-9": { pos: "PIV", posFull: "Pívot", pose: "pose-sky", tag: "Killer" },
  "enrique-10": { pos: "ALA", posFull: "Ala", pose: "pose-chill", tag: "Mago" },
  "sinuhe-11": { pos: "POR", posFull: "Portero", pose: "pose-gk", tag: "Felino", gk: true },
  "gandia-12": { pos: "ALA", posFull: "Ala", pose: "pose-turn", tag: "Velocista" },
  "alex-14": { pos: "ALA", posFull: "Ala", pose: "pose-shhh", tag: "Desequilibrio" },
  "david-17": { pos: "CIE", posFull: "Cierre", pose: "pose-focus", tag: "Cerrojo" },
  "llorens-19": { pos: "POR", posFull: "Portero", pose: "pose-gk", tag: "Capitán", gk: true },
  "mofe-20": { pos: "ALA", posFull: "Ala", pose: "pose-open", tag: "Showtime" },
  "quique-21": { pos: "PIV", posFull: "Pívot", pose: "pose-swagger", tag: "Pícaro" },
  "jowy-22": { pos: "UNI", posFull: "Universal", pose: "pose-ice", tag: "Sangre Fría" },
  "mauro-el-moo-28": { pos: "PIV", posFull: "Pívot", pose: "pose-hype", tag: "Potencia" },
  "marc-30": { pos: "ALA", posFull: "Ala", pose: "pose-ear", tag: "Eléctrico" },
  "mario-51": { pos: "CIE", posFull: "Cierre", pose: "pose-mind", tag: "Guerrero" },
  "toni-dt": { pos: "DT", posFull: "Entrenador", pose: "pose-lead", tag: "Míster", coach: true },
};

export function getPlayerProfile(p) {
  if (!p) return { pos: "UNI", posFull: "Universal", pose: "pose-hero", tag: "Club", gk: false };
  const base = PLAYER_PROFILES[p.id];
  const isCoachP = !!(base?.coach || p.position === "Entrenador" || p.role === "coach");
  const isGK = !isCoachP && !!(base?.gk || p.position === "Portero" || p.role === "goalkeeper");
  if (base) return { ...base, gk: isGK, coach: isCoachP, pos: isCoachP ? "DT" : isGK ? "POR" : base.pos, posFull: isCoachP ? "Entrenador" : isGK ? "Portero" : base.posFull };
  return {
    pos: isCoachP ? "DT" : isGK ? "POR" : p.position === "Fotógrafo" ? "FOT" : "UNI",
    posFull: isCoachP ? "Entrenador" : isGK ? "Portero" : (p.position || "Universal"),
    pose: isCoachP ? "pose-lead" : isGK ? "pose-gk" : "pose-hero",
    tag: isCoachP ? "Míster" : isGK ? "Portero" : (p.position || "Club"),
    gk: isGK,
    coach: isCoachP,
  };
}

const clamp = (v, min, max) => Math.max(min, Math.min(max, Math.round(v)));

export function computeFifaStats(ctx, pid) {
  const { S, resultOf, seasonRatings, playerGoals, cardsTable, playerWallet } = ctx;
  const p = S.players.get(pid);
  if (!p) return null;

  const meta = getPlayerProfile(p);
  const isGK = !!meta.gk;
  const isCoachP = !!meta.coach;

  const played = S.matches.filter(resultOf);
  const totalPlayed = Math.max(1, played.length);
  const myMatches = played.filter((m) => (m.actaPlayers?.length ? m.actaPlayers.includes(pid) : m.votes?.[pid] === "si"));
  const pj = myMatches.length;
  const mPct = pj / totalPlayed;

  const closedT = S.trainings.filter((t) => toDate(t.pollDeadline) && toDate(t.pollDeadline) < new Date());
  const tYes = closedT.filter((t) => t.votes?.[pid] === "si").length;
  const tPct = closedT.length ? tYes / closedT.length : mPct;

  const gInfo = playerGoals(pid);
  const goals = gInfo.total || 0;
  const gpm = pj ? goals / pj : 0;

  const r = seasonRatings()[pid];
  const avgR = r?.avg || 6.8;

  const cRow = cardsTable().find(([x]) => x === pid)?.[1] || { y: 0, r: 0 };
  const cardPenalty = cRow.y * 2.5 + cRow.r * 7;

  const starts = played.filter((m) => m.lineup && (m.lineup.gk === pid || (m.lineup.starters || []).includes(pid))).length;
  const w = playerWallet ? playerWallet(pid) : { fantasyPts: 0 };

  // Pequeña variación determinista por dorsal para que dos jugadores con mismos datos no salgan idénticos
  const seed = (Number(String(p.number).replace(/\D/g, "")) || 7) % 5;

  let stats;
  if (isCoachP) {
    const wins = played.filter((m) => (m.golesGO ?? 0) > (m.golesRival ?? 0)).length;
    const teamGF = played.reduce((a, m) => a + (m.golesGO ?? 0), 0);
    const teamGC = played.reduce((a, m) => a + (m.golesRival ?? 0), 0);
    const TAC = clamp(82 + wins * 2.5 + played.length * 0.6, 80, 96);
    const MOT = clamp(84 + tPct * 10 + mPct * 4, 82, 97);
    const ATA = clamp(76 + (teamGF / totalPlayed) * 4.5, 74, 95);
    const DEF = clamp(84 - (teamGC / totalPlayed) * 2.5 + wins * 2, 72, 94);
    const GES = clamp(83 + played.length * 1.1 + tYes * 0.8, 80, 96);
    const EXP = clamp(85 + wins * 1.5, 82, 96);
    stats = [
      ["TÁC", TAC], ["MOT", MOT], ["ATA", ATA],
      ["DEF", DEF], ["GES", GES], ["EXP", EXP],
    ];
  } else if (isGK) {
    const gcAvg = myMatches.length ? myMatches.reduce((a, m) => a + (m.golesRival ?? 3), 0) / myMatches.length : 3;
    const defBonus = clamp((4.5 - gcAvg) * 5, -6, 10);
    const EST = clamp(68 + (avgR - 5) * 4.2 + defBonus + seed, 66, 95);
    const PAR = clamp(70 + (avgR - 5) * 4.5 + defBonus + pj * 1.4, 68, 96);
    const SAQ = clamp(66 + mPct * 12 + tPct * 8 + seed, 64, 92);
    const REF = clamp(71 + (avgR - 5) * 4.8 + starts * 2 + seed, 68, 96);
    const VEL = clamp(62 + tPct * 14 + mPct * 8, 60, 89);
    const POS = clamp(69 + mPct * 12 + (avgR - 5) * 3.2 - cardPenalty * 0.4, 65, 95);
    stats = [
      ["EST", EST], ["PAR", PAR], ["SAQ", SAQ],
      ["REF", REF], ["VEL", VEL], ["POS", POS],
    ];
  } else {
    const RIT = clamp(66 + mPct * 13 + tPct * 10 + (goals > 0 ? 3 : 0) + seed, 65, 95);
    const TIR = clamp(60 + goals * 5.2 + gpm * 18 + (avgR - 6) * 2.2 + seed * 0.8, 58, 96);
    const PAS = clamp(65 + (avgR - 5) * 4.4 + starts * 2.5 + mPct * 6, 64, 95);
    const REG = clamp(64 + (avgR - 5) * 4.2 + goals * 2.6 + Math.min(8, (w.fantasyPts || 0) * 0.25) + seed, 63, 95);
    const DEF = clamp(66 + mPct * 12 + tPct * 7 + (meta.pos === "CIE" || meta.pos === "DFC" ? 6 : 0) - cardPenalty, 56, 93);
    const FIS = clamp(65 + pj * 3.4 + tYes * 2.2 + mPct * 8 - cRow.r * 3, 64, 96);
    stats = [
      ["RIT", RIT], ["TIR", TIR], ["PAS", PAS],
      ["REG", REG], ["DEF", DEF], ["FÍS", FIS],
    ];
  }

  const ovr = clamp(stats.reduce((a, [, v]) => a + v, 0) / 6 + (avgR >= 7.8 ? 2 : 0), 66, 95);
  const tier = (isCoachP || ovr >= 86) ? "totw" : ovr >= 80 ? "gold" : ovr >= 74 ? "silver" : "bronze";
  const tierLabel = isCoachP ? "MÍSTER ICONO" : tier === "totw" ? "TOTW ÉLITE" : tier === "gold" ? "ORO BRILLANTE" : tier === "silver" ? "PLATA PRO" : "CLUB";
  const hasPhoto = /^\d+$/.test(String(p.number || "").trim()) || pid === "toni-dt";

  return { p, meta, isGK, stats, ovr, tier, tierLabel, hasPhoto, pj, goals, avgR };
}

export function fifaCardHtml(ctx, pid, { replayBtn = true } = {}) {
  const f = computeFifaStats(ctx, pid);
  if (!f) return "";
  const { p, meta, stats, ovr, tier, tierLabel, hasPhoto } = f;
  const imgJpg = `players/${pid}.jpg?v=62`;
  const imgWebp = `players/${pid}.webp`;
  const left = stats.slice(0, 3);
  const right = stats.slice(3, 6);

  return `<div class="fifa-stage">
    <div class="fifa-card tier-${tier} ${meta.pose}" data-fifa-card="${esc(pid)}">
      <div class="fifa-foil" aria-hidden="true"></div>
      <div class="fifa-shine" aria-hidden="true"></div>
      <div class="fifa-top">
        <div class="fifa-left-col">
          <div class="fifa-ovr bebas">${ovr}</div>
          <div class="fifa-pos">${esc(meta.pos)}</div>
          <div class="fifa-divider"></div>
          <img src="icons/logo.png?v=5" alt="Game Over FC" class="fifa-crest">
          <div class="fifa-num">#${esc(p.number)}</div>
        </div>
        <div class="fifa-portrait-wrap">
          <div class="fifa-aura" aria-hidden="true"></div>
          ${hasPhoto
            ? `<img src="${imgJpg}" alt="${esc(p.name)}" class="fifa-portrait" loading="eager" onerror="if(!this.dataset.fb){this.dataset.fb=1;this.src='${imgWebp}';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}">
               <div class="fifa-portrait-fallback" style="display:none">${esc(p.number)}</div>`
            : `<div class="fifa-portrait-fallback">${esc(p.number)}</div>`}
        </div>
      </div>
      <div class="fifa-name-bar">
        <div class="fifa-name bebas">${esc(p.name)}</div>
        <div class="fifa-sub">${esc(meta.tag)} · ${esc(tierLabel)}</div>
      </div>
      <div class="fifa-stats">
        <div class="fifa-col">
          ${left.map(([k, v], i) => `<div class="fifa-stat" style="--d:${i * 70}ms"><b class="bebas">${v}</b><span>${k}</span></div>`).join("")}
        </div>
        <div class="fifa-vsep"></div>
        <div class="fifa-col">
          ${right.map(([k, v], i) => `<div class="fifa-stat" style="--d:${(i + 3) * 70}ms"><b class="bebas">${v}</b><span>${k}</span></div>`).join("")}
        </div>
      </div>
    </div>
    ${replayBtn ? `<button type="button" class="btn sm fifa-replay" data-act="fifa-replay">✨ Repetir animación</button>` : ""}
  </div>`;
}

export function playerEvolutionCard(ctx, pid) {
  const { S, resultOf, playerWallet } = ctx;
  const played = S.matches.filter(resultOf);
  const w = playerWallet(pid);

  // Racha de asistencia (partidos y entrenos recientes cerrados)
  const closedM = S.matches.filter((m) => toDate(m.pollDeadline) && toDate(m.pollDeadline) < new Date());
  let mStreak = 0;
  for (let i = closedM.length - 1; i >= 0; i--) {
    if (closedM[i].votes?.[pid] === "si") mStreak++;
    else break;
  }
  const closedT = [...S.trainings].filter((t) => toDate(t.pollDeadline) && toDate(t.pollDeadline) < new Date()).reverse();
  let tStreak = 0;
  for (let i = closedT.length - 1; i >= 0; i--) {
    if (closedT[i].votes?.[pid] === "si") tStreak++;
    else break;
  }

  // Gráfica de barras de goles por jornada
  const bars = played.slice(-8).map((m) => ({
    label: m.jornada ? `J${m.jornada}` : (m.rival || "").slice(0, 3),
    g: +(m.goals?.[pid]) || 0,
  }));
  const maxG = Math.max(1, ...bars.map((b) => b.g));

  return `<div class="card">
    <h3>📈 Mi evolución esta temporada</h3>
    <div class="evo-pills">
      <div class="evo-pill"><b>🔥 ${mStreak}</b><span>Racha partidos</span></div>
      <div class="evo-pill"><b>🏃 ${tStreak}</b><span>Racha entrenos</span></div>
      <div class="evo-pill"><b>💰 ${w.balance}</b><span>Saldo Over 365</span></div>
    </div>
    ${bars.length ? `<div class="muted small" style="margin:10px 0 6px">⚽ Goles por jornada</div>
      <div class="evo-chart">
        ${bars.map((b) => `<div class="evo-col">
          <span class="evo-val">${b.g || ""}</span>
          <div class="evo-bar-bg"><div class="evo-bar" style="height:${b.g ? Math.max(18, Math.round((b.g / maxG) * 100)) : 4}%"></div></div>
          <span class="evo-lbl">${esc(b.label)}</span>
        </div>`).join("")}
      </div>` : ""}
    <div class="muted small" style="margin-top:8px;text-align:center">
      Over 365: ${w.betsWon}/${w.betsN} boletos ganados · +${w.fantasyPts} pts en Fantasy
    </div>
  </div>`;
}
