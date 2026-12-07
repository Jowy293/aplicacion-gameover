// Vistas de la liga: Pichichi de Cuarta División y actas de partidos de toda la liga
import { esc, toDate, fmt } from "./utils.js";

export function renderLeagueActaHtml(m) {
  const a = m?.acta;
  if (!a || (!(a.home || []).length && !(a.away || []).length)) return "";
  const sideHtml = (title, list) => {
    if (!list?.length) return `<div class="acta-col"><b>${esc(title)}</b><div class="muted small">Sin incidencias</div></div>`;
    return `<div class="acta-col"><b>${esc(title)}</b>${list.map((p) => {
      const ev = [
        p.g ? `⚽${p.g > 1 ? "×" + p.g : ""}${p.m?.length ? ` (${p.m.join(", ")})` : ""}` : "",
        p.y ? "🟨".repeat(p.y) : "",
        p.r ? "🟥".repeat(p.r) : "",
      ].filter(Boolean).join(" ");
      return `<div class="acta-row"><span>${esc(p.n)}</span><span class="acta-ev">${ev}</span></div>`;
    }).join("")}</div>`;
  };
  return `<div class="acta-box">
    <div class="bebas" style="font-size:20px;color:var(--gold);margin-bottom:6px">📋 Acta del partido</div>
    <div class="acta-grid">
      ${sideHtml(m.home, a.home)}
      ${sideHtml(m.away, a.away)}
    </div>
  </div>`;
}

export function viewLeaguePichichi(S, { crestImg, teamCrest }) {
  const data = S.leagueScorers;
  const list = data?.scorers || [];
  if (!list.length) {
    return `<div class="card empty">Todavía no se ha sincronizado el Pichichi de Cuarta División.<br><span class="muted small">Se actualiza automáticamente desde ligacomarcal.com.</span></div>`;
  }
  const upd = toDate(data.updatedAt);
  return `<div class="card" style="padding:4px 12px">
    ${list.map((s) => `<div class="rate-row flat ${s.isGameOver ? "meRow" : ""}">
      <span class="rk">${s.pos <= 3 ? ["🥇", "🥈", "🥉"][s.pos - 1] : s.pos}</span>
      <span class="nm"><span class="rowteam">${crestImg(teamCrest(s.team))}<span>${esc(s.name)}<small class="muted" style="display:block;font-weight:400;font-size:11.5px">${esc(s.team)}${s.pj ? ` · ${s.pj} PJ` : ""}</small></span></span></span>
      <span></span>
      <span class="avg hi">${s.goals}</span>
    </div>`).join("")}
  </div>
  ${upd ? `<p class="muted small" style="text-align:center">🔄 Sincronizado automáticamente · ${fmt(upd, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</p>` : ""}`;
}
