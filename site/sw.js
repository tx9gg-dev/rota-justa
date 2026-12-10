// Avisos no celular. Não guarda nada em cache: só recebe o aviso e abre o app ao tocar.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { titulo: 'Rush Corridas', corpo: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.titulo || 'Rush Corridas', {
    body: d.corpo || '',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    icon: '/icons/icon-192.png',
    badge: '/icons/favicon-64.png',
    data: { url: d.url || '/' },
    // Pedido novo para o motorista: vibra forte e fica na tela até ele tocar.
    vibrate: d.tag === 'nova-corrida' ? [500, 200, 500, 200, 500, 200, 500] : [200, 100, 200],
    requireInteraction: d.tag === 'nova-corrida',
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((lista) => {
    for (const c of lista) { if (new URL(c.url).pathname === url && 'focus' in c) return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
