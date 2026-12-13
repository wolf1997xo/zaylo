// عامل خدمة: الكاش أولاً لفتح فوري، والتحديث بالخلفية (stale-while-revalidate)
const CACHE = "zaylo-v14";
const ASSETS = ["./", "index.html", "manifest.json"];

self.addEventListener("install", e => {
  // كل ملف لوحده: فشل ملف واحد لا يلغي التثبيت كله
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.allSettled(ASSETS.map(a => c.add(a))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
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
        // افتح فوراً من الكاش، والتحديث يكمل بالخلفية للزيارة القادمة
        e.waitUntil(revalidate);
        return hit;
      }
      // أول زيارة: من الشبكة، وعند الفشل هيكل التطبيق المخزّن
      return revalidate.then(res => res || caches.match("index.html", { ignoreSearch: true }));
    })
  );
});
