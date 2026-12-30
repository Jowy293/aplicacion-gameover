// Service worker: cachÃ© bÃ¡sica de la app + notificaciones push con voto rÃ¡pido en 1 toque.
// Las notificaciones las muestra SIEMPRE este archivo (con la app abierta o cerrada, en Android y en iPhone),
// sin depender de la librerÃ­a de Firebase en segundo plano.

const CACHE = "gofc-beta-v1.13";
const SHELL = ["./", "./index.html", "./styles.css?v=1.13", "./app.js?v=1.13", "./js/utils.js?v=1.13", "./js/over365.js?v=1.13", "./js/league.js?v=1.13", "./js/fines.js?v=1.13", "./js/profile.js?v=1.13", "./js/tactics.js?v=1.13", "./js/coachbook.js?v=1.13", "./js/poster.js?v=1.13",
  "./firebase-config.js", "./manifest.json?v=7", "./icons/logo.png?v=5", "./icons/icon-192.png?v=4"];

self.addEventListener("message", (e) => {
  if (e.data === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => k !== CACHE && k !== "gofc-fonts").map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// Fuentes de Google: cachÃ© primero (cargan al instante y no hacen saltar el texto)
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method === "GET" && /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(caches.open("gofc-fonts").then((c) => c.match(e.request).then((hit) => hit ||
      fetch(e.request).then((r) => { c.put(e.request, r.clone()); return r; }))));
  }
});
// Red primero, cachÃ© si no hay conexiÃ³n (solo archivos propios; version.json nunca se cachea)
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.endsWith("/version.json")) {
    e.respondWith(fetch(e.request, { cache: "no-store" }));
    return;
  }
  e.respondWith(
    fetch(e.request, { cache: "no-cache" }).then((r) => {
      if (r.ok) {
        const copy = r.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
      }
      return r;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match("./index.html")))
  );
});

// ---- SesiÃ³n local en IndexedDB para votar desde el botÃ³n de la notificaciÃ³n sin abrir la app ----
function swAuthGet() {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open("gofc-sw-db", 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains("kv")) req.result.createObjectStore("kv");
      };
      req.onerror = () => resolve(null);
      req.onsuccess = () => {
        const db = req.result;
        try {
          const tx = db.transaction("kv", "readonly");
          const g = tx.objectStore("kv").get("auth");
          g.onsuccess = () => { db.close(); resolve(g.result || null); };
          g.onerror = () => { db.close(); resolve(null); };
        } catch (_) { db.close(); resolve(null); }
      };
    } catch (_) { resolve(null); }
  });
}

async function openOrFocusUrl(targetUrl) {
  const list = await clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const c of list) {
    if (c.url.startsWith(self.registration.scope) && "focus" in c) {
      if ("navigate" in c && targetUrl && targetUrl !== c.url) {
        await c.navigate(targetUrl).catch(() => {});
      }
      return c.focus();
    }
  }
  return clients.openWindow(targetUrl || self.registration.scope);
}

async function showQuickToastNotif(tag, title, body, link) {
  const icon = new URL("icons/icon-192.png", self.registration.scope).href;
  const badge = new URL("icons/icon-96.png", self.registration.scope).href;
  await self.registration.showNotification(title, {
    body, icon, badge, tag, renotify: true, silent: true, data: { link: link || self.registration.scope },
  });
}

async function handleQuickVote(pollKind, pollId, voteVal, fallbackLink) {
  const qvUrl = `${self.registration.scope}?qv=${encodeURIComponent(`${pollKind}:${pollId}:${voteVal}`)}`;
  const auth = await swAuthGet();
  if (!auth || !auth.playerId || !auth.refreshToken || !auth.apiKey || !auth.projectId) {
    return openOrFocusUrl(qvUrl);
  }
  try {
    // 1) Obtener un idToken vÃ¡lido de Firebase Auth usando el refreshToken del propio usuario
    const tokRes = await fetch(`https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(auth.apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(auth.refreshToken)}`,
    });
    if (!tokRes.ok) return openOrFocusUrl(qvUrl);
    const tokJson = await tokRes.json();
    const idToken = tokJson.id_token;
    if (!idToken) return openOrFocusUrl(qvUrl);

    const col = pollKind === "match" ? "matches" : "trainings";
    const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(auth.projectId)}/databases/(default)/documents/${col}/${encodeURIComponent(pollId)}`;

    // 2) Comprobar si sigue abierta y no estÃ¡ suspendida / sancionado
    const curRes = await fetch(docUrl, { headers: { Authorization: `Bearer ${idToken}` } });
    if (curRes.ok) {
      const curDoc = await curRes.json();
      const f = curDoc.fields || {};
      const dlIso = f.pollDeadline?.timestampValue;
      if (dlIso && Date.parse(dlIso) <= Date.now()) {
        return showQuickToastNotif(`gofc-qv-${pollId}`, "ðŸ”’ VotaciÃ³n cerrada", "Ya se ha cerrado el plazo para votar esta encuesta.", fallbackLink);
      }
      if (pollKind === "training" && f.suspended?.booleanValue === true) {
        return showQuickToastNotif(`gofc-qv-${pollId}`, "ðŸš« Entreno suspendido", "Este entreno estÃ¡ suspendido y no requiere voto.", fallbackLink);
      }
      if (pollKind === "match") {
        const suspVals = (f.suspended?.arrayValue?.values || []).map((x) => x.stringValue);
        if (suspVals.includes(auth.playerId)) {
          return showQuickToastNotif(`gofc-qv-${pollId}`, "ðŸŸ¥ Sancionado", "EstÃ¡s sancionado para este partido y no puedes votar.", fallbackLink);
        }
      }
    }

    // 3) Guardar el voto directamente en Firestore respetando las reglas de seguridad (onlyMyVote)
    const fieldPath = `votes.\`${auth.playerId}\``;
    const patchUrl = `${docUrl}?updateMask.fieldPaths=${encodeURIComponent(fieldPath)}`;
    const patchRes = await fetch(patchUrl, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${idToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        fields: {
          votes: {
            mapValue: {
              fields: { [auth.playerId]: { stringValue: voteVal } },
            },
          },
        },
      }),
    });
    if (!patchRes.ok) return openOrFocusUrl(qvUrl);

    const labels = {
      si: ["âœ… Â¡Apuntado! Voy", "Voto guardado sin abrir la app. Â¡Nos vemos en pista! ðŸ’ª"],
      no: ["âŒ Apuntado: No voy", "Voto guardado sin abrir la app. Â¡Otra vez serÃ¡!"],
      duda: ["â“ Apuntado: Dudoso", "Voto guardado como dudoso. Puedes cambiarlo en la app antes del cierre."],
      tarde: ["â° Apuntado: Llego tarde", "Voto guardado sin abrir la app."],
    };
    const [t, b] = labels[voteVal] || ["âœ… Voto guardado", "Tu asistencia se ha actualizado."];
    return showQuickToastNotif(`gofc-qv-${pollId}`, t, b, fallbackLink);
  } catch (_) {
    return openOrFocusUrl(qvUrl);
  }
}

function parsePush(e) {
  let p = {};
  try { p = e.data ? e.data.json() : {}; } catch (_) { try { p = { notification: { body: e.data.text() } }; } catch (__) { } }
  const d = p.data || {};
  const n = p.notification || {};
  return {
    title: d.title || n.title || "Game Over FC",
    body: d.body || n.body || "",
    link: d.link || (p.fcmOptions && p.fcmOptions.link) || n.click_action || self.registration.scope,
    pollKind: d.pollKind || "",
    pollId: d.pollId || "",
    tag: d.tag || (d.pollKind && d.pollId ? `gofc-poll-${d.pollKind}-${d.pollId}` : (p.fcmMessageId || String(Date.now()))),
  };
}

self.addEventListener("push", (e) => {
  const m = parsePush(e);
  const icon = new URL("icons/icon-192.png", self.registration.scope).href;
  const opts = {
    body: m.body,
    icon,
    badge: new URL("icons/icon-96.png", self.registration.scope).href,
    tag: m.tag,
    renotify: true,
    vibrate: [120, 60, 120],
    data: { link: m.link, pollKind: m.pollKind, pollId: m.pollId },
  };
  if (m.pollKind && m.pollId) {
    // Botones de voto rÃ¡pido directo en la notificaciÃ³n (Android muestra hasta 3 acciones)
    opts.actions = [
      { action: "vote_si", title: "âœ… Voy" },
      { action: "vote_no", title: "âŒ No voy" },
      { action: "vote_duda", title: "â“ Dudoso" },
    ];
  }
  e.waitUntil(self.registration.showNotification(m.title, opts));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const d = e.notification.data || {};
  const link = d.link || self.registration.scope;
  if (e.action && e.action.startsWith("vote_") && d.pollKind && d.pollId) {
    const v = e.action.slice(5);
    e.waitUntil(handleQuickVote(d.pollKind, d.pollId, v, link));
    return;
  }
  e.waitUntil(openOrFocusUrl(link));
});
