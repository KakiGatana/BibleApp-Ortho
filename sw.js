/* Service worker : fonctionnement hors ligne (réseau d'abord, cache en secours) + notifications */
const VERSION = 'blagovest-v97';
const DATA_CACHE = 'blagovest-data'; // écrit par js/notifications.js, à ne jamais purger
const BIBLE_CACHE = 'blagovest-bible-1'; // textes bibliques (bible/*.json) : gardés d'une version à l'autre. Si un texte est corrigé un jour, passer à « -2 » : l'ancien cache sera supprimé.
const ASK_CACHE = 'blagovest-ask'; // réponses de l'assistant arrivées pendant que l'appli était fermée (nettoyées après usage)
const ICON_CACHE = 'blagovest-icons'; // icônes des saints : mémorisées à la première vue, ou en bloc depuis les réglages
const CORE = [
  './', 'index.html', 'manifest.webmanifest', 'css/style.css',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/apple-touch-icon.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
  'js/theme-init.js', 'js/calendar.js', 'js/core.js', 'js/pixel.js', 'js/push-config.js', 'js/notifications.js', 'js/sync.js', 'js/share.js',
  'js/views-day.js', 'js/views-bible.js', 'js/views-slavonic.js', 'js/views-more.js', 'js/views-extra.js', 'js/views-ask.js', 'js/views-icons.js', 'js/views-jesus.js', 'js/i18n.js', 'js/data/i18n-static.js', 'js/data/icons.js', 'js/data/verses-cs.js', 'js/boot.js',
  'js/data/feasts.js', 'js/data/saints.js', 'js/data/lives.js', 'js/data/lives2.js', 'js/data/verses1.js', 'js/data/verses2.js', 'js/data/verses3.js', 'js/data/verses4.js',
  'js/data/prayers.js', 'js/data/prayers2.js', 'js/data/readings.js', 'js/data/slavonic.js', 'js/data/theology.js', 'js/data/canon.js', 'js/data/quiz2.js', 'js/views-read.js', 'js/data/apolo.js', 'js/data/top-objections.js', 'js/views-apolo.js', 'js/swipe.js', 'js/data/peres.js', 'js/views-peres.js', 'js/views-psalter.js', 'js/views-kids.js', 'js/views-liturgy.js', 'js/views-parishes.js', 'js/data/learn.js', 'js/data/theo2.js', 'js/views-learn.js', 'js/views-hubs.js', 'js/data/debats.js', 'js/data/debats-cath.js', 'js/data/debats-dieu.js', 'js/data/debats-bible.js', 'js/data/debats-autres.js', 'js/views-debats.js', 'js/views-chants.js', 'js/ambient.js'
];
self.addEventListener('install', (e) => {
  // cache: 'reload' : on ne reprend jamais une copie périmée du cache HTTP du navigateur lors d'une mise à jour
  e.waitUntil(caches.open(VERSION).then((c) => Promise.all(CORE.map((u) => c.add(new Request(u, { cache: 'reload' }))))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  // Seuls les caches « blagovest-* » sont concernés : sur GitHub Pages, toutes les applis d'un même compte
  // partagent l'origine (et donc le stockage des caches) ; on ne doit jamais effacer ceux des autres applis.
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('blagovest-') && k !== VERSION && k !== DATA_CACHE && k !== ICON_CACHE && k !== BIBLE_CACHE && k !== ASK_CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Polices Google : stale-while-revalidate
  if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(caches.open(VERSION).then(async (c) => {
      const hit = await c.match(req);
      const net = fetch(req).then((r) => { c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }
  if (url.origin !== location.origin) return;
  // textes bibliques : d'abord le cache, sinon réseau puis mémorisation
  if (/\/bible\/[^/]+\.json$/.test(url.pathname)) {
    e.respondWith(caches.open(BIBLE_CACHE).then(async (c) => {
      const hit = await c.match(req); if (hit) return hit;
      const r = await fetch(req); if (r.ok) c.put(req, r.clone()); return r;
    }));
    return;
  }
  // icônes : d'abord le cache (elles ne changent pas), sinon réseau puis mémorisation
  if (/\/icons\/saints\//.test(url.pathname)) {
    e.respondWith(caches.open(ICON_CACHE).then(async (c) => {
      const hit = await c.match(req); if (hit) return hit;
      const r = await fetch(req); if (r.ok) c.put(req, r.clone()); return r;
    }));
    return;
  }
  e.respondWith(
    fetch(req, { cache: 'no-cache' }).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); } return r; }) // on ne garde pas les erreurs (404, 500) pour le mode hors ligne
      .catch(() => caches.match(req).then((m) => m || caches.match('index.html')))
  );
});

/* ---------- Notifications ---------- */
const pad = (n) => String(n).padStart(2, '0');
const isoLocal = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let data = {};
    try { const r = await (await caches.open(DATA_CACHE)).match('notif-data.json'); if (r) data = await r.json(); } catch (err) { /* données absentes : texte générique */ }
    const now = new Date(), tomorrow = new Date(now.getTime() + 86400000), today = isoLocal(now);
    // le serveur envoie le type dans un petit message chiffré ; un ancien abonnement envoie un signal vide
    let kind = null;
    try { kind = e.data && e.data.json().k; } catch (err) { kind = null; }
    if (!kind) {
      const h = now.getHours() + now.getMinutes() / 60;
      const dist = (x) => { const d = Math.abs(h - x); return Math.min(d, 24 - d); };
      kind = data.streakOn && (!data.verse || dist(data.sh) < dist(data.vh)) ? 'streak' : 'verse';
    }
    let title, body, url = './#/today';
    if (kind === 'streak') {
      const n = data.streak || 0;
      title = n > 1 ? 'Ta série de ' + n + ' jours t’attend' : 'Ne perds pas ta série';
      body = 'Ouvre Blagovest aujourd’hui pour la poursuivre.';
    } else if (kind === 'saint') {
      const sa = data.saints && data.saints[today];
      title = 'Saint du jour'; body = sa || 'Découvre qui l’Église célèbre aujourd’hui.'; url = './#/saints';
    } else if (kind === 'rulem' || kind === 'rulee') {
      title = kind === 'rulem' ? 'Prière du matin' : 'Prière du soir';
      body = kind === 'rulem' ? 'Prends quelques minutes pour prier avant de commencer la journée.' : 'Termine la journée par quelques prières avant la nuit.';
      url = './#/rule/' + (kind === 'rulem' ? 'morning' : 'evening');
    } else if (kind === 'feast') {
      const f = data.feasts && data.feasts[isoLocal(tomorrow)];
      title = f ? 'Demain : ' + f : 'Demain, une fête'; body = 'Ouvre Blagovest pour son sens, son tropaire et le jeûne éventuel.'; url = './#/feasts';
    } else if (kind === 'cards') {
      const n = data.cards || 0;
      title = n > 1 ? n + ' cartes de slavon à réviser' : 'Une carte de slavon à réviser'; body = 'Quelques minutes suffisent pour fixer ce que tu as appris.'; url = './#/slavonic/cards';
    } else {
      const v = data.verses && data.verses[today];
      title = v ? 'Verset du jour · ' + v[0] : 'Verset du jour';
      body = v ? (v[1].length > 220 ? v[1].slice(0, 217) + '…' : v[1]) : 'Ton verset du jour t’attend dans Blagovest.';
    }
    await self.registration.showNotification(title, { body, tag: kind, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url } });
  })());
});

/* ---------- Assistant : la question continue même si l'appli est fermée ---------- */
self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type === 'ask' && typeof d.id === 'string' && /^https:\/\/blagovest-push\.[a-z0-9-]+\.workers\.dev\/ask$/.test(String(d.url)) && d.payload && typeof d.payload === 'object') e.waitUntil(runAsk(d));
});
async function runAsk(d) {
  let res;
  try {
    const r = await fetch(d.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d.payload) });
    const j = await r.json().catch(() => ({}));
    res = r.ok && j.answer ? { answer: j.answer } : { err: j.message || 'L’assistant n’a pas pu répondre. Réessaie dans un instant.' };
  } catch (err) { res = { err: 'Pas de connexion. L’assistant a besoin d’Internet.', detail: String(err) }; }
  try {
    const c = await caches.open(ASK_CACHE);
    await c.put(new URL('./__ask/' + d.id, self.registration.scope).href, new Response(JSON.stringify(res), { headers: { 'Content-Type': 'application/json' } }));
    // on ne garde que les dernières réponses
    const ks = await c.keys(); for (const k of ks.slice(0, Math.max(0, ks.length - 5))) await c.delete(k);
  } catch (err) { /* sans cache : la réponse part quand même vers l'appli si elle est ouverte */ }
  const cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  cs.forEach((c) => c.postMessage({ type: 'ask-done', id: d.id, res }));
  const seen = cs.some((c) => c.visibilityState === 'visible');
  if (!seen && res.answer && self.Notification && Notification.permission === 'granted') {
    await self.registration.showNotification('Blagovest', { body: 'La réponse de l’assistant est prête.', tag: 'ask', icon: 'icons/icon-192.png', data: { url: './#/ask' } });
  }
}

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = new URL((e.notification.data && e.notification.data.url) || './#/today', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    for (const c of cs) if (c.url.startsWith(self.registration.scope) && 'focus' in c) { c.navigate(target).catch(() => {}); return c.focus(); }
    return self.clients.openWindow(target);
  }));
});
