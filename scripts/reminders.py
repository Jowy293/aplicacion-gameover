"""Recordatorios SOLO para quien aún no ha votado asistencia (partido y entreno):
- Escalonados más insistentes para los rezagados: 24 h, 12 h, 6 h, 3 h, 1 h y 30 min antes del cierre
  (+ mañana del entreno a las 09:00).
- Quien ya votó (Voy / Tarde / Dudoso / No voy) NUNCA vuelve a recibir recordatorios.
- Cada escalón se reclama con transacción atómica en Firestore (reminders.<clave>) para no duplicar nunca
  entre GitHub Actions y el sincronizador local.
- Incluye pollKind y pollId para mostrar botones directos «✅ Voy / ❌ No voy / ❓ Dudoso» en Android."""
from datetime import timedelta
from firebase_admin import firestore as fs_mod

from common import APP_URL, TZ, human, init, now, send_push

# (horas antes del cierre, ventana máxima para no mandar un escalón ya pasado)
VOTE_STEPS = [
    (24, timedelta(hours=10)),
    (12, timedelta(hours=5)),
    (6, timedelta(hours=3)),
    (3, timedelta(hours=2)),
    (1, timedelta(minutes=45)),
    (0.5, timedelta(minutes=25)),
]
NO_VOTE_ROLES = {"photographer", "guest"}


def step_key(kind, hours):
    tag = "30m" if hours == 0.5 else f"{int(hours)}h"
    return f"{kind}_{tag}"


def _tab_link(tab):
    base = (APP_URL or "https://jowy293.github.io/aplicacion-gameover").rstrip("/")
    return f"{base}/?tab={tab}"


def due(deadline, done, kind, steps):
    """Devuelve (hours, key, skipped_dict) para el recordatorio que toca ahora."""
    left = deadline - now()
    if left <= timedelta(0):
        return None, None, {}
    send_h, send_k, skipped = None, None, {}
    for hours, window in steps:
        key = step_key(kind, hours)
        if done.get(key):
            continue
        t = timedelta(hours=hours)
        if left <= t - window:
            skipped[key] = "saltado"
        elif left <= t:
            send_h = hours
            send_k = key
    return send_h, send_k, skipped


def _claim_reminder(db, ref, key, extra_skipped=None):
    """Reclama atómicamente reminders.<key> = True para que nunca se envíe dos veces."""
    @fs_mod.transactional
    def tx_fn(tx):
        cur = ref.get(transaction=tx)
        if not cur.exists:
            return False
        rems = (cur.to_dict() or {}).get("reminders") or {}
        if rems.get(key):
            return False
        upd = {f"reminders.{key}": True}
        for sk, sv in (extra_skipped or {}).items():
            if not rems.get(sk):
                upd[f"reminders.{sk}"] = sv
        tx.update(ref, upd)
        return True

    return tx_fn(db.transaction())


def players(db):
    """Jugadores con la app (tienen uid o correo vinculado). Devuelve {id: datos}."""
    out = {}
    for d in db.collection("players").stream():
        p = d.to_dict()
        if p.get("uid") or p.get("email"):
            out[d.id] = p
    return out


def run(db):
    ps = players(db)
    voters = {
        pid for pid, p in ps.items()
        if p.get("position") != "Fotógrafo"
        and p.get("role") not in NO_VOTE_ROLES
        and (p.get("perms") or {}).get("canVote", True) is not False
    }

    # 1) Asistencia al partido (SOLO quien no ha votado todavía)
    for snap in db.collection("matches").stream():
        m = snap.to_dict()
        rival = m.get("rival", "el rival")
        if m.get("golesGO") is not None:
            continue
        dl = m.get("pollDeadline")
        if not dl:
            continue
        done = dict(m.get("reminders") or {})
        hours, key, skipped = due(dl, done, "voto", VOTE_STEPS)
        if hours and key:
            if not _claim_reminder(db, snap.reference, key, skipped):
                continue
            missing = voters - set((m.get("votes") or {}).keys()) - set(m.get("suspended") or [])
            if missing:
                if hours == 0.5:
                    title = "🚨 ¡Últimos 30 min para votar el partido!"
                    body = f"¡Corre! Contra {rival} se cierra en 30 min. Toca ✅ Voy o ❌ No voy aquí abajo."
                elif hours <= 1:
                    title = "🔥 ¡Última hora para votar el partido!"
                    body = f"Queda 1 hora y sigues sin responder contra {rival}. ¡Dale al botón ya!"
                elif hours <= 3:
                    title = "⚠️ Quedan 3 horas · ¿Vas al partido?"
                    body = f"Aún falta tu voto contra {rival}. Confirma desde aquí antes del {human(dl)}."
                elif hours <= 6:
                    title = "⏳ ¡No seas perro y vota el partido! 😅"
                    body = f"Quedan 6 horas para votar contra {rival}. Pulsa ✅ Voy o ❌ No voy aquí mismo."
                elif hours <= 12:
                    title = "🔔 Aún falta tu voto del partido"
                    body = f"Todavía no has dicho si vas contra {rival}. Cierra el {human(dl)}."
                else:
                    title = "⏰ ¿Vas al partido?"
                    body = f"Aún no has votado si vas contra {rival}. La votación cierra el {human(dl)}."
                print(f"Recordatorio partido ({hours}h) vs {rival}: {len(missing)} sin votar")
                send_push(
                    db, title, body,
                    link=_tab_link("partidos"),
                    only=missing,
                    extra_data={"pollKind": "match", "pollId": snap.id},
                )
        elif skipped:
            snap.reference.update({f"reminders.{k}": v for k, v in skipped.items()})

    # 2) Asistencia al entreno (SOLO quien no ha votado todavía)
    cur = now()
    for snap in db.collection("trainings").stream():
        t = snap.to_dict()
        if t.get("suspended"):
            continue
        dl = t.get("pollDeadline")
        if not dl:
            continue
        dl_local = dl.astimezone(TZ)
        if dl_local <= cur:
            continue
        done = dict(t.get("reminders") or {})
        missing = voters - set((t.get("votes") or {}).keys())
        notif_at = t.get("notifiedAt")
        if notif_at and (cur - notif_at.astimezone(TZ)) < timedelta(minutes=90) and (dl_local - cur) > timedelta(minutes=75):
            continue

        # Recordatorio por la mañana el día del entreno (09:00–11:59)
        t_date = t.get("date").astimezone(TZ) if t.get("date") else dl_local
        is_same_day_morning = (
            cur.date() == t_date.date()
            and 9 <= cur.hour < 12
            and not done.get("voto_manana")
        )
        if is_same_day_morning:
            if _claim_reminder(db, snap.reference, "voto_manana"):
                if missing:
                    print(f"Recordatorio entreno (mañana): {len(missing)} sin votar")
                    send_push(
                        db,
                        "🌅 ¡Vota para el entreno de hoy!",
                        f"Hoy hay entreno a las {t.get('time') or '20:00'} y aún no has votado. Toca ✅ Voy o ❌ No voy antes de las {dl_local:%H:%M}.",
                        link=_tab_link("entrenos"),
                        only=missing,
                        extra_data={"pollKind": "training", "pollId": snap.id},
                    )
            continue

        hours, key, skipped = due(dl, done, "voto", VOTE_STEPS)
        if hours and key:
            if not _claim_reminder(db, snap.reference, key, skipped):
                continue
            if missing:
                if hours == 0.5:
                    title = "🚨 ¡Últimos 30 min para votar el entreno!"
                    body = f"¡Corre! Se cierra a las {dl_local:%H:%M}. Toca ✅ Voy o ❌ No voy aquí mismo."
                elif hours <= 1:
                    title = "🔥 ¡Última hora para el entreno!"
                    body = f"En 1 hora se cierra la lista ({dl_local:%H:%M}) y sigues sin votar. ¡Dale ya!"
                elif hours <= 3:
                    title = "⚠️ Quedan 3 horas · ¿Vienes al entreno?"
                    body = f"Aún falta tu voto para el entreno ({t.get('time') or '20:00'}). Cierra a las {dl_local:%H:%M}."
                elif hours <= 6:
                    title = "⏳ ¡No seas perro y vota el entreno! 😅"
                    body = f"Quedan 6 horas para votar el entreno del {human(t_date)}. Pulsa ✅ Voy o ❌ No voy aquí abajo."
                elif hours <= 12:
                    title = "🔔 Aún falta tu voto del entreno"
                    body = f"Todavía no has votado el entreno del {human(t_date)}. Se cierra el {human(dl)}."
                else:
                    title = "⏰ ¿Vienes al entreno?"
                    body = f"Aún no has dicho si vienes al entreno del {human(t_date)}. Se cierra el {human(dl)}."
                print(f"Recordatorio entreno ({hours}h): {len(missing)} sin votar")
                send_push(
                    db, title, body,
                    link=_tab_link("entrenos"),
                    only=missing,
                    extra_data={"pollKind": "training", "pollId": snap.id},
                )
        elif skipped:
            snap.reference.update({f"reminders.{k}": v for k, v in skipped.items()})


if __name__ == "__main__":
    run(init())
