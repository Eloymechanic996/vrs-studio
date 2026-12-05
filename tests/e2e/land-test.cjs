const path = require("path"), fs = require("fs"), crypto = require("crypto");
const { createRequire } = require("module");
const puppeteer = require("puppeteer-core");
const PROJECT = process.argv[2], BASE = process.argv[3];
const req = createRequire(path.join(PROJECT, "package.json"));
const { createClient } = req("@supabase/supabase-js");
const env = Object.fromEntries(fs.readFileSync(path.join(PROJECT, ".env.local"), "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const U = env.NEXT_PUBLIC_SUPABASE_URL, K = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY, REF = new URL(U).hostname.split(".")[0];
const ck = (s, d) => { const v = "base64-" + Buffer.from(JSON.stringify(s)).toString("base64url"); const n = `sb-${REF}-auth-token`; if (v.length <= 3180) return [{ name: n, value: v, domain: d, path: "/" }]; const o = []; for (let i = 0; i * 3180 < v.length; i++) o.push({ name: `${n}.${i}`, value: v.slice(i * 3180, (i + 1) * 3180), domain: d, path: "/" }); return o; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const checks = []; const check = (n, ok, d = "") => { checks.push(!!ok); console.log(ok ? "ok   " : "FALLA", n, d); };
const STYLES = ["classic", "dash", "pitboard", "led", "chrono", "telemetry", "night", "brand"];
const LAND = { iphone: { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true }, android: { width: 740, height: 360, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true } };
const layout = (p) => p.evaluate(() => {
  const btn = (re) => [...document.querySelectorAll("button")].find((x) => re.test(x.textContent.trim()) && x.offsetParent);
  const rect = (el) => el && el.getBoundingClientRect();
  const hit = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && el.contains(t); };
  const card = document.querySelector('[data-compact]');
  const disp = card?.querySelector("[aria-live=off]");
  const main = disp?.querySelector('[data-t="main"]');
  const btns = [btn(/^(Iniciar|Pausar|Reanudar)$/), btn(/^(Vuelta|Sector \d\/\d)$/), btn(/^Pit In$/), btn(/^Entra SC$/), btn(/Vista completa/)];
  return {
    h: innerHeight, w: innerWidth,
    fixed: card ? getComputedStyle(card).position : null,
    overX: document.documentElement.scrollWidth - innerWidth,
    cardScroll: card ? card.scrollHeight - card.clientHeight : null,
    allVisible: btns.every((b) => b && rect(b).bottom <= innerHeight + 0.5 && rect(b).top >= 0 && rect(b).right <= innerWidth + 0.5),
    allHittable: btns.every((b) => b && (b.disabled || hit(b))),
    missing: btns.map((b, i) => (b ? "" : i)).join(""),
    mainFits: main ? rect(main).right <= rect(disp).right + 1 && rect(main).left >= rect(disp).left - 1 && rect(disp).right <= innerWidth / 2 + 8 : null,
    dispBottom: disp ? Math.round(rect(disp).bottom) : null,
    bigH: Math.round(rect(btns[0])?.height ?? 0),
  };
});
(async () => {
  const sb = createClient(U, K, { auth: { persistSession: false } });
  const { data } = await sb.auth.signUp({ email: `vrs-bot-${Date.now().toString(36)}-land@example.com`, password: "Bot-" + crypto.randomBytes(9).toString("hex") });
  let b;
  try {
    const { data: s } = await sb.from("sessions").insert({ user_id: data.user.id, name: "Horizontal" }).select().single();
    const { data: s3 } = await sb.from("sessions").insert({ user_id: data.user.id, name: "Sectores", sectors_count: 3 }).select().single();
    b = await puppeteer.launch({ executablePath: (process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe"), headless: true });
    await b.setCookie(...ck(data.session, new URL(BASE).hostname));
    const open = async (vp, style, sid = s.id) => {
      const p = await b.newPage(); p.errs = []; p.on("pageerror", (e) => p.errs.push(e.message));
      await p.evaluateOnNewDocument((st) => { try { localStorage.setItem("vrs:install-dismissed-at", String(Date.now())); localStorage.setItem("vrs:clock-style", st); localStorage.setItem("vrs:timing-mode", "stopwatch"); } catch {} }, style);
      await p.setViewport(vp); await p.goto(`${BASE}/sessions/${sid}`, { waitUntil: "networkidle2" }); await sleep(500); return p;
    };
    for (const [dev, vp] of Object.entries(LAND)) for (const st of STYLES) {
      const p = await open(vp, st);
      const L = await layout(p);
      const ok = L.fixed === "fixed" && L.overX <= 0 && L.allVisible && L.allHittable && L.mainFits && L.cardScroll <= 0;
      check(`${dev} ${st}: todo cabe en una pantalla y se puede pulsar`, ok, ok ? `botón ${L.bigH}px` : JSON.stringify(L));
      await p.screenshot({ path: path.join(__dirname, "out", `land-${dev}-${st}.png`) });
      await p.close();
    }
    // Uso real en horizontal: iniciar, marcar vuelta, Pit In → ficha encima, cerrar; vista completa y vuelta.
    const p = await open(LAND.iphone, "classic");
    const tap = async (re) => { const h = await p.evaluateHandle((src) => [...document.querySelectorAll("button")].find((x) => new RegExp(src).test(x.textContent.trim()) && x.offsetParent), re.source); await h.asElement().tap(); await sleep(400); };
    await tap(/^Iniciar$/); await sleep(5600); await tap(/^Vuelta$/); await sleep(900);
    let n = 0; for (let i = 0; i < 20 && n !== 1; i++) { await sleep(500); n = (await sb.from("laps").select("id").eq("session_id", s.id)).data?.length ?? 0; }
    check("Iniciar y Vuelta funcionan en horizontal (vuelta guardada)", n === 1, `${n} vuelta(s)`);
    await tap(/^Pit In$/); await sleep(600);
    const dlg = await p.evaluate(() => { const d = document.querySelector("[role=dialog]"); if (!d) return null; const r = d.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + 20); return d.contains(t); });
    check("la ficha de boxes sale encima de la vista compacta", dlg === true);
    await p.screenshot({ path: path.join(__dirname, "out", "land-pit.png") });
    await p.keyboard.press("Escape"); await sleep(500);
    check("la ficha se cierra", !(await p.$("[role=dialog]")));
    check("sin ficha, vuelve a la vista compacta", (await layout(p)).allHittable);
    await tap(/Vista completa/);
    const full = await p.evaluate(() => ({ pos: getComputedStyle(document.querySelector("[data-compact]")).position, back: !![...document.querySelectorAll("button")].find((x) => /Vista compacta/.test(x.textContent) && x.offsetParent), header: !!document.querySelector("header")?.offsetParent }));
    check("Vista completa enseña la página normal con botón para volver", full.pos !== "fixed" && full.back, JSON.stringify(full));
    await p.screenshot({ path: path.join(__dirname, "out", "land-full.png") });
    await tap(/Vista compacta/);
    check("Vista compacta vuelve", (await layout(p)).fixed === "fixed");
    await tap(/Vista completa/);
    await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); await sleep(400);
    await p.setViewport(LAND.iphone); await sleep(400);
    check("al girar a vertical y otra vez a horizontal vuelve la compacta", (await layout(p)).fixed === "fixed");
    check("sin errores de JavaScript", p.errs.length === 0, p.errs.join("|"));
    await p.close();
    // Sectores, vertical, PC y tablet no cambian.
    const q = await open(LAND.android, "classic", s3.id); const Q = await layout(q);
    check("con sectores también cabe", Q.allVisible && Q.allHittable && Q.cardScroll <= 0, JSON.stringify(Q)); await q.screenshot({ path: path.join(__dirname, "out", "land-sectors.png") }); await q.close();
    for (const [name, vp] of [["vertical", { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }], ["PC", { width: 1440, height: 900 }], ["PC ventana baja", { width: 1200, height: 450 }], ["tablet horizontal", { width: 1180, height: 820, isMobile: true, hasTouch: true, isLandscape: true }]]) {
      const r = await open(vp, "classic"); const pos = await r.evaluate(() => getComputedStyle(document.querySelector("[data-compact]")).position);
      check(`${name}: vista normal`, pos !== "fixed"); await r.close();
    }
  } finally {
    await b?.close().catch(() => {}); await sb.rpc("delete_own_account");
    console.log(`RESUMEN: ${checks.filter(Boolean).length}/${checks.length} ok`);
  }
})().catch((e) => { console.error("ERROR", e.message); process.exit(1); });
