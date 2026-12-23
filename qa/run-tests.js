#!/usr/bin/env node
/* دفتر السداد — اختبارات قبول آلية للمرحلة 1 (تأمين البيانات والمزامنة)
 * QA مستقل: هذا السكربت يقرأ ../index.html و ../sw.js قراءة فقط ولا يعدّل أي ملف.
 * التشغيل:  node qa/run-tests.js
 * كود الخروج: 0 = كل الاختبارات ناجحة، غير ذلك = عدد الاختبارات الفاشلة.
 */
"use strict";
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");

let pass = 0, fail = 0;
function check(id, desc, ok, note) {
  if (ok) { pass++; console.log("PASS " + id + " — " + desc); }
  else { fail++; console.log("FAIL " + id + " — " + desc + (note ? "  [" + note + "]" : "")); }
}
const has = (src, re) => re.test(src);

/* ============ المعيار 1: التحديث التلقائي (sw.js + index.html) ============ */
check("SW-1", "sw.js يستدعي self.skipWaiting() عند التثبيت (الإصدار الجديد يفعّل فورًا)",
  has(sw, /self\.skipWaiting\(\)/));
check("SW-2", "sw.js يستدعي self.clients.claim() عند التفعيل (يستلم الصفحات المفتوحة)",
  has(sw, /clients\.claim\(\)/));
check("SW-3", "sw.js يحذف الكاشات القديمة عند التفعيل (لا بقاء لإصدار قديم)",
  has(sw, /caches\.keys\(\)/) && has(sw, /caches\.delete\(/));
check("SW-4", "sw.js: الصفحة تُجلب من الشبكة أولًا وبلا كاش (cache:\"no-store\")",
  has(sw, /cache\s*:\s*"no-store"/) && has(sw, /fetch\(/));
check("SW-5", "sw.js يميّز طلبات التنقّل (navigate/index.html) ويعاملها شبكة-أولًا مع بديل كاش عند الانقطاع",
  has(sw, /mode\s*===\s*"navigate"/) && has(sw, /caches\.match\("index\.html"\)/));
check("UPD-1", "index.html يسجّل الـService Worker",
  has(html, /navigator\.serviceWorker\.register\("sw\.js"\)/));
check("UPD-2", "index.html: عند عودة الاتصال (online) تُستدعى المزامنة syncNow",
  has(html, /addEventListener\("online",\(\)=>\{[^}]*syncNow\(false\)/));
check("UPD-3", "index.html: عند عودة التطبيق للمقدمة (visibilitychange) تُستدعى المزامنة syncNow",
  has(html, /addEventListener\("visibilitychange",\(\)=>\{if\(!document\.hidden\)syncNow\(false\)\}\)/));
check("UPD-4", "يوجد إجراء «تحديث التطبيق» اليدوي (appupdate): مسح الكاش + registration.update + إعادة تحميل",
  has(html, /case"appupdate"/) && has(html, /getRegistrations\(\)/) && has(html, /location\.reload\(\)/));

/* ============ المعيار 2: نسخ احتياطي خارجي + استرجاع بضغطة ============ */
check("BKP-1", "maybeBackup يكتب نسخة يومية مؤرخة backups/backup-YYYY-MM-DD.json في مستودع المزامنة",
  has(html, /async function maybeBackup\(force\)/) && has(html, /"backups\/backup-"\+d\+"\.json"/));
check("BKP-2", "النسخة الاحتياطية تُكتب تلقائيًا بعد كل مزامنة ناجحة (maybeBackup داخل syncNow)",
  has(html, /await maybeBackup\(false\)/));
check("BKP-3", "النسخة اليومية لا تُعاد كتابتها بنفس اليوم إلا بالقوة (SY.bkDate)",
  has(html, /SY\.bkDate===d/));
check("BKP-4", "latestBackup يختار أحدث نسخة بالاسم المؤرخ ويقرأها",
  has(html, /async function latestBackup/) && html.includes("backup-") && html.includes("names[names.length-1]") && html.includes(".sort()"));
check("BKP-5", "أزرار الواجهة موجودة: «نسخة احتياطية خارجية الحين» و«استرجاع آخر نسخة خارجية»",
  has(html, /data-a="backupnow"/) && has(html, /data-a="cloudrestore"/));
check("BKP-6", "الاسترجاع يتحقق من سلامة النسخة (وجود items) قبل الاستبدال، وبعد تأكيد المستخدم",
  has(html, /!b\.data\|\|!b\.data\.items/) && has(html, /case"cloudrestore":\{confirmSheet\(/));
check("BKP-7", "النسخ المحلية اليومية (7 أيام) ما زالت قائمة كطبقة إضافية (snapSave)",
  has(html, /function snapSave\(\)/) && has(html, /slice\(0,-7\)/));

/* ============ المعيار 3: المزامنة لا تفقد بيانات (اختبار وظيفي فعلي لـ mergeStates) ============ */
function sliceBetween(src, start, end) {
  const a = src.indexOf(start); if (a < 0) throw new Error("not found: " + start);
  const b = src.indexOf(end, a); if (b < 0) throw new Error("not found: " + end);
  return src.slice(a, b);
}
let mergeStates = null;
try {
  const numLine = html.split("\n").find(l => l.includes("const num="));
  const recObjs = sliceBetween(html, "const recObjs=", "const recIndex=");
  const canon = sliceBetween(html, "const canon=", "function mergeStates");
  const merge = sliceBetween(html, "function mergeStates", "/* a copy of your data");
  const factory = new Function(numLine + "\n" + recObjs + "\n" + canon + "\n" + merge + "\nreturn mergeStates;");
  mergeStates = factory();
  check("SYN-0", "استخراج mergeStates وتوابعها من index.html للاختبار الوظيفي", true);
} catch (e) {
  check("SYN-0", "استخراج mergeStates وتوابعها من index.html للاختبار الوظيفي", false, String(e.message || e));
}
function baseState() {
  return { entries: {}, payments: [], planned: [], reserves: [], items: [], contacts: [],
           extras: [], adjusts: [], order: [], closed: {}, stamp: {}, tomb: {},
           updatedAt: 0, ref: null, overrides: {}, rules: [] };
}
if (mergeStates) {
  // SYN-1: تعديلان منفصلان على جهازين — كلاهما يبقى
  try {
    const L = baseState(), R = baseState();
    L.entries["2026-12-20"] = { inc: 100 }; L.stamp["e:2026-12-20"] = 1000; L.updatedAt = 1000;
    R.payments.push({ id: "p1", amt: 50 }); R.stamp["p:p1"] = 1000; R.updatedAt = 1000;
    const m = mergeStates(L, R);
    check("SYN-1", "دمج تعديلين منفصلين (يومية من جهاز + دفعة من جهاز): لا فقدان لأيٍّ منهما",
      !!(m.entries["2026-12-20"] && m.payments.some(p => p.id === "p1")));
  } catch (e) { check("SYN-1", "دمج تعديلين منفصلين", false, String(e.message || e)); }

  // SYN-2: نفس السجل عدّله الجهازان — الطابع الأحدث يفوز
  try {
    const L = baseState(), R = baseState();
    L.items.push({ id: "d1", kind: "debt", name: "x", bal: 500 }); L.stamp["i:d1"] = 2000; L.updatedAt = 2000;
    R.items.push({ id: "d1", kind: "debt", name: "x", bal: 900 }); R.stamp["i:d1"] = 1000; R.updatedAt = 1000;
    const m = mergeStates(L, R);
    const it = m.items.find(i => i.id === "d1");
    check("SYN-2", "تعارض على نفس السجل: النسخة الأحدث زمنيًا تفوز (لا تُستبدل بالأقدم)",
      !!it && it.bal === 500);
  } catch (e) { check("SYN-2", "تعارض على نفس السجل: الأحدث يفوز", false, String(e.message || e)); }

  // SYN-3: الاتجاه المعاكس — الأحدث عند الطرف الآخر يفوز أيضًا
  try {
    const L = baseState(), R = baseState();
    L.items.push({ id: "d1", kind: "debt", name: "x", bal: 500 }); L.stamp["i:d1"] = 1000; L.updatedAt = 1000;
    R.items.push({ id: "d1", kind: "debt", name: "x", bal: 900 }); R.stamp["i:d1"] = 3000; R.updatedAt = 3000;
    const m = mergeStates(L, R);
    const it = m.items.find(i => i.id === "d1");
    check("SYN-3", "تعارض معكوس الاتجاه: الأحدث يفوز أياً كان الجهاز", !!it && it.bal === 900);
  } catch (e) { check("SYN-3", "تعارض معكوس الاتجاه", false, String(e.message || e)); }

  // SYN-4: حذف (tombstone) أحدث من آخر تعديل — السجل يبقى محذوفًا ولا يرجع
  try {
    const L = baseState(), R = baseState();
    L.items.push({ id: "d1", kind: "debt", name: "x", bal: 500 }); L.stamp["i:d1"] = 1000; L.updatedAt = 1000;
    R.tomb["i:d1"] = 2000; R.updatedAt = 2000;
    const m = mergeStates(L, R);
    check("SYN-4", "حذف أحدث من التعديل: السجل لا يرجع بعد الدمج",
      !m.items.some(i => i.id === "d1"));
  } catch (e) { check("SYN-4", "حذف أحدث من التعديل", false, String(e.message || e)); }

  // SYN-5: تعديل أحدث من الحذف — السجل يبقى (الحذف القديم لا يقتل تعديلًا أحدث)
  try {
    const L = baseState(), R = baseState();
    L.items.push({ id: "d1", kind: "debt", name: "x", bal: 700 }); L.stamp["i:d1"] = 3000; L.updatedAt = 3000;
    R.tomb["i:d1"] = 2000; R.updatedAt = 2000;
    const m = mergeStates(L, R);
    const it = m.items.find(i => i.id === "d1");
    check("SYN-5", "تعديل أحدث من الحذف: السجل يبقى بقيمته الجديدة", !!it && it.bal === 700);
  } catch (e) { check("SYN-5", "تعديل أحدث من الحذف", false, String(e.message || e)); }

  // SYN-6: updatedAt الناتج = الأكبر بين الطرفين
  try {
    const L = baseState(), R = baseState(); L.updatedAt = 1111; R.updatedAt = 2222;
    const m = mergeStates(L, R);
    check("SYN-6", "updatedAt بعد الدمج = قيمة الأحدث بين الجهازين", m.updatedAt === 2222);
  } catch (e) { check("SYN-6", "updatedAt بعد الدمج", false, String(e.message || e)); }

  // SYN-7: الدمج مع حالة مطابقة لا يغيّر شيئًا (idempotent تقريبًا عبر canon الخارجي — هنا: نفس المدخلات = نفس السجلات)
  try {
    const L = baseState();
    L.items.push({ id: "d1", kind: "debt", name: "x", bal: 500 }); L.stamp["i:d1"] = 1000; L.updatedAt = 1000;
    const m = mergeStates(L, JSON.parse(JSON.stringify(L)));
    const it = m.items.find(i => i.id === "d1");
    check("SYN-7", "دمج حالة مع نسختها المطابقة: السجلات كما هي بلا ازدواج ولا فقدان",
      m.items.length === 1 && !!it && it.bal === 500);
  } catch (e) { check("SYN-7", "دمج حالة مطابقة", false, String(e.message || e)); }
}

/* ============ المعيار 4: توافق AndroidBridge ============ */
const bridgeCalls = [...new Set([...html.matchAll(/AndroidBridge\.(\w+)/g)].map(m => m[1]))].sort();
const knownBridge = ["auth", "canAuth", "load", "save", "setReminders", "share", "testNotify"];
check("BRG-1", "كل نداءات AndroidBridge المستخدمة ضمن المجموعة الموثقة المعروفة (" + bridgeCalls.join(", ") + ")",
  bridgeCalls.every(c => knownBridge.includes(c)),
  "غير المعروف: " + bridgeCalls.filter(c => !knownBridge.includes(c)).join(","));
check("BRG-2", "النداءات الأساسية للجسر ما زالت موجودة: load و save",
  bridgeCalls.includes("load") && bridgeCalls.includes("save"));
check("BRG-3", "Store.load يجرّب الجسر داخل try ويرجع لـlocalStorage عند غيابه/فشله",
  has(html, /try\{if\(window\.AndroidBridge\)\{const s=AndroidBridge\.load\(\)/) &&
  has(html, /localStorage\.getItem\(KEY\)/));
check("BRG-4", "Store.save يكتب للجسر (إن وجد) ولـlocalStorage معًا — غياب الجسر لا يوقف الحفظ",
  has(html, /AndroidBridge\.save\(s\)/) && has(html, /localStorage\.setItem\(KEY,s\)/));
check("BRG-5", "نداءات الميزات الاختيارية محروسة بـNative.has قبل الاستدعاء (setReminders/testNotify/share/auth)",
  has(html, /Native\.has\("setReminders"\)/) && has(html, /Native\.has\("testNotify"\)/) &&
  has(html, /Native\.has\("share"\)/) && has(html, /Native\.has\("auth"\)/));

console.log("\nالنتيجة: " + pass + " ناجح، " + fail + " فاشل، المجموع " + (pass + fail));
process.exit(fail > 99 ? 99 : fail);
