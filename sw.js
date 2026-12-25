// Horus Hotel : installation et ouverture hors connexion de l'interface (les données restent en ligne)
const C = 'horus-v155';
const CDN = /^https:\/\/(cdn\.jsdelivr\.net|unpkg\.com|fonts\.(googleapis|gstatic)\.com)\//;
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(['./', './manifest.webmanifest', './icon.svg', './vendor/supabase-2.45.4.js', './fonts/inter-latin-wght-normal.woff2']))); });
self.addEventListener('activate', e => e.waitUntil(self.registration.getNotifications().then(l => l.forEach(n => { if (!(n.tag || '').match(/^(booking|payment|control|stock|cancel|daily|test|nuittea)/)) n.close(); })).catch(() => {}).then(() => caches.keys()).then(k => Promise.all(k.filter(x => x !== C && x !== 'horus-data-v1').map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  // Bibliothèques et polices : servies depuis le cache (mises à jour en arrière-plan)
  if (CDN.test(e.request.url)) {
    e.respondWith(caches.open(C).then(c => c.match(e.request).then(m => { const net = fetch(e.request).then(r => { if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; }).catch(() => m); return m || net; })));
    return;
  }
  if (u.origin !== location.origin) return;
  // Parties du logiciel : l'adresse contient la version, la copie locale est donc toujours la bonne
  if (u.pathname.includes('/modules/') && u.searchParams.has('v')) {
    e.respondWith(caches.open(C).then(c => c.match(e.request).then(m => m || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => c.match(e.request, { ignoreSearch: true }).then(x => x || Response.error())))));
    return;
  }
  // Vérifications de version et adresses à usage unique : toujours le réseau, jamais de copie
  if (u.pathname.endsWith('version.json') || u.searchParams.has('check') || u.searchParams.has('r')) return;
  const home = new URL('./', self.registration.scope).pathname, app = e.request.mode === 'navigate' && (u.pathname === home || u.pathname === home + 'index.html');
  // Ouverture de l'application : copie de l'appareil tout de suite, mise à jour en arrière-plan pour la fois suivante
  if (app) {
    const net = fetch(new Request(home, { cache: 'no-cache', credentials: 'same-origin' })).then(async r => { if (r.ok) await (await caches.open(C)).put('./', r.clone()); return r; });
    e.waitUntil(net.catch(() => {}));
    e.respondWith(caches.open(C).then(c => c.match('./')).then(m => m || net));
    return;
  }
  const fresh = e.request.mode === 'navigate' || u.pathname.endsWith('.html') || u.pathname.endsWith('sw.js');
  e.respondWith(fetch(e.request, fresh ? { cache: 'no-cache' } : undefined).then(r => { if (r.ok) { const c = r.clone(); caches.open(C).then(x => x.put(e.request, c)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(m => m || (app ? caches.match('./') : Response.error()))));
});
self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });
// Notifications push : affichage et ouverture de la bonne page
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (_) { d = { title: 'Nuittea Manager', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Nuittea Manager', { body: d.body || '', icon: './icon-192.png', badge: './icon-192.png', tag: d.tag, data: { url: d.url || './' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => { const w = list.find(c => c.url.includes('/horus-hotel/')); if (w) return w.navigate(url).then(c => c && c.focus()); return self.clients.openWindow(url); }));
});
