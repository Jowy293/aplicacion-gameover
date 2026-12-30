"""Tarea de GitHub Actions: envía avisos push pendientes (hora publicada, Fantasy, fotos y cola del admin).

Nota: ligacomarcal.com usa Cloudflare y bloquea las IPs de GitHub Actions (403).
Por eso la sincronización completa de la liga (clasificación, calendario, Pichichi y actas)
se ejecuta desde Windows mediante `scripts/sync_liga_local.mjs` (ver `GUIA_SYNC_LOCAL.md`).
Este script se mantiene para los avisos automáticos en GitHub Actions (`tareas.yml`).
"""
import argparse
import os
import re
import sys
import unicodedata
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qs, urljoin, urlparse

import requests
import urllib3
from bs4 import BeautifulSoup

import push_queue
from common import TZ, compute_deadline, get_config, human, init, now, send_push

TEAM_RE = re.compile(r"game\s*over", re.I)
DATE_RE = re.compile(r"\b(\d{1,2})[/\-.](\d{1,2})(?:[/\-.](\d{2,4}))?\b")
DATE_TXT_RE = re.compile(
    r"\b(\d{1,2})\s+(?:de\s+)?(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)[a-z]*\.?(?:\s+(?:de\s+)?(\d{4}))?",
    re.I,
)
TIME_RE = re.compile(r"\b([01]?\d|2[0-3]):([0-5]\d)\b")
SCORE_RE = re.compile(r"^\s*(\d{1,2})\s*[-–]\s*(\d{1,2})\s*$")
STANDINGS_CARD_RE = re.compile(
    r"^\s*(\d{1,2})\s+(.+?)\s+(\d{1,3})\s+PTS\s+PJ\s*(\d+)\s+G\s*(\d+)\s+E\s*(\d+)\s+P\s*(\d+)\s+DG\s*([+\-−]?\d+)((?:\s+[GEP](?=\s|$))*)\s*$",
    re.I,
)
MESES = {
    m: i + 1
    for i, m in enumerate(["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"])
}

# Escudos locales disponibles en docs/crests/<slug>.png
LOCAL_CRESTS = {
    "atletico-salesiano",
    "bar-ferrocarril-fs",
    "birrarreal-fs",
    "buena-onda-fs-b",
    "cd-santa-rosa-copisan",
    "colpet-fs",
    "dkv-brownsea-fs",
    "fc-racing-alcoy",
    "game-over-fc",
    "la-cuina-de-jairo",
    "pd-juan-xxiii-b",
    "sercomac-fc",
    "tex-textiles-fs",
}

DEBUG_DIR = Path(__file__).parent / "debug"
S = requests.Session()
S.headers.update({
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
    "Referer": "https://ligacomarcal.com/",
})


def fetch(url, save_debug=True):
    try:
        r = S.get(url, timeout=30)
    except requests.exceptions.SSLError:
        # ligacomarcal.com puede servir una cadena de certificados incompleta; es una página pública de solo lectura.
        urllib3.disable_warnings()
        r = S.get(url, timeout=30, verify=False)
    r.raise_for_status()
    if save_debug:
        DEBUG_DIR.mkdir(exist_ok=True)
        name = re.sub(r"[^a-z0-9]+", "_", url.lower())[-80:] + ".html"
        (DEBUG_DIR / name).write_text(r.text, encoding="utf-8")
    return r.text


def norm(s):
    s = unicodedata.normalize("NFD", str(s or "").replace(".", "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def crest_for(team_name):
    slug = norm(team_name)
    return f"crests/{slug}.png" if slug in LOCAL_CRESTS else ""


def season_year(month):
    """Temporada 26/27: de agosto a diciembre -> 2026, de enero a julio -> 2027."""
    return 2026 if month >= 8 else 2027


# ---------------------------------------------------------------- clasificación
def parse_standings(soup):
    """Extrae la clasificación en el formato `teams` que usa la app:
    [{pos, name, pts, pj, g, e, p, dg, form}, ...]"""
    # 1) Tabla HTML de escritorio (# | Equipo | PJ | G | E | P | GF | GC | DG | Forma | Pts)
    for table in soup.find_all("table"):
        if not TEAM_RE.search(table.get_text(" ")):
            continue
        teams = []
        for tr in table.find_all("tr"):
            cells = [c.get_text(" ", strip=True) for c in tr.find_all("td")]
            if len(cells) < 10 or not cells[0].isdigit():
                continue
            try:
                pos_i = int(cells[0])
                name = " ".join(cells[1].split())
                pj, g, e, p = int(cells[2]), int(cells[3]), int(cells[4]), int(cells[5])
                dg = int(cells[8].replace("−", "-").replace("+", ""))
                form = "".join(re.findall(r"[GEP]", cells[9]))
                pts = int(cells[10]) if len(cells) > 10 else int(cells[-1])
                teams.append({
                    "pos": pos_i, "name": name, "pts": pts, "pj": pj,
                    "g": g, "e": e, "p": p, "dg": dg, "form": form,
                })
            except (ValueError, IndexError):
                continue
        if teams:
            teams.sort(key=lambda t: t["pos"])
            return teams

    # 2) Respaldo: tarjetas móviles individuales dentro de <main>
    root = soup.find("main") or soup
    teams = []
    seen_pos = set()
    for card in root.find_all(["div", "article", "li"]):
        txt = card.get_text(" ", strip=True)
        if len(txt) > 180 or "PJ" not in txt or "DG" not in txt:
            continue
        m = STANDINGS_CARD_RE.search(txt)
        if not m:
            continue
        pos, name, pts, pj, g, e, p, dg, form = m.groups()
        pos_i = int(pos)
        if pos_i in seen_pos or pos_i > 30:
            continue
        seen_pos.add(pos_i)
        teams.append({
            "pos": pos_i,
            "name": " ".join(name.split()),
            "pts": int(pts),
            "pj": int(pj),
            "g": int(g),
            "e": int(e),
            "p": int(p),
            "dg": int(dg.replace("−", "-")),
            "form": "".join(form.split()),
        })
    teams.sort(key=lambda t: t["pos"])
    return teams


# ---------------------------------------------------------------- calendario completo de la liga
def discover_jornadas(soup):
    """Descubre la lista de jornadas disponibles, la jornada actual y los parámetros fase/grupo."""
    jornadas = []
    selected = None
    sel = soup.find("select", attrs={"aria-label": re.compile(r"jornada", re.I)})
    if sel:
        for opt in sel.find_all("option"):
            val = (opt.get("value") or "").strip()
            if val.isdigit():
                n = int(val)
                jornadas.append(n)
                if opt.has_attr("selected"):
                    selected = n

    fase, grupo = None, None
    for a in soup.find_all("a", href=True):
        href = a["href"]
        if "fase=" in href and "grupo=" in href:
            qs = parse_qs(urlparse(href).query)
            fase = (qs.get("fase") or [None])[0]
            grupo = (qs.get("grupo") or [None])[0]
            if fase and grupo:
                break

    if not jornadas:
        jornadas = [selected or 1]
    if selected is None:
        selected = jornadas[0]
    return sorted(set(jornadas)), selected, fase, grupo


def _parse_date_time(date_str, time_str):
    date = None
    if date_str:
        m = DATE_RE.search(date_str)
        if m:
            d, mo = int(m.group(1)), int(m.group(2))
            y = m.group(3)
            y = (2000 + int(y) if len(y) == 2 else int(y)) if y else season_year(mo)
            try:
                date = datetime(y, mo, d, tzinfo=TZ)
            except ValueError:
                date = None
        if not date:
            m = DATE_TXT_RE.search(date_str)
            if m:
                mo = MESES[m.group(2).lower()[:3]]
                y = int(m.group(3)) if m.group(3) else season_year(mo)
                try:
                    date = datetime(y, mo, int(m.group(1)), tzinfo=TZ)
                except ValueError:
                    date = None

    time_known = False
    clean_time = None
    if time_str:
        tm = TIME_RE.search(time_str)
        if tm and not (tm.group(1) == "00" and tm.group(2) == "00"):
            hh, mm = int(tm.group(1)), int(tm.group(2))
            clean_time = f"{hh:02d}:{mm:02d}"
            if date:
                date = date.replace(hour=hh, minute=mm)
                time_known = True
    return date, clean_time, time_known


def parse_match_card(card, jornada_num, polideportivo, base_url):
    """Parsea una tarjeta `<a class="lc-card" href="/partido/...">` de ligacomarcal.com."""
    href = card.get("href") or ""
    match_url = urljoin(base_url, href) if href else ""

    # 1) Equipos y marcador: grid central con 3 columnas (local | marcador | visitante)
    home, away, score_txt = "", "", ""
    grid = card.find("div", style=re.compile(r"minmax\(0,\s*1fr\)\s+auto\s+minmax\(0,\s*1fr\)"))
    if grid:
        cols = grid.find_all("div", recursive=False)
        if len(cols) >= 3:
            home_span = cols[0].find("span")
            away_span = cols[2].find("span")
            home = home_span.get_text(" ", strip=True) if home_span else cols[0].get_text(" ", strip=True)
            away = away_span.get_text(" ", strip=True) if away_span else cols[2].get_text(" ", strip=True)
            score_txt = cols[1].get_text(" ", strip=True)
    if not home or not away:
        return None

    goles_home, goles_away = None, None
    sm = SCORE_RE.match(score_txt)
    if sm:
        goles_home, goles_away = int(sm.group(1)), int(sm.group(2))

    # 2) Fecha y hora (bloque izquierdo de escritorio o cabecera móvil)
    date_str, time_str = "", ""
    outer = card.find("div", recursive=False)
    if outer:
        top_cols = outer.find_all("div", recursive=False)
        if len(top_cols) >= 1:
            dt_divs = top_cols[0].find_all("div", recursive=False)
            if len(dt_divs) >= 1:
                date_str = dt_divs[0].get_text(" ", strip=True)
            if len(dt_divs) >= 2:
                time_str = dt_divs[1].get_text(" ", strip=True)

    full_text = card.get_text(" ", strip=True)
    if not DATE_RE.search(date_str) and not DATE_TXT_RE.search(date_str):
        m = DATE_RE.search(full_text) or DATE_TXT_RE.search(full_text)
        date_str = m.group(0) if m else ""
    if not TIME_RE.search(time_str):
        tm = TIME_RE.search(full_text)
        time_str = tm.group(0) if tm else ""

    date, clean_time, time_known = _parse_date_time(date_str, time_str)

    # 3) Pista / Campo y combinación con el polideportivo
    pista = ""
    pm = re.search(r"Campo:\s*([^|]+?)(?:\s+(?:Final|Programado|Aplazado|En juego|Suspendido)\b|$)", full_text, re.I)
    if pm:
        pista = pm.group(1).strip(" ·|-")
    if polideportivo and pista and pista.lower() not in polideportivo.lower():
        venue = f"{polideportivo} · {pista}"
    else:
        venue = polideportivo or pista

    # 4) Estado del partido
    status = "Programado"
    for st in ("Final", "En juego", "Aplazado", "Suspendido", "Programado"):
        if re.search(rf"\b{re.escape(st)}\b", full_text, re.I):
            status = st
            break
    if goles_home is not None and status == "Programado":
        status = "Final"

    return {
        "jornada": jornada_num,
        "date": date,
        "dateLabel": date.strftime("%d/%m/%Y") if date else "",
        "time": clean_time,
        "timeKnown": time_known,
        "home": home,
        "away": away,
        "golesHome": goles_home,
        "golesAway": goles_away,
        "venue": venue,
        "status": status,
        "url": match_url,
        "isGameOver": bool(TEAM_RE.search(home) or TEAM_RE.search(away)),
    }


def parse_jornada_page(html, jornada_num, base_url):
    """Parsea todos los partidos de una jornada y el equipo que descansa."""
    soup = BeautifulSoup(html, "html.parser")
    matches = []
    seen_urls = set()

    for card in soup.find_all("a", href=re.compile(r"^/partido/")):
        # Ignorar el carrusel superior de resultados globales si no tiene clase lc-card
        classes = card.get("class") or []
        if "lc-card" not in classes:
            continue
        href = card.get("href")
        if href in seen_urls:
            continue
        seen_urls.add(href)

        # Buscar el polideportivo que encabeza este grupo de tarjetas
        polideportivo = ""
        group_div = card.parent
        if group_div:
            prev_p = group_div.find_previous_sibling("p")
            if prev_p and "📍" in prev_p.get_text():
                trunc = prev_p.find("span", class_=re.compile(r"truncate"))
                polideportivo = trunc.get_text(" ", strip=True) if trunc else prev_p.get_text(" ", strip=True).replace("📍", "").strip()

        m = parse_match_card(card, jornada_num, polideportivo, base_url)
        if m:
            matches.append(m)

    # Equipo que descansa
    descansa = None
    for badge in soup.find_all("span", string=re.compile(r"^\s*Descansa\s*$", re.I)):
        box = badge.find_parent("div", class_=re.compile(r"lc-card"))
        if not box:
            box = badge.parent.parent.parent if badge.parent and badge.parent.parent else None
        if box:
            for sp in box.find_all("span"):
                txt = sp.get_text(" ", strip=True)
                if txt and txt.lower() != "descansa" and txt != "💤":
                    descansa = txt
                    break
        if descansa:
            break

    return {"numero": jornada_num, "matches": matches, "descansa": descansa}


def to_go_match(m):
    """Convierte un partido de la liga donde juega Game Over FC al formato de la colección `matches`."""
    is_home = bool(TEAM_RE.search(m["home"]))
    rival = m["away"] if is_home else m["home"]
    res = {
        "rival": rival[:60],
        "isHome": is_home,
        "date": m["date"],
        "timeKnown": m["timeKnown"],
        "jornada": m["jornada"],
        "venue": m["venue"],
        "crest": crest_for(rival),
        "matchUrl": m["url"],
        "status": m["status"],
    }
    if m["golesHome"] is not None and m["golesAway"] is not None:
        if is_home:
            res["golesGO"], res["golesRival"] = m["golesHome"], m["golesAway"]
        else:
            res["golesGO"], res["golesRival"] = m["golesAway"], m["golesHome"]
    return res


def serialize_league_calendar(jornadas_data, current_jornada, cal_url):
    """Serializa el calendario completo de la liga para guardarlo en `config/calendario_liga`."""
    serialized = []
    for jd in jornadas_data:
        ms = []
        for m in jd["matches"]:
            ms.append({
                "date": m["date"].isoformat() if m["date"] else None,
                "dateLabel": m["dateLabel"],
                "time": m["time"],
                "timeKnown": m["timeKnown"],
                "home": m["home"],
                "away": m["away"],
                "golesHome": m["golesHome"],
                "golesAway": m["golesAway"],
                "venue": m["venue"],
                "status": m["status"],
                "url": m["url"],
                "isGameOver": m["isGameOver"],
            })
        serialized.append({
            "numero": jd["numero"],
            "descansa": jd["descansa"],
            "matches": ms,
        })
    return {
        "jornadas": serialized,
        "currentJornada": current_jornada,
        "totalJornadas": len(serialized),
        "url": cal_url,
        "updatedAt": now(),
    }


def fetch_all_league_data(league_url, save_debug=True):
    """Descarga y parsea clasificación + todas las jornadas del calendario de la liga."""
    base = league_url.rsplit("/clasificacion", 1)[0].rstrip("/")
    clas_url = f"{base}/clasificacion"
    cal_url = f"{base}/calendario"

    # 1) Clasificación
    clas_html = fetch(clas_url, save_debug=save_debug)
    clas_soup = BeautifulSoup(clas_html, "html.parser")
    teams = parse_standings(clas_soup)

    # 2) Calendario: página base para descubrir jornadas, fase y grupo
    cal_html = fetch(cal_url, save_debug=save_debug)
    cal_soup = BeautifulSoup(cal_html, "html.parser")
    jornadas_nums, selected_j, fase, grupo = discover_jornadas(cal_soup)

    jornadas_data = []
    go_matches = []
    for j in jornadas_nums:
        if j == selected_j:
            j_html = cal_html
        elif fase and grupo:
            j_url = f"{cal_url}?fase={fase}&grupo={grupo}&j={j}"
            j_html = fetch(j_url, save_debug=False)
        else:
            j_url = f"{cal_url}?j={j}"
            j_html = fetch(j_url, save_debug=False)

        jd = parse_jornada_page(j_html, j, cal_url)
        jornadas_data.append(jd)
        for m in jd["matches"]:
            if m["isGameOver"]:
                go_matches.append(to_go_match(m))

    return teams, jornadas_data, selected_j, go_matches, clas_url, cal_url


# ---------------------------------------------------------------- guardar en Firestore + notificar
def _find_existing_doc(existing_docs, m):
    """Empareja un partido de la liga con el documento ya existente en Firestore para no duplicar nunca."""
    rival_slug = norm(m["rival"])

    # 1) Misma jornada exacta
    if m.get("jornada") is not None:
        for doc_id, d in existing_docs.items():
            if d.get("jornada") == m["jornada"]:
                return doc_id, d

    # 2) Mismo rival y misma condición (local/visitante)
    candidates = [
        (doc_id, d)
        for doc_id, d in existing_docs.items()
        if norm(d.get("rival", "")) == rival_slug
    ]
    if len(candidates) == 1:
        return candidates[0]
    if candidates:
        # Si hay ida y vuelta, priorizar misma condición o fecha más cercana
        same_side = [(doc_id, d) for doc_id, d in candidates if d.get("isHome", True) == m["isHome"]]
        if len(same_side) == 1:
            return same_side[0]
        if m.get("date"):
            def dist(item):
                od = item[1].get("date")
                if not od:
                    return 9e15
                return abs((od.astimezone(TZ) - m["date"]).total_seconds())
            return min(same_side or candidates, key=dist)
        return candidates[0]
    return None, None


def _new_match_id(m):
    if m.get("date"):
        return f"m-{m['date'].strftime('%Y-%m-%d')}-{norm(m['rival'])}"
    if m.get("jornada"):
        return f"j{m['jornada']:02d}-{norm(m['rival'])}"
    return f"m-sin-fecha-{norm(m['rival'])}"


def upsert(db, matches, cfg):
    existing = {snap.id: snap.to_dict() for snap in db.collection("matches").stream()}
    changed = 0
    for m in matches:
        doc_id, old = _find_existing_doc(existing, m)
        ref = db.collection("matches").document(doc_id or _new_match_id(m))

        # Si el admin bloqueó el partido a mano en la app (no por la carga inicial de load_matches.py), respetar
        if old and old.get("manual") and old.get("source") != "calendario":
            # Aun así rellenar jornada/matchUrl si faltaban
            extra = {}
            if m.get("jornada") and not old.get("jornada"):
                extra["jornada"] = m["jornada"]
            if m.get("matchUrl") and not old.get("matchUrl"):
                extra["matchUrl"] = m["matchUrl"]
            if extra:
                ref.update(extra)
                changed += 1
            continue

        data = {k: v for k, v in m.items() if v is not None and v != ""}
        data["source"] = "liga"
        data["manual"] = False

        # No pisar un escudo personalizado si ya tenía uno
        if old and old.get("crest") and not data.get("crest"):
            data.pop("crest", None)

        old_date = old.get("date").astimezone(TZ) if (old and old.get("date")) else None
        new_date = m.get("date")
        date_changed = old is not None and old_date != new_date
        if new_date and m.get("timeKnown") and (date_changed or not (old and old.get("pollDeadline"))):
            data["pollDeadline"] = compute_deadline(new_date, cfg)

        if not old:
            data.update({"votes": {}, "notified": False})
            ref.set(data)
            existing[ref.id] = data
            changed += 1
        else:
            diff = {}
            for k, v in data.items():
                ov = old.get(k)
                if isinstance(v, datetime) and isinstance(ov, datetime):
                    if ov.astimezone(TZ) != v.astimezone(TZ):
                        diff[k] = v
                elif ov != v:
                    diff[k] = v
            if diff:
                ref.update(diff)
                old.update(diff)
                changed += 1
    return changed


def _same_instant(prev_str, dt_obj):
    if not prev_str:
        return False
    try:
        prev_dt = datetime.fromisoformat(str(prev_str).replace("Z", "+00:00"))
        if prev_dt.tzinfo is None:
            prev_dt = prev_dt.replace(tzinfo=TZ)
        return abs((prev_dt.astimezone(timezone.utc) - dt_obj.astimezone(timezone.utc)).total_seconds()) < 60
    except Exception:
        return False


def notify_pending(db, cfg):
    """Avisa de partidos con hora publicada/cambiada o con encuesta abierta manualmente (atómico para evitar duplicados)."""
    from firebase_admin import firestore as fs_mod

    cur_now = now()
    limit = cur_now - timedelta(hours=3)
    for snap in db.collection("matches").stream():
        m = snap.to_dict()
        if m.get("golesGO") is not None and m.get("golesRival") is not None:
            continue  # partido ya terminado
        d = m.get("date")
        if d and d < limit:
            continue

        dl = m.get("pollDeadline")
        if m.get("timeKnown") and d:
            d = d.astimezone(TZ)
            if not dl:
                dl = compute_deadline(d, cfg)
                snap.reference.update({"pollDeadline": dl})
            dl = dl.astimezone(TZ)
            stamp = d.isoformat()
            if _same_instant(m.get("notifiedFor"), d):
                continue

            @fs_mod.transactional
            def claim_time(tx):
                cur = snap.reference.get(transaction=tx)
                if not cur.exists:
                    return None
                cd = cur.to_dict()
                if _same_instant(cd.get("notifiedFor"), d):
                    return None
                changed = bool(cd.get("notifiedFor"))
                tx.update(snap.reference, {"notified": True, "pollNotified": True, "notifiedFor": stamp, "pollDeadline": dl})
                return changed

            changed = claim_time(db.transaction())
            if changed is None:
                continue
            lugar = "en casa 🏠" if m.get("isHome", True) else "fuera 🚌"
            donde = f" en {m['venue']}" if m.get("venue") else ""
            title = "🕘 Cambio de hora del partido" if changed else "⚽ ¡Hora del partido publicada!"
            body = (
                f"Vuestro partido contra {m.get('rival')} ({lugar}) es el {human(d)}{donde}. "
                f"¡Empezad a apuntaros a la lista antes del {human(dl)}!"
            )
            print(f"Notificando partido: {body}")
            base_url = (os.environ.get("APP_URL") or "https://jowy293.github.io/aplicacion-gameover").rstrip("/")
            send_push(db, title, body, link=f"{base_url}/?tab=partidos", extra_data={"pollKind": "match", "pollId": snap.id})
        elif dl and dl.astimezone(TZ) > cur_now and not m.get("pollNotified") and not m.get("notified"):
            dl = dl.astimezone(TZ)

            @fs_mod.transactional
            def claim_poll(tx):
                cur = snap.reference.get(transaction=tx)
                if not cur.exists:
                    return False
                cd = cur.to_dict()
                if cd.get("pollNotified") or cd.get("notified"):
                    return False
                tx.update(snap.reference, {"notified": True, "pollNotified": True})
                return True

            if not claim_poll(db.transaction()):
                continue
            lugar = "en casa 🏠" if m.get("isHome", True) else "fuera 🚌"
            fecha_txt = f" el {human(d.astimezone(TZ), False)}" if d else ""
            title = "⚽ ¡Encuesta de partido abierta!"
            body = f"Ya puedes votar si vas contra {m.get('rival')} ({lugar}){fecha_txt}. Cierra el {human(dl)}."
            print(f"Notificando encuesta manual de partido: {body}")
            base_url = (os.environ.get("APP_URL") or "https://jowy293.github.io/aplicacion-gameover").rstrip("/")
            send_push(db, title, body, link=f"{base_url}/?tab=partidos", extra_data={"pollKind": "match", "pollId": snap.id})


def notify_trainings(db):
    """Avisa de encuestas de entreno nuevas (creadas manualmente o desde Ajustes) que aún no se han notificado."""
    from firebase_admin import firestore as fs_mod

    cur_now = now()
    for snap in db.collection("trainings").stream():
        t = snap.to_dict()
        if t.get("notified") is True:
            continue
        dl = t.get("pollDeadline")
        if t.get("suspended") or not dl or dl.astimezone(TZ) <= cur_now:
            if not t.get("suspended") and dl and dl.astimezone(TZ) <= cur_now:
                snap.reference.update({"notified": True})
            continue

        @fs_mod.transactional
        def claim(tx):
            cur = snap.reference.get(transaction=tx)
            if not cur.exists:
                return False
            cd = cur.to_dict()
            if cd.get("notified") is True or cd.get("suspended"):
                return False
            tx.update(snap.reference, {"notified": True, "notifiedAt": cur_now})
            return True

        if not claim(db.transaction()):
            continue
        dl_local = dl.astimezone(TZ)
        d_local = t.get("date").astimezone(TZ) if t.get("date") else dl_local
        same_day = d_local.date() == cur_now.date()
        place = f" en {t['place']}" if t.get("place") else ""
        title = "🏃 ¡Encuesta de entreno de hoy abierta!" if same_day else "🏃 ¡Encuesta de entreno abierta!"
        body = f"¿Vienes al entreno del {human(d_local)}{place}? Vota antes del {human(dl_local)}."
        print(f"Notificando entreno ({snap.id}): {body}")
        base_url = (os.environ.get("APP_URL") or "https://jowy293.github.io/aplicacion-gameover").rstrip("/")
        send_push(db, title, body, link=f"{base_url}/?tab=entrenos", extra_data={"pollKind": "training", "pollId": snap.id})


def notify_fantasy(db):
    """Avisa cuando el admin abre a mano el Fantasy de un partido."""
    for snap in db.collection("matches").stream():
        m = snap.to_dict()
        f = m.get("fantasy") or {}
        if f.get("status") != "open" or f.get("notified"):
            continue
        closes = f.get("closesAt")
        if closes and closes < now():
            continue
        cierre = f" Cierra el {human(closes)}." if closes else ""
        body = f"Predice el quinteto inicial y los goleadores contra {m.get('rival')}.{cierre}"
        print(f"Fantasy abierto: {body}")
        send_push(db, "🎯 ¡Fantasy abierto!", body)
        snap.reference.update({"fantasy.notified": True})


def notify_photos(db):
    """Avisa cuando el fotógrafo sube fotos nuevas de un partido (una vez por tanda)."""
    matches = {d.id: d.to_dict() for d in db.collection("matches").stream()}
    for snap in db.collection("albums").stream():
        a = snap.to_dict()
        count, notified = a.get("count", 0), a.get("notifiedCount", 0)
        if count <= notified:
            if count < notified:
                snap.reference.update({"notifiedCount": count, "notifiedVideos": a.get("videos", 0)})
            continue
        upd = a.get("updatedAt")
        if upd and (now() - upd).total_seconds() < 10 * 60:
            continue
        m = matches.get(snap.id, {})
        nuevas = count - notified
        vids = max(0, a.get("videos", 0) - a.get("notifiedVideos", 0))
        fotos = max(0, nuevas - vids)
        partes = []
        if fotos:
            partes.append(f"{fotos} {'foto nueva' if fotos == 1 else 'fotos nuevas'}")
        if vids:
            partes.append(f"{vids} {'vídeo nuevo' if vids == 1 else 'vídeos nuevos'}")
        que = " y ".join(partes) or f"{nuevas} archivos nuevos"
        body = f"{que[0].upper() + que[1:]} del partido contra {m.get('rival', 'el rival')}. ¡Entra a verlos y descárgatelos!"
        title = (
            "🎬 ¡Nuevos vídeos del partido!"
            if vids and not fotos
            else "📷 ¡Nuevas fotos del partido!"
            if not vids
            else "📷🎬 ¡Fotos y vídeos del partido!"
        )
        print(f"Fotos: {body}")
        send_push(db, title, body)
        snap.reference.update({"notifiedCount": count, "notifiedVideos": a.get("videos", 0)})


def main():
    parser = argparse.ArgumentParser(description="Sincroniza ligacomarcal.com con Firestore")
    parser.add_argument("--dry-run", action="store_true", help="Lee la web y muestra resultados sin escribir en Firebase")
    parser.add_argument("--url", help="URL de la clasificación de la liga")
    args = parser.parse_args()

    if args.dry_run:
        url = args.url or os.environ.get(
            "LEAGUE_URL",
            "https://ligacomarcal.com/competicion/lc-cuarta-division-26-27-mtizb4nd/clasificacion",
        )
        teams, jornadas_data, selected_j, go_matches, _, _ = fetch_all_league_data(url, save_debug=False)
        print(f"Clasificación: {len(teams)} equipos")
        for t in teams:
            print(f"  {t['pos']:>2}. {t['name']:<26} {t['pts']:>3} pts  PJ {t['pj']}  DG {t['dg']:+d}  {t['form']}")
        print(f"\nCalendario: {len(jornadas_data)} jornadas (actual: J{selected_j})")
        for jd in jornadas_data:
            print(f"  J{jd['numero']:02d}: {len(jd['matches'])} partidos · descansa: {jd['descansa']}")
        print(f"\nPartidos de Game Over FC ({len(go_matches)}):")
        for m in go_matches:
            d = m["date"].strftime("%d/%m/%Y %H:%M") if (m["date"] and m["timeKnown"]) else (
                m["date"].strftime("%d/%m/%Y (sin hora)") if m["date"] else "sin fecha"
            )
            sc = f"{m['golesGO']}-{m['golesRival']}" if "golesGO" in m else "—"
            side = "vs" if m["isHome"] else "@"
            print(f"  J{m['jornada']:02d} | {d:<20} | {side} {m['rival']:<26} | {sc:<5} | {m['venue']}")
        return

    db = init()
    cfg = get_config(db)
    url = args.url or cfg.get("leagueUrl") or os.environ.get("LEAGUE_URL")
    if cfg.get("leagueSync") is False:
        print("Lectura de la web de la liga desactivada (config/app.leagueSync = false).")
        notify_pending(db, cfg)
        notify_trainings(db)
        notify_fantasy(db)
        notify_photos(db)
        push_queue.process(db)
        return

    try:
        teams, jornadas_data, selected_j, go_matches, clas_url, cal_url = fetch_all_league_data(url, save_debug=True)
        if teams:
            db.collection("config").document("clasificacion").set(
                {"teams": teams, "url": clas_url, "updatedAt": now(), "source": "liga"}
            )
            print(f"Clasificación actualizada: {len(teams)} equipos")
        else:
            print("AVISO: no se pudo leer la clasificación (revisa scripts/debug/)")

        if jornadas_data:
            cal_doc = serialize_league_calendar(jornadas_data, selected_j, cal_url)
            db.collection("config").document("calendario_liga").set(cal_doc)
            total_m = sum(len(jd["matches"]) for jd in jornadas_data)
            print(f"Calendario de la liga actualizado: {len(jornadas_data)} jornadas · {total_m} partidos")

        if go_matches:
            n = upsert(db, go_matches, cfg)
            print(f"Partidos Game Over FC encontrados: {len(go_matches)} · actualizados: {n}")
    except Exception as e:
        print(f"ERROR leyendo la web de la liga: {e}", file=sys.stderr)

    # Las notificaciones se envían siempre (también para partidos/entrenos metidos a mano por el admin)
    notify_pending(db, cfg)
    notify_trainings(db)
    notify_fantasy(db)
    notify_photos(db)
    push_queue.process(db)


if __name__ == "__main__":
    main()
