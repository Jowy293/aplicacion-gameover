// Utilidades comunes y generador de eventos de calendario (.ics) para iPhone/Android
export const TZ = "Europe/Madrid";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));

export const toDate = (t) => (t && t.toDate ? t.toDate() : t instanceof Date ? t : (typeof t === "string" ? new Date(t) : null));
export const fmt = (d, o) => d ? new Intl.DateTimeFormat("es-ES", { timeZone: TZ, ...o }).format(d) : "";
export const fmtDay = (d) => fmt(d, { weekday: "long", day: "numeric", month: "long" });
export const fmtShort = (d) => fmt(d, { day: "2-digit", month: "2-digit" });
export const fmtTime = (d) => fmt(d, { hour: "2-digit", minute: "2-digit" });
export const cap = (s) => s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
export const pad = (n) => String(n).padStart(2, "0");
export const toLocalInput = (d) => d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}` : "";
export const toDateInput = (d) => d ? toLocalInput(d).slice(0, 10) : "";
export const toTimeInput = (d) => d ? toLocalInput(d).slice(11) : "";
export const slug = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export const parsePrice = (v) => Math.round(Math.max(0, parseFloat(String(v ?? "").replace(",", ".")) || 0) * 100) / 100;
export const money = (n) => {
  const v = Math.round((+n || 0) * 100) / 100;
  const dec = Number.isInteger(v) ? 0 : 2;
  return `${v.toLocaleString("es-ES", { minimumFractionDigits: dec, maximumFractionDigits: 2 })} €`;
};

function icsUtc(d) {
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}
const icsEsc = (s) => String(s || "").replace(/[\\,;]/g, "\\$&").replace(/\n/g, "\\n");

/** Genera y descarga un archivo .ics compatible con Apple Calendar (iPhone) y Google Calendar (Android). */
export function downloadMatchIcs(m) {
  const d = toDate(m?.date);
  if (!d) return false;
  const title = m.isHome !== false ? `⚽ Game Over FC vs ${m.rival}` : `⚽ ${m.rival} vs Game Over FC`;
  const start = m.timeKnown ? d : new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0);
  const end = new Date(start.getTime() + 75 * 60_000);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Game Over FC//Liga Comarcal//ES",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${m.id || slug(title)}@gameoverfc`,
    `DTSTAMP:${icsUtc(new Date())}`,
    `DTSTART:${icsUtc(start)}`,
    `DTEND:${icsUtc(end)}`,
    `SUMMARY:${icsEsc(title)}`,
    `DESCRIPTION:${icsEsc(`Cuarta División · Liga Comarcal Alcoy${m.jornada ? " · Jornada " + m.jornada : ""}${m.timeKnown ? "" : " (hora pendiente de confirmar)"}`)}`,
    ...(m.venue ? [`LOCATION:${icsEsc(m.venue)}`] : []),
    "BEGIN:VALARM",
    "TRIGGER:-PT60M",
    "ACTION:DISPLAY",
    `DESCRIPTION:${icsEsc(`En 1 hora: ${title}`)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  const blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `gameover-${slug(m.rival || "partido")}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return true;
}

export function timeAgo(d) {
  const dt = toDate(d);
  if (!dt) return "";
  const mins = Math.max(0, Math.floor((Date.now() - dt.getTime()) / 60_000));
  if (mins < 1) return "hace un momento";
  if (mins < 60) return `hace ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `hace ${hrs} h`;
  const days = Math.floor(hrs / 24);
  return `hace ${days} ${days === 1 ? "día" : "días"}`;
}

export function skeletonView() {
  return `<div class="skel-wrap" aria-label="Cargando">
    <div class="skel-bar"></div>
    <div class="skel-hud"><div></div><div></div><div></div><div></div></div>
    <div class="skel-hero"></div>
    <div class="skel-row"></div>
    <div class="skel-row"></div>
    <div class="skel-row"></div>
  </div>`;
}
