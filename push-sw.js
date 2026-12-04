/* 🔔 Service worker ΜΟΝΟ για ειδοποιήσεις του link πελάτη (plan.html, 2026-12-04).
   Δεν έχει fetch handler — δεν αγγίζει καμία σελίδα, cache ή αίτημα· απλά δείχνει την ειδοποίηση
   που στέλνει το scripts/push_notify.py και ανοίγει το σωστό σημείο του link όταν πατηθεί. */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Feed Your Health', {
    body: d.body || '',
    icon: 'img/push-icon-192.png',
    badge: 'img/push-badge-96.png',
    tag: d.tag || 'fyh',
    renotify: false,
    data: { url: d.url || '' }
  }));
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || '';
  if (!url) return;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    // Ίδιο link ήδη ανοιχτό → φέρ' το μπροστά με τη νέα διεύθυνση (deep-link)· αλλιώς νέο παράθυρο.
    var tok = (url.match(/[?&]t=([^&]+)/) || [])[1];
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (tok && c.url.indexOf('t=' + tok) > -1 && 'navigate' in c) {
        return c.navigate(url).then(function (w) { return (w || c).focus(); });
      }
    }
    return self.clients.openWindow(url);
  }));
});
