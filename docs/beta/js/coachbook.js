// =====================================================================
//  CUADERNO PRIVADO DEL MÍSTER (SOLO ENTRENADOR + LECTORES AUTORIZADOS)
//  - Registro de entrenos: quién asistió + jugadas/ejercicios trabajados
//  - Alerta automática de 30 días para no repetir jugadas en al menos 1 mes
//  - Seguimiento de partidos: quién cumple lo hablado en el vestuario
//  - Control de privacidad: Toni elige quién más puede leerlo
// =====================================================================
import { esc, toDate, fmtDay, cap } from "./utils.js?v=1.10";

const DAY_MS = 86400000;

function daysAgo(isoDate) {
  if (!isoDate) return 999;
  const d = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(d.getTime())) return 999;
  return Math.max(0, Math.floor((Date.now() - d.getTime()) / DAY_MS));
}

function fmtShortIso(iso) {
  if (!iso) return "";
  const [, m, d] = String(iso).split("-");
  return d && m ? `${d}/${m}` : iso;
}

// Mapa de última fecha trabajada para cada jugada/ejercicio (en minúsculas normalizado)
export function buildDrillLastUsedMap(entries = []) {
  const map = new Map(); // normKey -> { label, date, days }
  for (const e of entries) {
    const dt = e.date || "";
    const allItems = [...(e.plays || []), ...(e.drills || [])].map((s) => String(s || "").trim()).filter(Boolean);
    for (const label of allItems) {
      const k = label.toLowerCase();
      const prev = map.get(k);
      if (!prev || dt > prev.date) {
        map.set(k, { label, date: dt, days: daysAgo(dt) });
      }
    }
  }
  return map;
}

export function renderCoachBookView(ctx) {
  const { S, sortedPlayers, isStaff, isHeadCoach, isAdmin, canEditCoachBook } = ctx;
  // Si está abierto el formulario de entreno o partido, mostrarlo inline dentro de la vista (sin modal scrolleable ni desbordes)
  if (S.cbForm?.type === "train") return `<div class="card cb-form-card">${coachTrainModalHtml(ctx, S.cbForm.id || null)}</div>`;
  if (S.cbForm?.type === "match") return `<div class="card cb-form-card">${coachMatchModalHtml(ctx, S.cbForm.id || null)}</div>`;
  const book = S.coachBook || { trainings: [], matches: [] };
  const tEntries = [...(book.trainings || [])].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  const mEntries = [...(book.matches || [])].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  const sub = S.coachSub || "entrenos";
  const canEdit = canEditCoachBook();
  const canShare = isHeadCoach() || isAdmin();
  const readers = Array.isArray(S.coachAccess?.readers) ? S.coachAccess.readers : [];
  const savedPlays = (S.tacticsDoc?.plays || []).map((pl) => pl.name).filter(Boolean);
  const drillMap = buildDrillLastUsedMap(tEntries);
  const recent30 = [...drillMap.values()].filter((x) => x.days < 30).sort((a, b) => a.days - b.days);
  const freePlays = savedPlays.filter((nm) => {
    const info = drillMap.get(nm.toLowerCase());
    return !info || info.days >= 30;
  });

  const allUsers = sortedPlayers().filter((p) => p.id !== "toni-dt");

  const header = `<div class="card hero" style="margin-bottom:10px">
    <div class="row-between" style="gap:8px;flex-wrap:wrap">
      <div>
        <h3 style="margin:0">📓 Cuaderno del Míster</h3>
        <div class="muted small" style="margin-top:2px">
          ${canEdit ? "🔒 Privado del entrenador" : "👀 Acceso de lectura autorizado por el míster"} · ${readers.length ? `+${readers.length} ${readers.length === 1 ? "lector" : "lectores"}` : "Solo entrenador"}
        </div>
      </div>
      ${canShare ? `<button type="button" class="btn sm" data-act="cb-toggle-readers">🔐 Quién puede leerlo</button>` : ""}
    </div>
    ${S.cbShowReaders && canShare ? `<div style="margin-top:10px;padding-top:10px;border-top:1px dashed var(--card-b)">
      <div class="muted small" style="margin-bottom:6px">Toca las personas a las que das permiso para <b>leer</b> el cuaderno (solo el entrenador puede editar):</div>
      <div class="perm-chips">
        ${allUsers.map((p) => {
          const on = readers.includes(p.id);
          return `<button type="button" class="perm-chip ${on ? "on" : ""}" data-act="cb-reader" data-id="${esc(p.id)}">${on ? "✓ " : ""}${isStaff(p) ? esc(p.position) : "#" + esc(p.number)} ${esc(p.name)}</button>`;
        }).join("")}
      </div>
    </div>` : ""}
    <div class="subtabs" style="margin-top:10px">
      <button type="button" class="btn sm ${sub === "entrenos" ? "on" : ""}" data-act="cb-sub" data-k="entrenos">🏋️ Entrenos y Jugadas (${tEntries.length})</button>
      <button type="button" class="btn sm ${sub === "partidos" ? "on" : ""}" data-act="cb-sub" data-k="partidos">🗣️ Partidos Vestuario (${mEntries.length})</button>
      <button type="button" class="btn sm ${sub === "resumen" ? "on" : ""}" data-act="cb-sub" data-k="resumen">📊 Resumen Plantilla</button>
    </div>
  </div>`;

  // ==================== 1) ENTRENOS Y JUGADAS (CONTROL 1 MES) ====================
  if (sub === "entrenos") {
    return `${header}
      ${canEdit ? `<button type="button" class="btn primary block" style="margin-bottom:10px" data-act="cb-train-edit">➕ Apuntar entreno y jugadas trabajadas</button>` : ""}

      <div class="card" style="margin-bottom:10px">
        <div class="row-between">
          <h4 style="margin:0">🚦 Control de repetición (últimos 30 días)</h4>
          <span class="tag ${recent30.length ? "gold" : "ok"}">${recent30.length} recientes</span>
        </div>
        <p class="muted small" style="margin:4px 0 8px">Lo que esté en <b>naranja</b> ya se trabajó hace menos de 1 mes (evita repetirlo). Lo <b>verde</b> lleva +30 días libre.</p>
        ${recent30.length ? `<div class="cb-chips">
          ${recent30.map((x) => `<span class="cb-tag warn">🟠 ${esc(x.label)} <small>hace ${x.days}d (${fmtShortIso(x.date)})</small></span>`).join("")}
        </div>` : `<p class="muted small" style="margin:0">Todavía no hay ejercicios apuntados en los últimos 30 días.</p>`}
        ${freePlays.length ? `<div class="muted small" style="margin:10px 0 5px">🟢 Jugadas de la pizarra libres (+1 mes sin repetir):</div>
          <div class="cb-chips">${freePlays.map((nm) => `<span class="cb-tag ok">🟢 ${esc(nm)}</span>`).join("")}</div>` : ""}
      </div>

      ${tEntries.length ? tEntries.map((e) => {
        const d = e.date ? new Date(`${e.date}T12:00:00`) : null;
        const ago = daysAgo(e.date);
        const attNames = (e.attendees || []).map((pid) => S.players.get(pid)).filter(Boolean);
        const allWork = [...(e.plays || []).map((x) => ({ t: x, p: true })), ...(e.drills || []).map((x) => ({ t: x, p: false }))];
        return `<div class="card" style="margin-bottom:10px">
          <div class="row-between" style="gap:8px">
            <div>
              <b>${d ? cap(fmtDay(d)) : esc(e.date)}</b>
              <span class="muted small" style="margin-left:6px">(${ago === 0 ? "hoy" : ago === 1 ? "ayer" : `hace ${ago} días`})</span>
            </div>
            ${canEdit ? `<div class="acts" style="margin:0"><button type="button" class="btn sm" data-act="cb-train-edit" data-id="${esc(e.id)}">✏️</button><button type="button" class="btn sm" data-act="cb-train-del" data-id="${esc(e.id)}">🗑️</button></div>` : ""}
          </div>
          <div style="margin-top:8px">
            <div class="muted small" style="margin-bottom:4px">👥 <b>Asistieron (${attNames.length}):</b></div>
            <div class="cb-chips">${attNames.length ? attNames.map((p) => `<span class="cb-tag">#${esc(p.number)} ${esc(p.name)}</span>`).join("") : `<span class="muted small">Sin jugadores marcados</span>`}</div>
          </div>
          ${allWork.length ? `<div style="margin-top:8px">
            <div class="muted small" style="margin-bottom:4px">🎯 <b>Jugadas / ejercicios trabajados:</b></div>
            <div class="cb-chips">${allWork.map((w) => `<span class="cb-tag ${w.p ? "play" : ""}">${w.p ? "📋 " : "⚽ "}${esc(w.t)}</span>`).join("")}</div>
          </div>` : ""}
          ${e.notes ? `<div class="cmt" style="margin-top:8px">${esc(e.notes)}</div>` : ""}
        </div>`;
      }).join("") : `<div class="card empty">Aún no hay entrenos registrados en el cuaderno.${canEdit ? "<br>Pulsa «➕ Apuntar entreno y jugadas trabajadas» para empezar el historial de 1 mes." : ""}</div>`}`;
  }

  // ==================== 2) PARTIDOS — CUMPLIMIENTO DE VESTUARIO ====================
  if (sub === "partidos") {
    return `${header}
      ${canEdit ? `<button type="button" class="btn primary block" style="margin-bottom:10px" data-act="cb-match-edit">➕ Evaluar partido (lo hablado en el vestuario)</button>` : ""}
      ${mEntries.length ? mEntries.map((e) => {
        const mObj = S.matches.find((x) => x.id === e.matchId);
        const title = mObj
          ? `${mObj.jornada ? "J" + mObj.jornada + " · " : ""}${mObj.isHome !== false ? "vs" : "@"} ${mObj.rival}${mObj.golesGO != null ? ` (${mObj.golesGO}-${mObj.golesRival})` : ""}`
          : (e.title || e.date || "Partido");
        const st = e.status || {};
        const okP = [], midP = [], koP = [];
        for (const [pid, val] of Object.entries(st)) {
          const p = S.players.get(pid); if (!p) continue;
          if (val === "ok") okP.push(p);
          else if (val === "mid") midP.push(p);
          else if (val === "ko") koP.push(p);
        }
        return `<div class="card" style="margin-bottom:10px">
          <div class="row-between" style="gap:8px">
            <div>
              <b>⚽ ${esc(title)}</b>
              ${e.date ? `<span class="muted small" style="display:block">${fmtShortIso(e.date)}</span>` : ""}
            </div>
            ${canEdit ? `<div class="acts" style="margin:0"><button type="button" class="btn sm" data-act="cb-match-edit" data-id="${esc(e.id)}">✏️</button><button type="button" class="btn sm" data-act="cb-match-del" data-id="${esc(e.id)}">🗑️</button></div>` : ""}
          </div>
          ${e.plan ? `<div style="margin-top:8px;padding:8px 10px;border-radius:10px;background:rgba(245,202,92,.1);border:1px solid rgba(245,202,92,.3)">
            <div class="muted small" style="color:var(--gold)"><b>🗣️ Hablado en el vestuario:</b></div>
            <div style="font-size:13.5px;margin-top:2px">${esc(e.plan)}</div>
          </div>` : ""}
          <div class="cb-comp-grid" style="margin-top:8px">
            <div class="cb-comp-col"><b style="color:var(--ok)">✅ Cumplieron (${okP.length})</b>${okP.map((p) => `<span>#${esc(p.number)} ${esc(p.name)}</span>`).join("") || `<span class="muted">—</span>`}</div>
            <div class="cb-comp-col"><b style="color:var(--draw)">⚠️ A medias (${midP.length})</b>${midP.map((p) => `<span>#${esc(p.number)} ${esc(p.name)}</span>`).join("") || `<span class="muted">—</span>`}</div>
            <div class="cb-comp-col"><b style="color:var(--ko)">❌ No aplicaron (${koP.length})</b>${koP.map((p) => `<span>#${esc(p.number)} ${esc(p.name)}</span>`).join("") || `<span class="muted">—</span>`}</div>
          </div>
          ${e.notes ? `<div class="cmt" style="margin-top:8px">${esc(e.notes)}</div>` : ""}
        </div>`;
      }).join("") : `<div class="card empty">Aún no has evaluado ningún partido en el cuaderno.${canEdit ? "<br>Pulsa «➕ Evaluar partido» para apuntar lo hablado en el vestuario y marcar quién lo cumplió." : ""}</div>`}`;
  }

  // ==================== 3) RESUMEN PRIVADO POR JUGADOR ====================
  const players = sortedPlayers().filter((p) => !isStaff(p));
  const rows = players.map((p) => {
    const tDone = tEntries.filter((e) => (e.attendees || []).includes(p.id)).length;
    let ok = 0, mid = 0, ko = 0;
    for (const e of mEntries) {
      const v = e.status?.[p.id];
      if (v === "ok") ok++; else if (v === "mid") mid++; else if (v === "ko") ko++;
    }
    const evals = ok + mid + ko;
    const pct = evals ? Math.round(((ok + mid * 0.5) / evals) * 100) : null;
    return { p, tDone, ok, mid, ko, evals, pct };
  }).sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1) || b.tDone - a.tDone);

  return `${header}
    <div class="card" style="padding:8px 12px">
      <p class="muted small" style="margin:4px 0 8px">Resumen privado acumulado: entrenos hechos (según tu cuaderno) y cumplimiento de consignas de vestuario en partidos.</p>
      ${rows.map((r) => `<div class="admin-item">
        <div>
          <b>#${esc(r.p.number)} ${esc(r.p.name)}</b>
          <div class="muted small">🏋️ ${r.tDone}/${tEntries.length} entrenos${r.evals ? ` · 🗣️ ✅${r.ok} ⚠️${r.mid} ❌${r.ko}` : " · Sin evaluar en partidos"}</div>
        </div>
        <span class="tag ${r.pct == null ? "" : r.pct >= 75 ? "ok" : r.pct >= 45 ? "gold" : "ko"}">${r.pct == null ? "—" : `${r.pct}%`}</span>
      </div>`).join("")}
    </div>`;
}

// Modal: Crear / Editar registro de entreno del míster
export function coachTrainModalHtml(ctx, entryId = null) {
  const { S, sortedPlayers, isStaff } = ctx;
  const book = S.coachBook || { trainings: [], matches: [] };
  const existing = entryId ? (book.trainings || []).find((x) => x.id === entryId) : null;
  const drillMap = buildDrillLastUsedMap((book.trainings || []).filter((x) => x.id !== entryId));
  const savedPlays = (S.tacticsDoc?.plays || []).map((pl) => pl.name).filter(Boolean);
  const fieldP = sortedPlayers().filter((p) => !isStaff(p));

  // Si es nuevo, pre-rellenar fecha y asistentes del entreno más reciente
  const lastT = S.trainings[0];
  const lastTDate = lastT ? toDate(lastT.date) : new Date();
  const defIso = existing?.date || (lastTDate ? `${lastTDate.getFullYear()}-${String(lastTDate.getMonth() + 1).padStart(2, "0")}-${String(lastTDate.getDate()).padStart(2, "0")}` : new Date().toISOString().slice(0, 10));
  const preAtt = existing
    ? new Set(existing.attendees || [])
    : new Set(lastT ? Object.entries(lastT.votes || {}).filter(([, v]) => v === "si" || v === "tarde").map(([k]) => k) : []);
  const selPlays = new Set(existing?.plays || []);

  return `<form data-form="cb-train" data-id="${esc(entryId || "")}">
    <div class="row-between" style="margin-bottom:8px">
      <button type="button" class="btn sm" data-act="cb-form-close">‹ Volver</button>
      <span class="tag gold">📓 Cuaderno</span>
    </div>
    <h3 style="margin:0 0 8px">🏋️ ${existing ? "Editar entreno" : "Apuntar entreno y jugadas"}</h3>
    <label>Fecha del entreno</label>
    <input type="date" name="date" required value="${esc(defIso)}">

    <label style="margin-top:10px">👥 Quién ha hecho el entreno</label>
    <div class="chips" style="margin-top:4px">
      ${fieldP.map((p) => `<label class="chip"><input type="checkbox" name="att" value="${esc(p.id)}" ${preAtt.has(p.id) ? "checked" : ""}><span>#${esc(p.number)} ${esc(p.name)}</span></label>`).join("")}
    </div>

    ${savedPlays.length ? `<label style="margin-top:10px">📋 Jugadas de la pizarra trabajadas</label>
      <p class="muted small" style="margin:2px 0 6px">🟠 = ya trabajada en &lt;30 días · 🟢 = libre</p>
      <div class="chips">
        ${savedPlays.map((nm) => {
          const info = drillMap.get(nm.toLowerCase());
          const recent = info && info.days < 30;
          return `<label class="chip"><input type="checkbox" name="plays" value="${esc(nm)}" ${selPlays.has(nm) ? "checked" : ""}><span>${recent ? `🟠 ${esc(nm)} (${info.days}d)` : `🟢 ${esc(nm)}`}</span></label>`;
        }).join("")}
      </div>` : ""}

    <label style="margin-top:10px">⚽ Otros ejercicios / jugadas (por líneas o comas)</label>
    <textarea name="drills" rows="2" placeholder="Ej: Presión 1-2-1, Córner al segundo palo…">${esc((existing?.drills || []).join("\n"))}</textarea>

    <label style="margin-top:10px">📝 Notas privadas</label>
    <textarea name="notes" rows="2" placeholder="Sensaciones, intensidad, qué mejorar…">${esc(existing?.notes || "")}</textarea>

    <div class="acts" style="margin-top:12px">
      <button type="button" class="btn" data-act="cb-form-close">Cancelar</button>
      <button type="submit" class="btn primary">💾 Guardar</button>
    </div>
  </form>`;
}

// Modal: Evaluar partido (cumplimiento de consignas del vestuario)
export function coachMatchModalHtml(ctx, entryId = null) {
  const { S, sortedPlayers, isStaff } = ctx;
  const book = S.coachBook || { trainings: [], matches: [] };
  const existing = entryId ? (book.matches || []).find((x) => x.id === entryId) : null;
  const matches = [...S.matches].sort((a, b) => (toDate(b.date)?.getTime() || 0) - (toDate(a.date)?.getTime() || 0));
  const defMatch = matches.find((x) => x.id === existing?.matchId) || matches.find((x) => x.golesGO != null) || matches[0];
  const fieldP = sortedPlayers().filter((p) => !isStaff(p));
  // Mostrar primero los que jugaron según acta/votos
  const playedSet = new Set(defMatch?.actaPlayers?.length ? defMatch.actaPlayers : Object.entries(defMatch?.votes || {}).filter(([, v]) => v === "si" || v === "tarde").map(([k]) => k));
  const orderedP = [...fieldP].sort((a, b) => (playedSet.has(b.id) ? 1 : 0) - (playedSet.has(a.id) ? 1 : 0));
  const statusMap = existing?.status || {};

  return `<form data-form="cb-match" data-id="${esc(entryId || "")}">
    <div class="row-between" style="margin-bottom:8px">
      <button type="button" class="btn sm" data-act="cb-form-close">‹ Volver</button>
      <span class="tag gold">🗣️ Vestuario</span>
    </div>
    <h3 style="margin:0 0 8px">🗣️ ${existing ? "Editar seguimiento de partido" : "Evaluar consignas del vestuario"}</h3>

    <label>Partido</label>
    <select name="matchId">
      ${matches.map((m) => `<option value="${esc(m.id)}" ${m.id === defMatch?.id ? "selected" : ""}>${m.jornada ? "J" + m.jornada + " · " : ""}${m.isHome !== false ? "vs" : "@"} ${esc(m.rival)}${m.golesGO != null ? ` (${m.golesGO}-${m.golesRival})` : ""}</option>`).join("")}
    </select>

    <label style="margin-top:10px">🗣️ Qué hablamos / marcamos en el vestuario</label>
    <textarea name="plan" rows="2" placeholder="Ej: Cerrar pase interior, bloqueos en banda…">${esc(existing?.plan || "")}</textarea>

    <label style="margin-top:10px">✅ ¿Quién hizo en pista lo hablado en el vestuario?</label>
    <div style="margin-top:6px">
      ${orderedP.map((p) => {
        const cur = statusMap[p.id] || "";
        return `<div class="cb-rate-row">
          <span><b>#${esc(p.number)} ${esc(p.name)}</b>${playedSet.has(p.id) ? ` <span class="tag ok" style="font-size:10px;padding:1px 5px">jugó</span>` : ""}</span>
          <select name="st_${esc(p.id)}" style="padding:6px 8px;font-size:13px">
            <option value="" ${cur === "" ? "selected" : ""}>— Sin marcar</option>
            <option value="ok" ${cur === "ok" ? "selected" : ""}>✅ Cumplió</option>
            <option value="mid" ${cur === "mid" ? "selected" : ""}>⚠️ A medias</option>
            <option value="ko" ${cur === "ko" ? "selected" : ""}>❌ No aplicó</option>
          </select>
        </div>`;
      }).join("")}
    </div>

    <label style="margin-top:10px">📝 Notas privadas del partido</label>
    <textarea name="notes" rows="2" placeholder="Anotaciones personales para próximos entrenos…">${esc(existing?.notes || "")}</textarea>

    <div class="acts" style="margin-top:12px">
      <button type="button" class="btn" data-act="cb-form-close">Cancelar</button>
      <button type="submit" class="btn primary">💾 Guardar</button>
    </div>
  </form>`;
}
