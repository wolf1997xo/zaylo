// عامل خدمة: الكاش أولاً لفتح فوري، والتحديث بالخلفية (stale-while-revalidate)
// v24: تثبيت يتجاوز كاش HTTP، تفعيل فوري + إشعار الصفحات حتى تُعيد التحميل تلقائياً
const CACHE = "zaylo-v33";
const ASSETS = ["./", "index.html", "manifest.json"];

self.addEventListener("install", e => {
  // اجلب النسخة الجديدة من الشبكة مباشرة (تجاوز كاش HTTP) حتى لا يعلق المستخدم على نسخة قديمة
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.allSettled(ASSETS.map(a =>
        fetch(a, { cache: "reload" }).then(res => { if (res && res.ok) return c.put(a, res); })
      )))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(() => self.clients.matchAll({ type: "window" }))
      .then(clients => clients.forEach(c => c.postMessage({ type: "zaylo-update" })))
  );
});

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  // لا تخزّن طلبات Firebase أو يوتيوب — تمر مباشرة للشبكة
  if (url.origin !== location.origin || e.request.method !== "GET") return;

  // تحديث بالخلفية: اجلب النسخة الجديدة وحدّث الكاش دون انتظارها
  const revalidate = fetch(e.request).then(async res => {
    if (!res || !res.ok) return res;
    const cache = await caches.open(CACHE);
    const old = await cache.match(e.request, { ignoreSearch: true });
    const isShell = e.request.mode === "navigate" || url.pathname.endsWith("index.html") || url.pathname.endsWith("/");
    if (isShell && old) {
      // قارن المحتوى: إذا تغيّر فعلاً، أخبر الصفحة أن تحديثاً متوفراً
      const [newText, oldText] = await Promise.all([res.clone().text(), old.clone().text()]);
      await cache.put(e.request, res.clone());
      if (newText !== oldText) {
        const clients = await self.clients.matchAll({ type: "window" });
        clients.forEach(c => c.postMessage({ type: "zaylo-update" }));
      }
    } else {
      await cache.put(e.request, res.clone());
    }
    return res;
  }).catch(() => null);

  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(hit => {
      if (hit) {
        // افتح فوراً من الكاش، والتحديث يكمل بالخلفية
        e.waitUntil(revalidate);
        return hit;
      }
      // أول زيارة: من الشبكة، وعند الفشل هيكل التطبيق المخزّن
      return revalidate.then(res => res || caches.match("index.html", { ignoreSearch: true }));
    })
  );
});
