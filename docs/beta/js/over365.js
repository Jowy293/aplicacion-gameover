// Motor estadístico y cartera de puntos de Over 365 (100% basado en datos reales de la liga)
import { slug } from "./utils.js";

export const BET_BASE_POINTS = 50;

export const DEFAULT_CUSTOM_SPECIALS = [
  { id: "cordon-enrique", label: "👟 A Enrique se le desata el cordón +3 veces", odd: 3.50, bonus: true },
  { id: "valero-cae-mas3", label: "🤸 Valero se cae al suelo +3 veces", odd: 1.45, bonus: false },
  { id: "valero-cae-menos3", label: "⚖️ Valero se cae al suelo -3 veces", odd: 3.40, bonus: true },
  { id: "victor-cielo-mas3", label: "🚀 Víctor manda el balón al cielo +3 veces", odd: 1.50, bonus: false },
  { id: "victor-cielo-menos3", label: "🎯 Víctor manda el balón al cielo -3 veces", odd: 3.20, bonus: true },
  { id: "llorens-penalti", label: "🧤 Llorens provoca al menos 1 penalti", odd: 2.60, bonus: true },
];

export const realScorers = (arr) => (arr || []).filter((x) => !String(x).startsWith("bet:"));
export const betTokens = (arr) => (arr || []).filter((x) => String(x).startsWith("bet:"));

export function poissonProb(lambda, k) {
  let f = 1;
  for (let i = 2; i <= k; i++) f *= i;
  return Math.exp(-lambda) * Math.pow(lambda, k) / f;
}

export function poissonAtLeast(lambda, k) {
  let p = 0;
  for (let i = 0; i < k; i++) p += poissonProb(lambda, i);
  return Math.max(0.03, Math.min(0.95, 1 - p));
}

export function probToOdd(p, underdogBoost = 1) {
  const raw = (0.94 / Math.max(0.035, Math.min(0.92, p))) * underdogBoost;
  return Math.max(1.15, Math.min(28.0, Math.round(raw * 100) / 100));
}

export function comboBoostFor(n) {
  return n >= 4 ? 1.35 : n === 3 ? 1.20 : n === 2 ? 1.10 : 1;
}

// Detecta el número de veces (+N, -N o "al menos N") dentro del texto de una cuota especial
export function parseSpecialCount(label = "") {
  const s = String(label || "");
  let m = s.match(/([+\-])\s*(\d+)/);
  if (m) return { n: Math.max(1, +m[2]), dir: m[1] === "-" ? "under" : "over", match: m[0], sign: m[1] };
  m = s.match(/(al menos|mínimo|minimo|más de|mas de|menos de)\s+(\d+)/i);
  if (m) {
    const dir = /menos/i.test(m[1]) ? "under" : "over";
    return { n: Math.max(1, +m[2]), dir, match: m[0], prefix: m[1] };
  }
  m = s.match(/(\d+)/);
  if (m) return { n: Math.max(1, +m[1]), dir: "over", match: m[0], plain: true };
  return null;
}

// Reemplaza el número en la etiqueta y ajusta singular/plural básico (vez/veces, penalti/penaltis, gol/goles)
export function replaceSpecialCount(label, nextN) {
  const s = String(label || "");
  const n = Math.max(1, Math.min(20, Math.round(nextN)));
  let out = s;
  if (/([+\-])\s*\d+/.test(out)) {
    out = out.replace(/([+\-])\s*\d+/, `$1${n}`);
  } else if (/(al menos|mínimo|minimo|más de|mas de|menos de)\s+\d+/i.test(out)) {
    out = out.replace(/(al menos|mínimo|minimo|más de|mas de|menos de)\s+\d+/i, `$1 ${n}`);
  } else if (/\d+/.test(out)) {
    out = out.replace(/\d+/, String(n));
  } else {
    out = `${out.trim()} +${n} veces`;
  }
  if (n === 1) {
    out = out.replace(/\bveces\b/gi, "vez").replace(/\bpenaltis\b/gi, "penalti").replace(/\bgoles\b/gi, "gol");
  } else {
    out = out.replace(/\bvez\b/gi, "veces").replace(/\bpenalti\b/gi, "penaltis").replace(/\bgol\b/gi, "goles");
  }
  return out;
}

// Recalcula la cuota automáticamente usando Poisson al cambiar el umbral de veces (prevN -> nextN)
export function recalcSpecialOdd(dir, prevN, nextN, curOdd) {
  const odd0 = Math.max(1.08, Math.min(35, parseFloat(String(curOdd || "2").replace(",", ".")) || 2));
  if (prevN === nextN) return odd0;
  const p0 = Math.max(0.025, Math.min(0.92, 0.94 / odd0));
  // Búsqueda binaria de lambda (media esperada por partido) tal que P_dir(lambda, prevN) ≈ p0
  let lo = 0.04, hi = 18.0;
  for (let i = 0; i < 22; i++) {
    const mid = (lo + hi) / 2;
    const pOver = poissonAtLeast(mid, prevN);
    if (dir === "under") {
      const pUnder = 1 - pOver;
      if (pUnder > p0) lo = mid; else hi = mid;
    } else {
      if (pOver < p0) lo = mid; else hi = mid;
    }
  }
  const lambda = (lo + hi) / 2;
  const pNewOver = poissonAtLeast(lambda, nextN);
  const pNew = dir === "under" ? Math.max(0.02, Math.min(0.92, 1 - pNewOver)) : pNewOver;
  return probToOdd(pNew);
}

export function createOver365Engine(ctx) {
  const { S, resultOf, fxStatus, predPoints, playerGoals, cardsTable, seasonRatings, matchRatings, pname, isStaff } = ctx;

  function teamGoalStats(teamName) {
    const k = slug(String(teamName || "").replace(/\./g, ""));
    const row = (S.clas?.teams || []).find((t) => slug(String(t.name).replace(/\./g, "")) === k);
    let gf = 0, gc = 0, pj = 0;
    for (const j of S.leagueCal?.jornadas || []) {
      for (const m of j.matches || []) {
        if (m.golesHome == null || m.golesAway == null) continue;
        if (slug(String(m.home).replace(/\./g, "")) === k) { gf += +m.golesHome; gc += +m.golesAway; pj++; }
        else if (slug(String(m.away).replace(/\./g, "")) === k) { gf += +m.golesAway; gc += +m.golesHome; pj++; }
      }
    }
    const games = pj || row?.pj || 1;
    return {
      pos: row?.pos ?? 7,
      pts: row?.pts ?? 6,
      pj: games,
      gf,
      gc,
      gfAvg: pj ? gf / pj : 2.6,
      gcAvg: pj ? gc / pj : 2.6,
      formPts: [...(row?.form || "")].reduce((a, c) => a + (c === "G" ? 3 : c === "E" ? 1 : 0), 0),
    };
  }

  function computeMatchOdds(m) {
    const go = teamGoalStats("Game Over FC");
    const rv = teamGoalStats(m.rival);
    const homeAdv = m.isHome !== false ? 1.07 : 0.94;
    const expGO = Math.max(0.8, Math.min(6.5, ((go.gfAvg + rv.gcAvg) / 2) * homeAdv));
    const expRV = Math.max(0.8, Math.min(6.5, ((rv.gfAvg + go.gcAvg) / 2) / homeAdv));
    const expTot = expGO + expRV;

    let p1 = 0, pX = 0, p2 = 0, pGol3 = 0;
    for (let i = 0; i <= 12; i++) {
      const pi = poissonProb(expGO, i);
      for (let j = 0; j <= 12; j++) {
        const p = pi * poissonProb(expRV, j);
        if (i > j) p1 += p; else if (i === j) pX += p; else p2 += p;
        if (i - j >= 3) pGol3 += p;
      }
    }
    const posDiff = (rv.pos - go.pos) * 0.015;
    const strDiff = ((go.pts / go.pj) - (rv.pts / rv.pj)) * 0.08 + posDiff + (go.formPts - rv.formPts) * 0.008;
    p1 = Math.max(0.07, Math.min(0.85, p1 + strDiff));
    p2 = Math.max(0.07, Math.min(0.85, p2 - strDiff));
    pX = Math.max(0.08, 1 - p1 - p2);

    const playedGO = S.matches.filter(resultOf);
    const nPlayed = Math.max(1, playedGO.length);
    const totCards = playedGO.reduce((a, x) => a + Object.values(x.cards || {}).reduce((s, c) => s + (+c?.y || 0) + (+c?.r || 0), 0), 0);
    const totReds = playedGO.reduce((a, x) => a + Object.values(x.cards || {}).reduce((s, c) => s + (+c?.r || 0), 0), 0);
    const cardsAvg = totCards / nPlayed;
    const redRate = Math.max(0.05, Math.min(0.45, (totReds + 0.3) / (nPlayed + 2)));
    const hatCount = playedGO.filter((x) => Object.values(x.goals || {}).some((n) => +n >= 3)).length;
    const hatProb = Math.max(0.04, Math.min(0.45, ((hatCount + 0.35) / (nPlayed + 2.5)) * (expGO / Math.max(1.5, go.gfAvg))));

    const boost1 = p1 < 0.34 ? 1.25 : p1 < 0.44 ? 1.12 : 1;
    const boost2 = p2 < 0.34 ? 1.25 : p2 < 0.44 ? 1.12 : 1;
    const o1 = probToOdd(p1, boost1);
    const oX = probToOdd(pX, 1.10);
    const o2 = probToOdd(p2, boost2);

    const baseLine = Math.max(3.5, Math.min(9.5, Math.floor(expTot) + 0.5));
    const hiLine = baseLine + 1;
    const pOvBase = poissonAtLeast(expTot, Math.ceil(baseLine));
    const pOvHi = poissonAtLeast(expTot, Math.ceil(hiLine));
    const goLineA = expGO >= 3.2 ? 3 : 2;
    const goLineB = goLineA + 1;
    const concLine = expRV >= 3.2 ? 3 : 2;
    const pBtts = poissonAtLeast(expGO, 1) * poissonAtLeast(expRV, 1);

    return {
      go, rv, expGO, expRV, expTot, cardsAvg, redRate, hatProb, pGol3,
      underdog: p1 < p2 - 0.08 ? "GO" : p2 < p1 - 0.08 ? "RV" : null,
      exactOdd: (g, r) => probToOdd(poissonProb(expGO, g) * poissonProb(expRV, r), 1.15),
      markets: [
        {
          group: "res", title: "Resultado final (1 X 2) · Bonus al menos favorito",
          opts: [
            { code: "bet:res:1", label: "Game Over", odd: o1, bonus: boost1 > 1 },
            { code: "bet:res:X", label: "Empate", odd: oX, bonus: false },
            { code: "bet:res:2", label: m.rival, odd: o2, bonus: boost2 > 1 },
          ],
        },
        {
          group: "tot", title: `Total de goles (media esperada: ${expTot.toFixed(1).replace(".", ",")})`,
          opts: [
            { code: `bet:tot:ov:${baseLine}`, label: `Más de ${baseLine}`, odd: probToOdd(pOvBase) },
            { code: `bet:tot:un:${baseLine}`, label: `Menos de ${baseLine}`, odd: probToOdd(1 - pOvBase) },
            { code: `bet:tot:ov:${hiLine}`, label: `Más de ${hiLine}`, odd: probToOdd(pOvHi, 1.1) },
          ],
        },
        {
          group: "go", title: `Ataque Game Over (${go.gfAvg.toFixed(1).replace(".", ",")} GF/part.)`,
          opts: [
            { code: `bet:go:${goLineA}p`, label: `GO marca ${goLineA}+`, odd: probToOdd(poissonAtLeast(expGO, goLineA)) },
            { code: `bet:go:${goLineB}p`, label: `GO marca ${goLineB}+`, odd: probToOdd(poissonAtLeast(expGO, goLineB), 1.12) },
          ],
        },
        {
          group: "def", title: `Defensa Game Over (${go.gcAvg.toFixed(1).replace(".", ",")} GC/part.)`,
          opts: [
            { code: `bet:def:u${concLine}`, label: `GO encaja < ${concLine}`, odd: probToOdd(1 - poissonAtLeast(expRV, concLine), 1.1) },
            { code: "bet:def:cs0", label: "Portería a cero GO", odd: probToOdd(poissonProb(expRV, 0), 1.25), bonus: true },
            { code: "bet:def:btts", label: "Ambos marcan", odd: probToOdd(pBtts) },
          ],
        },
      ],
    };
  }

  function playerPropOdds(pid, oddsData) {
    const playedMs = S.matches.filter(resultOf);
    const played = Math.max(1, playedMs.length);
    const g = playerGoals(pid).total;
    const attackFactor = oddsData ? Math.max(0.65, Math.min(1.5, oddsData.expGO / Math.max(1.5, oddsData.go.gfAvg))) : 1;
    const gRate = Math.max(0.06, ((g + 0.35) / (played + 1.5)) * attackFactor);
    const cRow = cardsTable().find(([id]) => id === pid)?.[1];
    const cTot = (cRow?.y || 0) + (cRow?.r || 0) * 1.5;
    const cRate = Math.max(0.06, (cTot + 0.3) / (played + 2));

    const withLineup = playedMs.filter((m) => m.lineup?.starters?.length || m.lineup?.gk);
    const starts = withLineup.filter((m) => m.lineup?.gk === pid || (m.lineup?.starters || []).includes(pid)).length;
    const titRate = withLineup.length
      ? Math.max(0.15, Math.min(0.85, (starts + 0.6) / (withLineup.length + 1.5)))
      : 0.48;

    const sr = seasonRatings();
    const avg = sr[pid]?.avg ?? 6.2;
    const mvpProb = Math.max(0.06, Math.min(0.38, 0.12 + (avg - 6.2) * 0.08));

    return {
      gol: probToOdd(Math.min(0.72, gRate), g === 0 ? 1.15 : 1),
      dob: probToOdd(Math.min(0.34, gRate * gRate * 0.72), 1.18),
      tar: probToOdd(Math.min(0.58, cRate), cTot === 0 ? 1.15 : 1),
      tit: probToOdd(titRate),
      mvp: probToOdd(mvpProb, 1.12),
    };
  }

  function betSpecials(oddsData) {
    const pTar3 = oddsData ? poissonAtLeast(Math.max(0.8, oddsData.cardsAvg), 3) : 0.34;
    const builtin = [
      { code: "bet:sp:hat", label: "🎩 Hat-Trick de un jugador GO", odd: probToOdd(oddsData?.hatProb ?? 0.16, 1.12), bonus: true },
      { code: "bet:sp:red", label: "🟥 Tarjeta roja en Game Over", odd: probToOdd(oddsData?.redRate ?? 0.18, 1.10), bonus: true },
      { code: "bet:sp:tar3", label: `🟨 3+ tarjetas GO (media ${oddsData ? oddsData.cardsAvg.toFixed(1) : "2.0"}/part.)`, odd: probToOdd(pTar3), bonus: false },
      { code: "bet:sp:gol3", label: "💥 Goleada: GO gana por 3+", odd: probToOdd(Math.max(0.04, oddsData?.pGol3 ?? 0.18), 1.15), bonus: true },
    ];
    const custom = (S.betCustom?.specials ?? DEFAULT_CUSTOM_SPECIALS).map((c) => ({
      code: `bet:cu:${c.id}`,
      id: c.id,
      label: c.label,
      odd: Math.max(1.05, +c.odd || 2.0),
      bonus: c.bonus !== false,
      custom: true,
    }));
    return [...custom, ...builtin];
  }

  function betCodeLabel(code, m) {
    if (code === "bet:res:1") return "Gana Game Over";
    if (code === "bet:res:X") return "Empate";
    if (code === "bet:res:2") return `Gana ${m?.rival || "Rival"}`;
    if (code.startsWith("bet:tot:ov:")) return `Más de ${code.split(":")[3]} goles`;
    if (code.startsWith("bet:tot:un:")) return `Menos de ${code.split(":")[3]} goles`;
    if (code === "bet:tot:ov5") return "Más de 5.5 goles";
    if (code === "bet:tot:un5") return "Menos de 5.5 goles";
    if (code.startsWith("bet:go:")) return `GO marca ${code.split(":")[2].replace("p", "+")} goles`;
    if (code === "bet:def:cs0") return "Portería a cero GO";
    if (code === "bet:def:btts" || code === "bet:btts:si") return "Ambos marcan";
    if (code === "bet:btts:no") return "Portería a cero";
    if (code.startsWith("bet:def:u")) return `GO encaja menos de ${code.slice(9)}`;
    if (code.startsWith("bet:cs:")) return `Marcador exacto ${code.slice(7)} (GO-Rival)`;
    if (code.startsWith("bet:p:")) {
      const [, , kind, pid] = code.split(":");
      const nm = pname(pid);
      if (kind === "gol") return `⚽ ${nm} marca gol`;
      if (kind === "dob") return `🔥🔥 ${nm} marca doblete (2+)`;
      if (kind === "tar") return `🟨 ${nm} ve tarjeta`;
      if (kind === "tit") return `👟 ${nm} sale titular`;
      if (kind === "mvp") return `🌟 ${nm} MVP del partido`;
    }
    const sp = betSpecials().find((s) => s.code === code);
    if (sp) return sp.label;
    return code;
  }

  function evalBetCode(m, code) {
    if (!resultOf(m)) return null;
    const go = +m.golesGO, rv = +m.golesRival, tot = go + rv;
    if (code === "bet:res:1") return go > rv;
    if (code === "bet:res:X") return go === rv;
    if (code === "bet:res:2") return go < rv;
    if (code.startsWith("bet:tot:ov:")) return tot > parseFloat(code.split(":")[3]);
    if (code.startsWith("bet:tot:un:")) return tot < parseFloat(code.split(":")[3]);
    if (code === "bet:tot:ov5") return tot > 5.5;
    if (code === "bet:tot:un5") return tot < 5.5;
    if (code === "bet:btts:si" || code === "bet:def:btts") return go > 0 && rv > 0;
    if (code === "bet:btts:no") return go === 0 || rv === 0;
    if (code === "bet:def:cs0") return rv === 0;
    if (code.startsWith("bet:def:u")) return rv < parseInt(code.slice(9), 10);
    if (code.startsWith("bet:go:")) {
      const val = code.split(":")[2];
      if (val.endsWith("p")) return go >= parseInt(val, 10);
      if (val === "02") return go <= 2;
    }
    if (code.startsWith("bet:cs:")) {
      const [eg, er] = code.slice(7).split("-").map(Number);
      return go === eg && rv === er;
    }
    if (code.startsWith("bet:p:")) {
      const [, , kind, pid] = code.split(":");
      if (kind === "gol") return (+(m.goals?.[pid]) || 0) >= 1;
      if (kind === "dob") return (+(m.goals?.[pid]) || 0) >= 2;
      if (kind === "tar") return ((+(m.cards?.[pid]?.y) || 0) + (+(m.cards?.[pid]?.r) || 0)) >= 1;
      if (kind === "tit") {
        if (!m.lineup?.starters?.length && !m.lineup?.gk) return null;
        return m.lineup.gk === pid || (m.lineup.starters || []).includes(pid);
      }
      if (kind === "mvp") {
        const r = matchRatings(m.id);
        const entries = Object.entries(r).filter(([, v]) => v.avg != null);
        if (!entries.length) return null;
        const maxAvg = Math.max(...entries.map(([, v]) => v.avg));
        return r[pid]?.avg != null && r[pid].avg >= maxAvg - 1e-6;
      }
    }
    if (code === "bet:sp:hat") return Object.values(m.goals || {}).some((n) => +n >= 3);
    if (code === "bet:sp:red") return Object.values(m.cards || {}).some((c) => (+c?.r || 0) >= 1);
    if (code === "bet:sp:tar3") return Object.values(m.cards || {}).reduce((a, c) => a + (+c?.y || 0) + (+c?.r || 0), 0) >= 3;
    if (code === "bet:sp:gol3") return (go - rv) >= 3;
    if (code.startsWith("bet:cu:")) {
      const cid = code.slice(7);
      if (m.customHits && typeof m.customHits[cid] === "boolean") return m.customHits[cid];
      return null;
    }
    return null;
  }

  function betOddForCode(code, oddsData) {
    const o = oddsData.markets.flatMap((g) => g.opts).find((x) => x.code === code);
    if (o) return o.odd;
    if (code.startsWith("bet:cs:")) {
      const [eg, er] = code.slice(7).split("-").map(Number);
      return oddsData.exactOdd(eg, er);
    }
    if (code.startsWith("bet:p:")) {
      const [, , kind, pid] = code.split(":");
      return playerPropOdds(pid, oddsData)[kind] || 2.5;
    }
    const sp = betSpecials(oddsData).find((s) => s.code === code);
    if (sp) return sp.odd;
    return 1.80;
  }

  function parseBetSlip(m, pr) {
    const toks = betTokens(pr?.scorers);
    const picks = toks.filter((t) => !t.startsWith("bet:stake:") && !t.startsWith("bet:odd:"));
    const stakeTok = toks.find((t) => t.startsWith("bet:stake:"));
    const oddTok = toks.find((t) => t.startsWith("bet:odd:"));
    const stake = stakeTok ? Math.max(1, Math.min(500, +stakeTok.split(":")[2] || 25)) : 25;
    const oddsData = computeMatchOdds(m);
    const detailed = picks.map((code) => ({
      code,
      label: betCodeLabel(code, m),
      odd: betOddForCode(code, oddsData),
      hit: evalBetCode(m, code),
    }));
    const boost = comboBoostFor(detailed.length);
    const calcMult = Math.round(detailed.reduce((a, x) => a * x.odd, 1) * boost * 100) / 100;
    const mult = oddTok ? (+oddTok.split(":")[2] || calcMult) : calcMult;
    const potential = detailed.length ? Math.round(stake * mult) : 0;
    const settled = !!resultOf(m) && detailed.length > 0 && detailed.every((x) => x.hit !== null);
    const won = settled && detailed.every((x) => x.hit === true);
    return { picks, detailed, stake, boost, mult, potential, settled, won, payout: won ? potential : 0 };
  }

  function playerWallet(pid, excludeMatchId = null) {
    let fantasyPts = 0, staked = 0, wonPts = 0, betsN = 0, betsWon = 0;
    for (const m of S.matches) {
      if (fxStatus(m) === "off") continue;
      const pr = S.preds.get(m.id)?.get(pid);
      if (!pr) continue;
      if (resultOf(m)) {
        const r = predPoints(m, pr);
        if (r) fantasyPts += r.total;
      }
      const slip = parseBetSlip(m, pr);
      if (!slip.picks.length) continue;
      if (m.id !== excludeMatchId) staked += slip.stake;
      if (slip.settled) {
        betsN++;
        if (slip.won) { betsWon++; wonPts += slip.payout; }
      }
    }
    const balance = Math.max(0, BET_BASE_POINTS + fantasyPts + wonPts - staked);
    return { balance, base: BET_BASE_POINTS, fantasyPts, wonPts, staked, betsN, betsWon };
  }

  function betLeaderboard() {
    return [...S.players.values()]
      .filter((p) => !isStaff(p))
      .map((p) => [p.id, playerWallet(p.id)])
      .sort((a, b) => b[1].balance - a[1].balance || b[1].wonPts - a[1].wonPts);
  }

  return {
    teamGoalStats,
    computeMatchOdds,
    playerPropOdds,
    betSpecials,
    betCodeLabel,
    evalBetCode,
    betOddForCode,
    parseBetSlip,
    playerWallet,
    betLeaderboard,
  };
}
