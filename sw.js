// عامل خدمة: هيكل التطبيق من الكاش فوراً، والتحديث بالخلفية
const CACHE = "zaylo-v11";
const ASSETS = ["./", "index.html", "manifest.json"];

self.addEventListener("install", e => {
  // كل ملف لوحده: فشل ملف واحد (مثل أيقونة مفقودة) لا يلغي التثبيت كله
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
  if (url.origin !== location.origin) return;
  // الشبكة أولاً بمهلة 2.5 ثانية، وإذا تأخرت قدّم النسخة المخزّنة بدل شاشة بيضاء
  e.respondWith(
    Promise.race([
      fetch(e.request),
      new Promise((_, reject) => setTimeout(() => reject(new Error("slow")), 2500))
    ])
      .then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true })
        .then(hit => hit || fetch(e.request)))
  );
});
