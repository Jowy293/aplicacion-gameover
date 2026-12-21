// Carta estilo FIFA / EA FC animada + Evolución de temporada + Equipo de la Semana (TOTW) + Cartas Especiales de Evento
import { esc, toDate } from "./utils.js?v=1.10";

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
  const rArr = Array.isArray(p.roles) ? p.roles : [p.role];
  const isCoachP = !!(base?.coach || p.position === "Entrenador" || (rArr.includes("coach") && !rArr.includes("player") && !rArr.includes("goalkeeper")));
  const isGK = !isCoachP && !!(base?.gk || p.position === "Portero" || rArr.includes("goalkeeper"));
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

// Detecta la temática especial según la fecha del partido (Navidad, Halloween, Pascua, TOTS o TOTW clásico)
export function getMatchEventTheme(dateInput) {
  const d = toDate(dateInput);
  if (!d) return { theme: "totw", icon: "⭐", name: "Equipo de la Semana", badge: "TOTW IN-FORM", short: "TOTW", boost: 2 };
  const m = d.getMonth() + 1;
  const day = d.getDate();
  if ((m === 12 && day >= 8) || (m === 1 && day <= 8)) {
    return { theme: "xmas", icon: "🎄", name: "Especial Navidad", badge: "❄️ NAVIDAD · WINTER", short: "Navidad", boost: 3 };
  }
  if ((m === 10 && day >= 20) || (m === 11 && day <= 5)) {
    return { theme: "halloween", icon: "🎃", name: "Especial Halloween", badge: "🎃 SCREAM HALLOWEEN", short: "Halloween", boost: 3 };
  }
  if ((m === 3 && day >= 20) || (m === 4 && day <= 25)) {
    return { theme: "easter", icon: "🐣", name: "Especial Pascua", badge: "🐣 ESPECIAL PASCUA", short: "Pascua", boost: 3 };
  }
  if ((m === 5 && day >= 15) || m === 6) {
    return { theme: "tots", icon: "🏆", name: "TOTS Temporada", badge: "🏆 TOTS ÉLITE", short: "TOTS", boost: 4 };
  }
  return { theme: "totw", icon: "⭐", name: "Equipo de la Semana", badge: "⭐ TOTW IN-FORM", short: "TOTW", boost: 2 };
}

// Publicación oficial del Quinteto de la Semana:
// - Partido en fin de semana (vie/sáb/dom) -> lunes a las 14:00 (mediodía).
// - Partido entre semana (lun–jue) -> día siguiente a las 14:00.
// Las valoraciones se cierran 10 minutos antes (13:50).
export function totwReleaseDate(m) {
  const d = toDate(m?.date);
  if (!d) return null;
  const dow = d.getDay(); // 0=Dom, 1=Lun, ..., 5=Vie, 6=Sáb
  const addDays = dow === 5 ? 3 : dow === 6 ? 2 : 1;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + addDays, 14, 0, 0);
}
export function ratingCloseDate(m) {
  const rel = totwReleaseDate(m);
  return rel ? new Date(rel.getTime() - 10 * 60 * 1000) : null; // 13:50
}
export function isRatingOpen(m) {
  const close = ratingCloseDate(m);
  return !close || Date.now() < close.getTime();
}
export function isTotwPublished(m, resultOf) {
  if (!m || !resultOf(m)) return false;
  const rel = totwReleaseDate(m);
  return !rel || Date.now() >= rel.getTime();
}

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
  const myWins = myMatches.filter((m) => (+m.golesGO || 0) > (+m.golesRival || 0)).length;

  const closedT = S.trainings.filter((t) => !t.suspended && toDate(t.pollDeadline) && toDate(t.pollDeadline) < new Date());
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

  const seed = (Number(String(p.number).replace(/\D/g, "")) || 7) % 5;
  // Bonus progresivo por temporada: sube la media con victorias, partidos jugados, goles y valoraciones
  const seasonBoost = isCoachP ? 0 : clamp(myWins * 0.8 + pj * 0.45 + goals * 0.65 + (avgR > 7.2 ? (avgR - 7.2) * 2.2 : 0), 0, 10);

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
    const EST = clamp(68 + (avgR - 5) * 4.2 + defBonus + seed + seasonBoost * 0.5, 66, 96);
    const PAR = clamp(70 + (avgR - 5) * 4.5 + defBonus + pj * 1.4 + seasonBoost * 0.5, 68, 97);
    const SAQ = clamp(66 + mPct * 12 + tPct * 8 + seed + seasonBoost * 0.35, 64, 93);
    const REF = clamp(71 + (avgR - 5) * 4.8 + starts * 2 + seed + seasonBoost * 0.5, 68, 97);
    const VEL = clamp(62 + tPct * 14 + mPct * 8 + seasonBoost * 0.3, 60, 90);
    const POS = clamp(69 + mPct * 12 + (avgR - 5) * 3.2 - cardPenalty * 0.4 + seasonBoost * 0.4, 65, 96);
    stats = [
      ["EST", EST], ["PAR", PAR], ["SAQ", SAQ],
      ["REF", REF], ["VEL", VEL], ["POS", POS],
    ];
  } else {
    const RIT = clamp(66 + mPct * 13 + tPct * 10 + (goals > 0 ? 3 : 0) + seed + seasonBoost * 0.4, 65, 96);
    const TIR = clamp(60 + goals * 5.2 + gpm * 18 + (avgR - 6) * 2.2 + seed * 0.8 + seasonBoost * 0.45, 58, 97);
    const PAS = clamp(65 + (avgR - 5) * 4.4 + starts * 2.5 + mPct * 6 + seasonBoost * 0.4, 64, 96);
    const REG = clamp(64 + (avgR - 5) * 4.2 + goals * 2.6 + Math.min(8, (w.fantasyPts || 0) * 0.25) + seed + seasonBoost * 0.4, 63, 96);
    const DEF = clamp(66 + mPct * 12 + tPct * 7 + (meta.pos === "CIE" || meta.pos === "DFC" ? 6 : 0) - cardPenalty + seasonBoost * 0.3, 56, 94);
    const FIS = clamp(65 + pj * 3.4 + tYes * 2.2 + mPct * 8 - cRow.r * 3 + seasonBoost * 0.35, 64, 96);
    stats = [
      ["RIT", RIT], ["TIR", TIR], ["PAS", PAS],
      ["REG", REG], ["DEF", DEF], ["FÍS", FIS],
    ];
  }

  const baseOvr = isCoachP ? 88 : clamp(70 + seed, 70, 74);
  const ovr = clamp(stats.reduce((a, [, v]) => a + v, 0) / 6 + (avgR >= 7.8 ? 2 : 0), 66, 96);
  const seasonDelta = ovr - baseOvr;
  const tier = (isCoachP || ovr >= 86) ? "totw" : ovr >= 80 ? "gold" : ovr >= 74 ? "silver" : "bronze";
  const tierLabel = isCoachP ? "MÍSTER ICONO" : tier === "totw" ? "ORO ÉLITE" : tier === "gold" ? "ORO BRILLANTE" : tier === "silver" ? "PLATA PRO" : "CLUB";
  const hasPhoto = /^\d+$/.test(String(p.number || "").trim()) || pid === "toni-dt";

  return { p, meta, isGK, stats, ovr, baseOvr, seasonDelta, tier, tierLabel, hasPhoto, pj, goals, avgR };
}

// Calcula el 5 inicial de la semana (1 POR + 4 pista) + MVP para un partido jugado
export function computeMatchTotw(ctx, m) {
  const { S, matchRatings, isStaff } = ctx;
  if (!m) return null;
  const ev = getMatchEventTheme(m.date);
  const rats = matchRatings ? matchRatings(m.id) : {};
  const acta = Array.isArray(m.actaPlayers) && m.actaPlayers.length ? m.actaPlayers : null;
  const us = +(m.golesGO ?? 0), them = +(m.golesRival ?? 0);
  const winBonus = us > them ? 2.2 : us === them ? 0.9 : 0;

  let eligible = [...S.players.values()].filter((p) => {
    if (isStaff && isStaff(p)) return false;
    if (acta) return acta.includes(p.id);
    return m.votes?.[p.id] === "si" || m.votes?.[p.id] === "tarde" || (+m.goals?.[p.id] || 0) > 0 || rats[p.id]?.avg != null;
  });
  if (!eligible.length) {
    eligible = [...S.players.values()].filter((p) => !(isStaff && isStaff(p)));
  }

  const scored = eligible.map((p) => {
    const meta = getPlayerProfile(p);
    const g = +(m.goals?.[p.id]) || 0;
    const avg = rats[p.id]?.avg ?? null;
    const y = m.cards?.[p.id]?.y || 0;
    const r = m.cards?.[p.id]?.r || 0;
    const seed = ((Number(String(p.number).replace(/\D/g, "")) || 7) + (m.jornada || 1)) % 7 * 0.05;
    let score = 5.0 + winBonus + g * 4.5 + (avg != null ? (avg - 5) * 2.4 : 0) - y * 1.4 - r * 4.0 + seed;
    if (meta.gk) score += Math.max(0, 5 - them) * 1.4;
    const reasons = [];
    if (g > 0) reasons.push(`⚽ ${g} ${g === 1 ? "gol" : "goles"}`);
    if (avg != null) reasons.push(`⭐ ${avg.toFixed(1)}`);
    if (meta.gk && them <= 2) reasons.push(`🧤 Muro`);
    if (!reasons.length) reasons.push(us > them ? "🔥 Clave en victoria" : "💪 Partidazo");
    return { p, meta, g, avg, score, reason: reasons.join(" · ") };
  }).sort((a, b) => b.score - a.score);

  const gks = scored.filter((x) => x.meta.gk);
  const field = scored.filter((x) => !x.meta.gk);
  const chosenGk = gks[0] || null;
  const chosenField = field.slice(0, chosenGk ? 4 : 5);
  const lineup = [...(chosenGk ? [chosenGk] : []), ...chosenField];
  if (!lineup.length) return null;

  const mvpPid = [...lineup].sort((a, b) => b.score - a.score)[0]?.p.id;
  const jLabel = m.jornada ? `J${m.jornada}` : "Partido";

  const cards = lineup.map((item) => {
    const base = computeFifaStats(ctx, item.p.id);
    const isMvp = item.p.id === mvpPid;
    const boost = ev.boost + (isMvp ? 2 : 0) + (item.g >= 2 ? 1 : 0);
    const ovr = clamp((base?.ovr || 76) + boost, 74, 99);
    const stats = (base?.stats || []).map(([k, v]) => {
      let extra = boost;
      if (item.g > 0 && k === "TIR") extra += 2;
      if (item.meta.gk && (k === "PAR" || k === "REF")) extra += 2;
      return [k, clamp(v + extra, 66, 99)];
    });
    return {
      cardId: `totw-${m.id}`,
      matchId: m.id,
      jornada: m.jornada || null,
      jLabel,
      rival: m.rival || "Rival",
      scoreTxt: `${us}-${them}`,
      date: m.date,
      pid: item.p.id,
      p: item.p,
      meta: item.meta,
      isMvp,
      g: item.g,
      avg: item.avg,
      reason: isMvp ? `👑 MVP ${jLabel}${item.g ? ` · ⚽ ${item.g}` : ""}` : item.reason,
      ovr,
      stats,
      tier: ev.theme,
      tierLabel: `${ev.badge} · ${jLabel}`,
      event: ev,
      hasPhoto: base?.hasPhoto ?? true,
    };
  });

  return { match: m, jLabel, event: ev, mvpPid, cards };
}

// Todas las jornadas publicadas en TOTW (más reciente primero)
export function getPublishedTotwWeeks(ctx) {
  const { S, resultOf } = ctx;
  return [...S.matches]
    .filter((m) => isTotwPublished(m, resultOf))
    .sort((a, b) => (toDate(b.date)?.getTime() || 0) - (toDate(a.date)?.getTime() || 0))
    .map((m) => computeMatchTotw(ctx, m))
    .filter(Boolean);
}

// Historial de cartas especiales de un jugador (más reciente primero)
export function getPlayerSpecialCards(ctx, pid) {
  return getPublishedTotwWeeks(ctx)
    .map((w) => w.cards.find((c) => c.pid === pid))
    .filter(Boolean);
}

export function fifaCardHtml(ctx, pid, { replayBtn = true, selectedCardId = null } = {}) {
  const base = computeFifaStats(ctx, pid);
  if (!base) return "";
  const specials = base.meta.coach ? [] : getPlayerSpecialCards(ctx, pid);
  const activeSpecial = selectedCardId ? specials.find((c) => c.cardId === selectedCardId) : null;

  const p = base.p;
  const meta = base.meta;
  const ovr = activeSpecial ? activeSpecial.ovr : base.ovr;
  const stats = activeSpecial ? activeSpecial.stats : base.stats;
  const tier = activeSpecial ? activeSpecial.tier : base.tier;
  const tierLabel = activeSpecial ? activeSpecial.tierLabel : base.tierLabel;
  const subTxt = activeSpecial ? activeSpecial.reason : `${meta.tag} · ${tierLabel}`;
  const hasPhoto = base.hasPhoto;

  const imgJpg = `players/${pid}.jpg?v=97`;
  const imgWebp = `players/${pid}.webp`;
  const left = stats.slice(0, 3);
  const right = stats.slice(3, 6);

  const deltaBadge = !activeSpecial && !meta.coach && base.seasonDelta > 0
    ? `<div class="fifa-delta">▲ +${base.seasonDelta}</div>`
    : activeSpecial
    ? `<div class="fifa-delta ev-${tier}">${activeSpecial.event.icon} ${esc(activeSpecial.jLabel)}</div>`
    : "";

  const snowHtml = tier === "xmas"
    ? `<div class="fifa-snow" aria-hidden="true"><span>❄</span><span>❅</span><span>❄</span><span>❆</span><span>❄</span><span>❅</span></div>`
    : "";

  const switcher = specials.length ? `<div class="card-versions">
    <button type="button" class="ver-chip ${!activeSpecial ? "on" : ""}" data-act="fifa-ver" data-pid="${esc(pid)}" data-cid="">⭐ Temporada (${base.ovr})</button>
    ${specials.map((c) => `<button type="button" class="ver-chip ev-${c.tier} ${activeSpecial?.cardId === c.cardId ? "on" : ""}" data-act="fifa-ver" data-pid="${esc(pid)}" data-cid="${esc(c.cardId)}">${c.event.icon} ${esc(c.event.short)} ${esc(c.jLabel)} (${c.ovr})</button>`).join("")}
  </div>` : "";

  return `<div class="fifa-stage" data-fifa-stage="${esc(pid)}">
    <div class="fifa-card tier-${tier} ${meta.pose}" data-fifa-card="${esc(pid)}">
      <div class="fifa-foil" aria-hidden="true"></div>
      <div class="fifa-shine" aria-hidden="true"></div>
      ${snowHtml}
      ${deltaBadge}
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
        <div class="fifa-sub">${esc(subTxt)}</div>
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
    ${switcher}
    ${replayBtn ? `<button type="button" class="btn sm fifa-replay" data-act="fifa-replay">✨ Repetir animación</button>` : ""}
  </div>`;
}

// Vista "Equipo de la Semana (TOTW)" estilo Ultimate Team con pista de fútbol sala 5-a-side
export function viewTotw(ctx) {
  const { S, resultOf } = ctx;
  const weeks = getPublishedTotwWeeks(ctx);
  const pending = [...S.matches]
    .filter((m) => resultOf(m) && !isTotwPublished(m, resultOf))
    .sort((a, b) => (toDate(b.date)?.getTime() || 0) - (toDate(a.date)?.getTime() || 0))[0];
  const pendingHtml = pending ? (() => {
    const ev = getMatchEventTheme(pending.date);
    const rel = totwReleaseDate(pending);
    const relTxt = rel ? rel.toLocaleString("es-ES", { weekday: "long", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "lunes 14:00";
    return `<div class="banner totw-banner ev-${ev.theme}" style="margin:8px 0 10px">
      <span style="font-size:22px">⏳</span>
      <span><b>Próximo Quinteto Oficial (${pending.jornada ? "J" + pending.jornada : "Último partido"} · ${esc(ev.name)})</b><br>
      <span class="muted small">Sale el <b>${esc(relTxt)}</b>. Las valoraciones cierran 10 min antes (13:50) para que todos voten.</span></span>
    </div>`;
  })() : "";

  if (!weeks.length) {
    return `${pendingHtml}<div class="card empty">Todavía no hay Equipos de la Semana publicados. Salen cada lunes a las 14:00 (las valoraciones cierran a las 13:50).</div>`;
  }
  const active = weeks.find((w) => w.match.id === S.totwMatchId) || weeks[0];
  const ev = active.event;
  const m = active.match;
  const gk = active.cards.find((c) => c.meta.gk) || active.cards[active.cards.length - 1];
  const field = active.cards.filter((c) => c !== gk);
  const topPivot = field[0];
  const midWings = field.slice(1, 3);
  const defFix = field[3];

  const miniCard = (c) => {
    if (!c) return "";
    const imgJpg = `players/${c.pid}.jpg?v=97`;
    const imgWebp = `players/${c.pid}.webp`;
    const top3 = (c.stats || []).slice(0, 3);
    return `<button type="button" class="totw-card-wrap ${c.isMvp ? "is-mvp" : ""}" data-act="totw-open" data-id="${esc(c.pid)}" data-cid="${esc(c.cardId)}">
      ${c.isMvp ? `<span class="totw-crown">👑 MVP</span>` : ""}
      <div class="totw-shield tier-${c.tier}">
        <div class="totw-foil" aria-hidden="true"></div>
        ${c.tier === "xmas" ? `<div class="totw-snow-mini" aria-hidden="true">❄ ❅ ❄</div>` : ""}
        <div class="totw-s-top">
          <div class="totw-s-left">
            <b class="bebas">${c.ovr}</b>
            <span>${esc(c.meta.pos)}</span>
            <img src="icons/logo.png?v=5" alt="" class="totw-s-crest">
          </div>
          <div class="totw-s-img">
            <img src="${imgJpg}" alt="${esc(c.p.name)}" onerror="if(!this.dataset.fb){this.dataset.fb=1;this.src='${imgWebp}';}else{this.style.display='none';}">
          </div>
        </div>
        <div class="totw-s-name bebas">${esc(c.p.name)}</div>
        <div class="totw-s-stats">${top3.map(([k, v]) => `<span><b>${v}</b>${k}</span>`).join("")}</div>
        <div class="totw-s-why">${esc(c.reason)}</div>
      </div>
    </button>`;
  };

  return `${pendingHtml}
    <div class="subtabs" style="margin:8px 0 10px">
      ${weeks.map((w) => `<button type="button" class="btn sm ${w.match.id === active.match.id ? "primary" : ""}" data-act="totw-week" data-id="${esc(w.match.id)}">${w.event.icon} ${esc(w.jLabel)} ${w.event.theme !== "totw" ? esc(w.event.short) : ""}</button>`).join("")}
    </div>
    <div class="card hero totw-hero ev-${ev.theme}">
      <div class="row-between">
        <div>
          <span class="tag gold">${ev.icon} ${esc(ev.name)}</span>
          <h3 class="bebas" style="font-size:28px;margin:4px 0 2px;letter-spacing:.6px">5 IDEAL · ${esc(active.jLabel)}</h3>
          <div class="muted small">Game Over FC ${m.golesGO}-${m.golesRival} ${esc(m.rival || "")}</div>
        </div>
        <div style="text-align:right">
          <div class="bebas" style="font-size:30px;color:var(--gold);line-height:1">${m.golesGO}-${m.golesRival}</div>
          <div class="muted small">Toca una carta</div>
        </div>
      </div>

      <div class="totw-pitch ev-${ev.theme}">
        <div class="totw-row">${miniCard(topPivot)}</div>
        <div class="totw-row two">${midWings.map(miniCard).join("")}</div>
        ${defFix ? `<div class="totw-row">${miniCard(defFix)}</div>` : ""}
        <div class="totw-row">${miniCard(gk)}</div>
      </div>
      ${ctx.isAdmin && ctx.isAdmin() ? `<button type="button" class="btn primary block" style="margin-top:12px" data-act="totw-dl" data-id="${esc(m.id)}">📲 Descargar cartel 5 Ideal HD (Instagram)</button>` : ""}
      <p class="muted small" style="text-align:center;margin:10px 0 0">Se publica el lunes a las 14:00 (valoraciones cierran a las 13:50). Toca cualquier carta para ver su versión animada y vitrina.</p>
    </div>`;
}

// Exporta en 1 toque el cartel HD 1080x1350 del 5 Ideal / TOTW listo para Instagram
export async function downloadTotwPosterPng(ctx, matchId) {
  const weeks = getPublishedTotwWeeks(ctx);
  const active = weeks.find((w) => w.match.id === matchId) || weeks[0];
  if (!active) return false;
  const ev = active.event;
  const m = active.match;
  const W = 1080, H = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext("2d");
  try { await document.fonts.ready; } catch (_) {}

  const loadI = (src) => new Promise((res) => {
    if (!src) return res(null);
    const im = new Image(); im.crossOrigin = "anonymous";
    im.onload = () => res(im); im.onerror = () => res(null);
    im.src = src;
  });
  const rr = (x, y, w, h, r) => {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  };

  // Paleta por evento (Navidad, Halloween, Pascua, TOTS, TOTW)
  const pal = {
    xmas: { bg1: "#071834", bg2: "#163a6e", bg3: "#4f0f24", acc: "#7dd3fc", acc2: "#fde047", card1: "#0d2752", card2: "#5b1126", pitch1: "rgba(14,116,144,.25)", pitch2: "rgba(12,74,110,.25)" },
    halloween: { bg1: "#160726", bg2: "#3b0764", bg3: "#6b230c", acc: "#fb923c", acc2: "#fde047", card1: "#270942", card2: "#8a2c0e", pitch1: "rgba(124,45,18,.22)", pitch2: "rgba(88,28,135,.22)" },
    easter: { bg1: "#053328", bg2: "#0f6e62", bg3: "#3b176e", acc: "#fde047", acc2: "#6ee7b7", card1: "#064e3b", card2: "#5b21b6", pitch1: "rgba(16,185,129,.22)", pitch2: "rgba(109,40,217,.22)" },
    tots: { bg1: "#07112b", bg2: "#1d4ed8", bg3: "#0c1f52", acc: "#facc15", acc2: "#93c5fd", card1: "#0f172a", card2: "#1d4ed8", pitch1: "rgba(37,99,235,.25)", pitch2: "rgba(30,58,138,.25)" },
    totw: { bg1: "#0b0d12", bg2: "#1d1a10", bg3: "#07090d", acc: "#facc15", acc2: "#fde68a", card1: "#1a1b22", card2: "#34290f", pitch1: "rgba(16,185,129,.22)", pitch2: "rgba(6,95,70,.22)" },
  }[ev.theme] || { bg1: "#0b0d12", bg2: "#1d1a10", bg3: "#07090d", acc: "#facc15", acc2: "#fde68a", card1: "#1a1b22", card2: "#34290f", pitch1: "rgba(16,185,129,.22)", pitch2: "rgba(6,95,70,.22)" };

  // 1) Fondo degradado + destellos
  const bg = c.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, pal.bg1); bg.addColorStop(0.5, pal.bg2); bg.addColorStop(1, pal.bg3);
  c.fillStyle = bg; c.fillRect(0, 0, W, H);

  if (ev.theme === "xmas") {
    c.save(); c.fillStyle = "rgba(224, 242, 254, 0.35)";
    for (let i = 0; i < 42; i++) {
      const sx = (i * 173 + 41) % W, sy = (i * 239 + 67) % H, sr = 2 + (i % 5);
      c.beginPath(); c.arc(sx, sy, sr, 0, Math.PI * 2); c.fill();
    }
    c.restore();
  }

  // 2) Cabecera oficial
  const goLogo = (await loadI("icons/logo.png?v=5")) || (await loadI("crests/game-over-fc.png"));
  const rivLogo = await loadI(m.crest || (ctx.teamCrest ? ctx.teamCrest(m.rival) : null));

  c.save();
  rr(44, 34, W - 88, 178, 26);
  c.fillStyle = "rgba(6, 10, 20, 0.84)"; c.fill();
  c.lineWidth = 4; c.strokeStyle = pal.acc; c.stroke();
  c.restore();

  if (goLogo) {
    c.save(); c.beginPath(); c.arc(124, 123, 56, 0, Math.PI * 2); c.fillStyle = "#fff"; c.fill();
    c.lineWidth = 4; c.strokeStyle = pal.acc; c.stroke(); c.clip();
    c.drawImage(goLogo, 74, 73, 100, 100); c.restore();
  }
  if (rivLogo) {
    c.save(); c.beginPath(); c.arc(W - 124, 123, 56, 0, Math.PI * 2); c.fillStyle = "#0e1524"; c.fill();
    c.lineWidth = 4; c.strokeStyle = pal.acc; c.stroke(); c.clip();
    c.drawImage(rivLogo, W - 174, 73, 100, 100); c.restore();
  }

  c.save();
  c.textAlign = "center";
  c.fillStyle = pal.acc;
  c.font = "900 32px 'Inter', sans-serif";
  c.fillText(`${ev.icon}  ${ev.name.toUpperCase()}  ${ev.icon}`, W / 2, 82);
  c.fillStyle = "#ffffff";
  c.font = "900 76px 'Bebas Neue', Impact, sans-serif";
  c.fillText(`5 IDEAL · ${active.jLabel}`, W / 2, 152);
  c.fillStyle = pal.acc2;
  c.font = "800 26px 'Inter', sans-serif";
  c.fillText(`GAME OVER FC  ${m.golesGO} - ${m.golesRival}  ${String(m.rival || "").toUpperCase()}`.slice(0, 46), W / 2, 194);
  c.restore();

  // 3) Pista de fútbol sala 5-a-side
  const px = 44, py = 236, pw = W - 88, ph = 1020;
  c.save();
  rr(px, py, pw, ph, 30);
  c.clip();
  for (let i = 0; i < 12; i++) {
    c.fillStyle = i % 2 === 0 ? pal.pitch1 : pal.pitch2;
    c.fillRect(px, py + i * (ph / 12), pw, ph / 12 + 1);
  }
  // Líneas de pista futsal
  c.strokeStyle = "rgba(255,255,255,0.22)";
  c.lineWidth = 4;
  c.strokeRect(px + 26, py + 26, pw - 52, ph - 52);
  c.beginPath(); c.moveTo(px + 26, py + ph / 2); c.lineTo(px + pw - 26, py + ph / 2); c.stroke();
  c.beginPath(); c.arc(W / 2, py + ph / 2, 105, 0, Math.PI * 2); c.stroke();
  c.beginPath(); c.arc(W / 2, py + 26, 150, 0, Math.PI); c.stroke();
  c.beginPath(); c.arc(W / 2, py + ph - 26, 150, Math.PI, Math.PI * 2); c.stroke();
  c.restore();

  c.save();
  rr(px, py, pw, ph, 30);
  c.lineWidth = 4; c.strokeStyle = pal.acc; c.stroke();
  c.restore();

  // 4) Posicionar las 5 cartas FIFA especiales con silueta de ESCUDO FUT profesional
  const drawFutShieldPath = (x, y, w, h) => {
    c.beginPath();
    c.moveTo(x + w * 0.5, y);
    c.quadraticCurveTo(x + w * 0.78, y + h * 0.02, x + w * 0.96, y + h * 0.09);
    c.lineTo(x + w, y + h * 0.17);
    c.lineTo(x + w * 0.96, y + h * 0.80);
    c.quadraticCurveTo(x + w * 0.90, y + h * 0.92, x + w * 0.5, y + h);
    c.quadraticCurveTo(x + w * 0.10, y + h * 0.92, x + w * 0.04, y + h * 0.80);
    c.lineTo(x, y + h * 0.17);
    c.lineTo(x + w * 0.04, y + h * 0.09);
    c.quadraticCurveTo(x + w * 0.22, y + h * 0.02, x + w * 0.5, y);
    c.closePath();
  };

  const gk = active.cards.find((x) => x.meta.gk) || active.cards[active.cards.length - 1];
  const field = active.cards.filter((x) => x !== gk);
  const placements = [
    { card: field[0], cx: W * 0.50, cy: py + 162 },
    { card: field[1], cx: W * 0.25, cy: py + 412 },
    { card: field[2], cx: W * 0.75, cy: py + 412 },
    { card: field[3], cx: W * 0.50, cy: py + 642 },
    { card: gk, cx: W * 0.50, cy: py + 878 },
  ].filter((x) => x.card);

  const cw = 264, ch = 266;
  for (const pl of placements) {
    const item = pl.card;
    const x = pl.cx - cw / 2, y = pl.cy - ch / 2;
    const pImg = (await loadI(`players/${item.pid}.jpg?v=97`)) || (await loadI(`players/${item.pid}.webp`));

    c.save();
    drawFutShieldPath(x, y, cw, ch);
    const cg = c.createLinearGradient(x, y, x + cw, y + ch);
    cg.addColorStop(0, pal.card1); cg.addColorStop(0.55, pal.bg2); cg.addColorStop(1, pal.card2);
    c.fillStyle = cg;
    c.shadowColor = item.isMvp ? pal.acc2 : "rgba(0,0,0,0.75)";
    c.shadowBlur = item.isMvp ? 32 : 18;
    c.fill();
    c.restore();

    // Brillo diagonal holográfico + borde interior del escudo
    c.save();
    drawFutShieldPath(x, y, cw, ch);
    c.clip();
    const sheen = c.createLinearGradient(x, y, x + cw, y + ch * 0.65);
    sheen.addColorStop(0, "rgba(255,255,255,0.22)");
    sheen.addColorStop(0.38, "rgba(255,255,255,0.03)");
    sheen.addColorStop(0.55, "rgba(255,255,255,0.14)");
    sheen.addColorStop(1, "rgba(0,0,0,0.25)");
    c.fillStyle = sheen;
    c.fillRect(x, y, cw, ch);

    // Aura luminosa detrás del retrato
    const aura = c.createRadialGradient(x + cw * 0.65, y + ch * 0.34, 10, x + cw * 0.65, y + ch * 0.34, 96);
    aura.addColorStop(0, item.isMvp ? "rgba(250, 204, 21, 0.55)" : "rgba(125, 211, 252, 0.42)");
    aura.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = aura;
    c.fillRect(x, y, cw, ch * 0.65);

    // Foto jugador recortada a la derecha con fundido inferior
    if (pImg) {
      const sw = pImg.naturalWidth || pImg.width, sh = pImg.naturalHeight || pImg.height;
      const cropH = sw * (144 / 150);
      c.save();
      rr(x + 98, y + 18, 146, 140, 18);
      c.clip();
      c.drawImage(pImg, 0, sh * 0.015, sw, Math.min(sh, cropH), x + 98, y + 18, 146, 140);
      c.restore();
    }

    // Banda oscura metálica para nombre y stats
    const bandG = c.createLinearGradient(0, y + 150, 0, y + ch);
    bandG.addColorStop(0, "rgba(6, 10, 20, 0.78)");
    bandG.addColorStop(1, "rgba(4, 7, 14, 0.96)");
    c.fillStyle = bandG;
    c.fillRect(x, y + 154, cw, ch - 154);

    // Línea separadora dorada/hielo
    c.fillStyle = item.isMvp ? pal.acc2 : pal.acc;
    c.fillRect(x + 22, y + 154, cw - 44, 2.5);
    c.restore();

    // Doble contorno exterior del escudo FUT
    c.save();
    drawFutShieldPath(x, y, cw, ch);
    c.lineWidth = item.isMvp ? 6 : 4;
    c.strokeStyle = item.isMvp ? pal.acc2 : pal.acc;
    c.stroke();
    c.restore();

    // OVR + Posición + Escudo club a la izquierda
    c.save();
    c.textAlign = "center";
    c.fillStyle = pal.acc2;
    c.font = "900 66px 'Bebas Neue', Impact, sans-serif";
    c.fillText(String(item.ovr), x + 54, y + 76);
    c.fillStyle = "#ffffff";
    c.font = "800 20px 'Inter', sans-serif";
    c.fillText(item.meta.pos, x + 54, y + 101);
    if (goLogo) c.drawImage(goLogo, x + 36, y + 109, 36, 36);

    // Nombre + 3 stats top + motivo
    c.fillStyle = "#ffffff";
    c.font = "900 34px 'Bebas Neue', Impact, sans-serif";
    c.fillText(String(item.p.name || "").toUpperCase().slice(0, 14), pl.cx, y + 186);

    const top3 = (item.stats || []).slice(0, 3);
    c.font = "800 16px 'Inter', sans-serif";
    top3.forEach(([sk, sv], si) => {
      const sx = x + 52 + si * 80;
      c.fillStyle = pal.acc2; c.fillText(String(sv), sx, y + 210);
      c.fillStyle = "rgba(255,255,255,0.68)"; c.font = "700 12px 'Inter', sans-serif";
      c.fillText(sk, sx, y + 224);
      c.font = "800 16px 'Inter', sans-serif";
    });

    c.fillStyle = pal.acc;
    c.font = "700 15px 'Inter', sans-serif";
    c.fillText(String(item.reason || "").slice(0, 24), pl.cx, y + 246);

    // Corona MVP arriba de la carta
    if (item.isMvp) {
      rr(pl.cx - 66, y - 16, 132, 32, 16);
      c.fillStyle = "#facc15"; c.fill();
      c.lineWidth = 3; c.strokeStyle = "#181000"; c.stroke();
      c.fillStyle = "#181000";
      c.font = "900 18px 'Inter', sans-serif";
      c.fillText("👑 MVP", pl.cx, y + 6);
    }
    c.restore();
  }

  // 5) Pie oficial IG
  c.save();
  c.textAlign = "center";
  c.fillStyle = "rgba(255,255,255,0.85)";
  c.font = "900 32px 'Bebas Neue', Impact, sans-serif";
  c.fillText(`@GAMEOVERALCOY  ·  EQUIPO DE LA SEMANA ${active.jLabel}  ·  4ª DIVISIÓN`, W / 2, H - 34);
  c.restore();

  const a = document.createElement("a");
  a.download = `gameover-5ideal-${active.jLabel.toLowerCase()}.png`;
  a.href = canvas.toDataURL("image/png");
  a.click();
  return true;
}

// Logros y Trofeos estilo PlayStation/Xbox basados en datos reales de la temporada
export function computePlayerAchievements(ctx, pid) {
  const { S, resultOf, playerGoals, cardsTable, playerWallet } = ctx;
  const p = S.players.get(pid);
  if (!p) return [];
  const meta = getPlayerProfile(p);
  const played = S.matches.filter(resultOf);
  const myMatches = played.filter((m) => (m.actaPlayers?.length ? m.actaPlayers.includes(pid) : m.votes?.[pid] === "si"));
  const pj = myMatches.length;
  const gInfo = playerGoals(pid);
  const totalG = gInfo.total || 0;
  const maxGoalsOne = myMatches.reduce((mx, m) => Math.max(mx, +(m.goals?.[pid]) || 0), 0);
  const cRow = cardsTable().find(([x]) => x === pid)?.[1] || { y: 0, r: 0 };
  const totalCards = (cRow.y || 0) + (cRow.r || 0);
  const w = playerWallet ? playerWallet(pid) : { balance: 50, betsWon: 0 };
  const specials = getPlayerSpecialCards(ctx, pid);
  const hasMvp = specials.some((c) => c.isMvp);
  const hasXmas = specials.some((c) => c.tier === "xmas");
  const gkWall = meta.gk && myMatches.some((m) => (+m.golesRival || 0) <= 2);
  const defWin = !meta.gk && myMatches.some((m) => (+m.golesGO || 0) > (+m.golesRival || 0) && (+m.golesRival || 0) <= 2);
  const closedT = S.trainings.filter((t) => !t.suspended && toDate(t.pollDeadline) && toDate(t.pollDeadline) < new Date());
  const tYes = closedT.filter((t) => t.votes?.[pid] === "si").length;

  const list = [
    { id: "totw", icon: "⭐", title: "En el 5 Ideal", desc: "Entrar en un Equipo de la Semana", tier: "silver", ok: specials.length >= 1 },
    { id: "mvp", icon: "👑", title: "MVP de la Semana", desc: "Ser elegido MVP de la jornada", tier: "gold", ok: hasMvp },
    { id: "xmas", icon: "🎄", title: "Especial Navidad", desc: "Desbloquear carta Winter Wildcard", tier: "platinum", ok: hasXmas },
    { id: "hat", icon: "🎩", title: "Hat-Trick", desc: "Marcar 3+ goles en un partido", tier: "gold", ok: maxGoalsOne >= 3 },
    { id: "sniper", icon: "⚽", title: "Francotirador", desc: "Marcar 5+ goles en la temporada", tier: "gold", ok: totalG >= 5 },
    { id: "wall", icon: "🧱", title: "Muro de Alcoy", desc: meta.gk ? "Encajar 2 o menos en un partido" : "Ganar encajando 2 o menos", tier: "gold", ok: gkWall || defWin },
    { id: "iron", icon: "🔥", title: "Fijo del Míster", desc: "Jugar 4+ partidos esta temporada", tier: "silver", ok: pj >= 4 },
    { id: "train", icon: "🏃", title: "Currante del Miércoles", desc: "Asistir a 3+ entrenamientos", tier: "bronze", ok: tYes >= 3 },
    { id: "shark", icon: "🦈", title: "Tiburón Over 365", desc: "Ganar boleto o superar 70 pts", tier: "gold", ok: (w.betsWon || 0) >= 1 || (w.balance || 0) >= 70 },
    { id: "fair", icon: "😇", title: "Juego Limpio", desc: "3+ partidos jugados sin tarjetas", tier: "silver", ok: pj >= 3 && totalCards === 0 },
    { id: "cards", icon: "🟨", title: "Tarjetero del Club", desc: "Ver 2+ tarjetas en la temporada", tier: "bronze", ok: totalCards >= 2 },
  ];
  const unlockedCount = list.filter((a) => a.ok).length;
  list.unshift({
    id: "plat", icon: "🏆", title: "Platino Game Over", desc: "Desbloquear 6 o más logros",
    tier: "platinum", ok: unlockedCount >= 6,
  });
  return list;
}

export function achievementsCardHtml(ctx, pid) {
  const list = computePlayerAchievements(ctx, pid);
  if (!list.length) return "";
  const unlocked = list.filter((a) => a.ok).length;
  const sorted = [...list].sort((a, b) => (b.ok ? 1 : 0) - (a.ok ? 1 : 0));
  return `<div class="card">
    <div class="row-between" style="margin-bottom:8px">
      <h3 style="margin:0">🏅 Logros y Trofeos</h3>
      <span class="tag gold">${unlocked}/${list.length}</span>
    </div>
    <div class="ach-grid">
      ${sorted.map((a) => `<div class="ach-item tier-${a.tier} ${a.ok ? "ok" : "locked"}">
        <div class="ach-ico">${a.ok ? a.icon : "🔒"}</div>
        <div class="ach-txt">
          <b>${esc(a.title)}</b>
          <span>${esc(a.desc)}</span>
        </div>
      </div>`).join("")}
    </div>
  </div>`;
}

export function playerEvolutionCard(ctx, pid) {
  const { S, resultOf, playerWallet } = ctx;
  const played = S.matches.filter(resultOf);
  const w = playerWallet(pid);
  const base = computeFifaStats(ctx, pid);
  const specials = getPlayerSpecialCards(ctx, pid);

  const closedM = S.matches.filter((m) => toDate(m.pollDeadline) && toDate(m.pollDeadline) < new Date());
  let mStreak = 0;
  for (let i = closedM.length - 1; i >= 0; i--) {
    if (closedM[i].votes?.[pid] === "si") mStreak++;
    else break;
  }
  const closedT = [...S.trainings].filter((t) => !t.suspended && toDate(t.pollDeadline) && toDate(t.pollDeadline) < new Date()).reverse();
  let tStreak = 0;
  for (let i = closedT.length - 1; i >= 0; i--) {
    if (closedT[i].votes?.[pid] === "si") tStreak++;
    else break;
  }

  const bars = played.slice(-8).map((m) => ({
    label: m.jornada ? `J${m.jornada}` : (m.rival || "").slice(0, 3),
    g: +(m.goals?.[pid]) || 0,
  }));
  const maxG = Math.max(1, ...bars.map((b) => b.g));

  return `<div class="card">
    <h3>📈 Evolución y Vitrina de Cartas</h3>
    <div class="evo-pills">
      <div class="evo-pill"><b>${base ? `${base.ovr}${base.seasonDelta > 0 ? ` <small style="color:var(--ok)">+${base.seasonDelta}</small>` : ""}` : "—"}</b><span>Media FIFA</span></div>
      <div class="evo-pill"><b>🃏 ${specials.length}</b><span>Cartas TOTW</span></div>
      <div class="evo-pill"><b>🔥 ${mStreak}</b><span>Racha partidos</span></div>
      <div class="evo-pill"><b>💰 ${w.balance}</b><span>Over 365</span></div>
    </div>
    ${specials.length ? `<div class="muted small" style="margin:12px 0 6px">🃏 Cartas especiales desbloqueadas (toca para ver arriba)</div>
      <div class="totw-shelf">
        ${specials.map((c) => `<button type="button" class="shelf-card tier-${c.tier}" data-act="fifa-ver" data-pid="${esc(pid)}" data-cid="${esc(c.cardId)}">
          <div class="bebas" style="font-size:26px;line-height:1">${c.ovr}</div>
          <div style="font-size:11px;font-weight:800">${c.event.icon} ${esc(c.event.short)}</div>
          <div class="muted" style="font-size:10px">${esc(c.jLabel)} · ${esc(c.scoreTxt)}</div>
        </button>`).join("")}
      </div>` : ""}
    ${bars.length ? `<div class="muted small" style="margin:12px 0 6px">⚽ Goles por jornada</div>
      <div class="evo-chart">
        ${bars.map((b) => `<div class="evo-col">
          <span class="evo-val">${b.g || ""}</span>
          <div class="evo-bar-bg"><div class="evo-bar" style="height:${b.g ? Math.max(18, Math.round((b.g / maxG) * 100)) : 4}%"></div></div>
          <span class="evo-lbl">${esc(b.label)}</span>
        </div>`).join("")}
      </div>` : ""}
    <div class="muted small" style="margin-top:8px;text-align:center">
      Racha entrenos: ${tStreak} · Over 365: ${w.betsWon}/${w.betsN} boletos ganados · +${w.fantasyPts} pts Fantasy
    </div>
  </div>`;
}
