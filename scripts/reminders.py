"""Recordatorios SOLO para quien aún no ha votado asistencia (partido y entreno):
- Votación de asistencia al partido (24 h, 6 h, 2 h y 30 min antes del cierre)
- Encuesta del entreno (24 h antes, miércoles por la mañana a partir de las 09:00, 2 h y 30 min antes)

Cada recordatorio se manda una sola vez (apuntado en el documento: reminders.<clave>)."""
from datetime import timedelta

from common import TZ, human, init, now, send_push

# (horas antes del cierre, ventana máxima en horas para no mandar dos seguidos)
VOTE_STEPS = [
    (24, timedelta(hours=12)),
    (6, timedelta(hours=4)),
    (2, timedelta(hours=1, minutes=30)),
    (0.5, timedelta(minutes=30)),
]
NO_VOTE_ROLES = {"photographer", "guest"}


def step_key(kind, hours):
    tag = "30m" if hours == 0.5 else f"{int(hours)}h"
    return f"{kind}_{tag}"


def due(deadline, done, kind, steps):
    """Devuelve las horas del recordatorio que toca ahora (o None) y marca como hechos los que ya pasaron."""
    left = deadline - now()
    if left <= timedelta(0):
        return None, {}
    send, mark = None, {}
    for hours, window in steps:
        key = step_key(kind, hours)
        if done.get(key):
            continue
        t = timedelta(hours=hours)
        if left <= t - window:
            mark[key] = "saltado"
        elif left <= t:
            send = hours
            mark[key] = True
    return send, mark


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

    for snap in db.collection("matches").stream():
        m = snap.to_dict()
        done = dict(m.get("reminders") or {})
        updates = {}
        rival = m.get("rival", "el rival")
        played = m.get("golesGO") is not None

        # 1) asistencia al partido (24 h, 6 h, 2 h y 30 min antes)
        dl = m.get("pollDeadline")
        if dl and not played:
            hours, mark = due(dl, done, "voto", VOTE_STEPS)
            updates.update(mark)
            if hours:
                missing = voters - set((m.get("votes") or {}).keys()) - set(m.get("suspended") or [])
                if missing:
                    if hours == 0.5:
                        title = "🚨 ¡Últimos 30 min para votar el partido!"
                        body = f"¡Corre! Aún no has dicho si vas contra {rival}. La lista se cierra en 30 minutos."
                    elif hours <= 2:
                        title = "⚠️ Último aviso: ¿vas al partido?"
                        body = f"Quedan menos de 2 horas para votar contra {rival}. ¡Entra y confirma ya!"
                    else:
                        title = "⏰ ¿Vas al partido?"
                        body = f"Aún no has votado si vas contra {rival}. La votación se cierra el {human(dl)}."
                    print(f"Recordatorio voto ({hours} h) vs {rival}: {len(missing)} sin votar")
                    send_push(db, title, body, only=missing)

        if updates:
            snap.reference.update({f"reminders.{k}": v for k, v in updates.items()})

    # 3) encuesta del entreno (24 h antes, miércoles mañana a partir de las 09:00, 2 h y 30 min antes)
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
        updates = {}
        missing = voters - set((t.get("votes") or {}).keys())

        # Recordatorio especial el miércoles por la mañana (entre 09:00 y 11:30, mismo día del entreno)
        t_date = t.get("date").astimezone(TZ) if t.get("date") else dl_local
        is_same_day_morning = (
            cur.date() == t_date.date()
            and 9 <= cur.hour < 12
            and not done.get("voto_manana")
        )
        if is_same_day_morning:
            updates["voto_manana"] = True
            if missing:
                print(f"Recordatorio entreno (mañana): {len(missing)} sin votar")
                send_push(
                    db,
                    "🌅 ¡Vota para el entreno de hoy!",
                    f"Hoy hay entreno a las {t.get('time') or '20:00'} y aún no has votado. ¡Dale a Voy o No voy antes de las {dl_local:%H:%M}!",
                    only=missing,
                )

        hours, mark = due(dl, done, "voto", VOTE_STEPS)
        updates.update(mark)
        if hours and not is_same_day_morning:
            if missing:
                if hours == 0.5:
                    title = "🚨 ¡Últimos 30 min para votar el entreno!"
                    body = f"¡Date prisa! Aún no has votado el entreno de hoy ({t.get('time') or '20:00'}). Se cierra a las {dl_local:%H:%M}."
                elif hours <= 2:
                    title = "⚠️ Último aviso: ¡vota el entreno!"
                    body = f"Quedan menos de 2 horas para cerrar la lista del entreno de hoy. ¡Entra y vota!"
                else:
                    title = "⏰ ¿Vienes al entreno?"
                    body = f"Aún no has dicho si vienes al entreno del {human(t.get('date'))}. Se cierra el {human(dl)}."
                print(f"Recordatorio entreno ({hours} h): {len(missing)} sin votar")
                send_push(db, title, body, only=missing)

        if updates:
            snap.reference.update({f"reminders.{k}": v for k, v in updates.items()})


if __name__ == "__main__":
    run(init())
