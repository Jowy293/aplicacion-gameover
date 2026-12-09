// Módulo de Multas: filtros Pendientes/Pagadas, filtro por jugador, pago en bloque y aviso previo al partido
import { esc, money } from "./utils.js";

export function pendingFinesBanner(S, finesOf) {
  const pend = finesOf(S.me).filter((f) => !f.paid).reduce((a, f) => a + (+f.price || 0), 0);
  if (pend <= 0) return "";
  return `<div class="banner">💸 Tienes <b>${money(pend)}</b> pendientes en la hucha de la cena.<button class="btn sm primary" data-act="tab" data-tab="multas">Ver multas</button></div>`;
}

export function renderFinesView(ctx) {
  const { S, backToMore, piggyBank, hasPerm, fineTypes, finesSummaryHtml, fineRow, pname, sortedPlayers } = ctx;
  const all = S.fines;
  const debt = {};
  for (const f of all) if (!f.paid) { (debt[f.playerId] ||= { sum: 0, n: 0 }); debt[f.playerId].sum += +f.price || 0; debt[f.playerId].n++; }
  const ranking = Object.entries(debt).filter(([pid]) => S.players.has(pid)).sort((a, b) => b[1].sum - a[1].sum);

  const stFilter = S.fineFilter || "all"; // all | pending | paid
  const plFilter = S.finePlayer || "";
  const filtered = all.filter((f) => {
    if (stFilter === "pending" && f.paid) return false;
    if (stFilter === "paid" && !f.paid) return false;
    if (plFilter && f.playerId !== plFilter) return false;
    return true;
  });
  const unpaidInView = filtered.filter((f) => !f.paid);

  return `${backToMore()}
    <div class="section-title"><h2>💸 Multas</h2><span class="muted small">${all.length} ${all.length === 1 ? "multa" : "multas"}</span></div>
    ${piggyBank()}
    ${hasPerm("canManageFines") ? `<div class="row2" style="margin-top:12px"><button class="btn primary" data-act="fine-edit">➕ Poner multa</button><button class="btn" data-act="fine-types">⚙️ Precios y hucha</button></div>` : ""}
    <div class="card" style="margin-top:12px"><h3>📋 Precios</h3>${fineTypes().map((t) => `<div class="admin-item"><span>${esc(t.name)}</span><b>${money(t.price)}</b></div>`).join("") || `<p class="muted small">No hay tipos de multa.</p>`}</div>
    <div class="card"><h3>🙋 Mis multas</h3>${finesSummaryHtml(S.me)}</div>
    ${ranking.length ? `<div class="card" style="padding:4px 12px"><h3 style="margin-top:10px">🧾 Quién debe</h3>${ranking.map(([pid, v], i) => `<div class="rate-row flat" data-act="player" data-id="${pid}"><span class="rk">${i + 1}</span><span class="nm">${esc(pname(pid))}</span><span class="muted small">${v.n} ${v.n === 1 ? "multa" : "multas"}</span><span class="avg lo" style="font-size:18px">${money(v.sum)}</span></div>`).join("")}</div>` : ""}
    <div class="section-title"><h3>Todas las multas</h3><span class="muted small">${filtered.length} mostradas</span></div>
    <div class="filter-bar">
      ${[["all", "Todas"], ["pending", "⏳ Pendientes"], ["paid", "✅ Pagadas"]].map(([k, l]) =>
        `<button type="button" class="btn sm ${stFilter === k ? "primary" : ""}" data-act="fine-filter" data-v="${k}">${l}</button>`).join("")}
    </div>
    <div style="display:flex;gap:8px;align-items:center;margin-bottom:10px">
      <select data-fine-player style="flex:1;padding:9px 10px">
        <option value="">👥 Todos los jugadores</option>
        ${sortedPlayers().map((p) => `<option value="${p.id}" ${plFilter === p.id ? "selected" : ""}>${esc(p.name)}${p.number ? " #" + esc(p.number) : ""}</option>`).join("")}
      </select>
      ${hasPerm("canManageFines") && unpaidInView.length ? `<button type="button" class="btn sm primary" style="white-space:nowrap" data-act="fine-pay-all">✅ Pagar (${unpaidInView.length})</button>` : ""}
    </div>
    ${filtered.length ? filtered.map((f) => fineRow(f)).join("") : `<div class="card empty">No hay multas con este filtro.</div>`}`;
}
