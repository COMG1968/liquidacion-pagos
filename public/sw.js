// Service worker ligero: habilita la instalación sin almacenar datos de nómina.
self.addEventListener('install',event=>{self.skipWaiting()});
self.addEventListener('activate',event=>{event.waitUntil(self.clients.claim())});
self.addEventListener('fetch',()=>{});
