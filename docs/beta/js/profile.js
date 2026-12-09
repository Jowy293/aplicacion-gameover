// Historial personal de evolución para el Perfil (goles por jornada, racha de asistencia y saldo Over 365)
import { esc, toDate } from "./utils.js";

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
