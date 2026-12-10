// Uso real con el dedo en un iPhone: toques (no clics), sin cobertura, girar el móvil.
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const { createRequire } = require("module");
const puppeteer = require("puppeteer-core");
const PROJECT = process.argv[2];
const BASE = process.argv[3] || "http://localhost:3000";
const OUT = path.join(__dirname, "out");
const req = createRequire(path.join(PROJECT, "package.json"));
const { createClient } = req("@supabase/supabase-js");
const env = Object.fromEntries(fs.readFileSync(path.join(PROJECT, ".env.local"), "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const U = env.NEXT_PUBLIC_SUPABASE_URL, K = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY, REF = new URL(U).hostname.split(".")[0];
const ck = (s, d) => { const v = "base64-" + Buffer.from(JSON.stringify(s)).toString("base64url"); const n = `sb-${REF}-auth-token`; if (v.length <= 3180) return [{ name: n, value: v, domain: d, path: "/" }]; const o = []; for (let i = 0; i * 3180 < v.length; i++) o.push({ name: `${n}.${i}`, value: v.slice(i * 3180, (i + 1) * 3180), domain: d, path: "/" }); return o; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const checks = [];
const check = (n, ok, d = "") => { checks.push(!!ok); console.log(ok ? "ok   " : "FALLA", n, d); };

(async () => {
  const sb = createClient(U, K, { auth: { persistSession: false } });
  const { data, error } = await sb.auth.signUp({ email: `vrs-bot-${Date.now().toString(36)}-touch@example.com`, password: "Bot-" + crypto.randomBytes(9).toString("hex") });
  if (error) throw error;
  let browser;
  const errors = [];
  try {
    const { data: s } = await sb.from("sessions").insert({ user_id: data.user.id, name: "Prueba con el dedo" }).select().single();
    browser = await puppeteer.launch({ executablePath: (process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe"), headless: true, args: ["--no-first-run"] });
    const page = await browser.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) => d.accept());
    await browser.setCookie(...ck(data.session, new URL(BASE).hostname));
    await page.evaluateOnNewDocument(() => { try { localStorage.setItem("vrs:install-dismissed-at", String(Date.now())); } catch {} });
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    await page.goto(`${BASE}/sessions/${s.id}`, { waitUntil: "networkidle2", timeout: 90000 });

    // Tocar un botón por su texto o aria-label (evento táctil real en su centro).
    const tap = async (match) => {
      const box = await page.evaluate((src) => {
        const re = new RegExp(src);
        const el = [...document.querySelectorAll("button, a, [role=tab], [role=radio], label")].find(
          (b) => b.offsetParent !== null && (re.test(b.textContent.trim()) || re.test(b.getAttribute("aria-label") || "")),
        );
        if (!el) return null;
        el.scrollIntoView({ block: "center", behavior: "instant" });
        const r = el.getBoundingClientRect();
        // El dedo toca en la pantalla visible: Chrome puede dejar la vista desplazada tras escribir en la ficha.
        const vv = window.visualViewport;
        return { x: r.left + r.width / 2 - (vv?.offsetLeft ?? 0), y: r.top + r.height / 2 - (vv?.offsetTop ?? 0), disabled: el.disabled };
      }, match.source);
      if (!box) throw new Error("No encuentro " + match);
      await sleep(150);
      await page.touchscreen.tap(box.x, box.y);
      return box;
    };
    const lapsInDb = async () => ((await sb.from("laps").select("lap_number,lap_time_ms").eq("session_id", s.id).order("lap_number")).data ?? []);
    const waitFor = async (fn, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(400); } return false; };

    // Esperar a que React cargue: tocar Iniciar hasta que salga "Pausar"
    for (let t = 0; t < 20 && !(await page.evaluate(() => /Pausar/.test(document.body.innerText))); t++) { await tap(/^Iniciar$/).catch(() => {}); await sleep(500); }
    check("tocar Iniciar arranca el cronómetro", await page.evaluate(() => /Pausar/.test(document.body.innerText)));

    // Marcar una vuelta demasiado pronto → se ignora; luego una válida
    await tap(/^Vuelta$/);
    await sleep(600);
    check("una vuelta de menos de 5 s se ignora (doble toque)", (await lapsInDb()).length === 0);
    await sleep(5200);
    await tap(/^Vuelta$/);
    check("tocar Vuelta guarda la vuelta", await waitFor(async () => (await lapsInDb()).length === 1));

    // Pit In: se abre la ficha de boxes; un segundo toque seguido no duplica el evento
    await tap(/^Pit In$/);
    await sleep(500);
    const dialogOpen = () => page.evaluate(() => !!document.querySelector('[role=dialog][aria-label="Parada en boxes"]'));
    check("Pit In abre la ficha de parada", await dialogOpen());
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Pit In").click());
    await sleep(2500);
    const { data: evs } = await sb.from("events").select("id,event_type").eq("session_id", s.id);
    check("dos toques seguidos en Pit In registran uno solo", (evs ?? []).filter((e) => e.event_type === "Pit In").length === 1, `${(evs ?? []).length} eventos`);
    const pitIn = (evs ?? []).find((e) => e.event_type === "Pit In");

    // Cronómetro dentro de la ficha: se ve el tiempo en boxes, se puede pausar y marcar vuelta
    const pitTime = () => page.evaluate(() => { const c = document.querySelector('[role=dialog] [aria-label="Cronómetro"]'); return c ? c.innerText : null; });
    const t1 = await pitTime(); await sleep(1200); const t2 = await pitTime();
    check("la ficha lleva el cronómetro con el tiempo en boxes corriendo", t1 && t2 && t1 !== t2 && /En boxes/i.test(t2), (t2 || "").replace(/\s+/g, " "));
    const tapIn = async (re) => { const box = await page.evaluate((src) => { const el = [...document.querySelectorAll("[role=dialog] button")].find((b) => new RegExp(src).test(b.textContent.trim())); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, re.source); if (!box) throw new Error("no " + re); await page.touchscreen.tap(box.x, box.y); };
    await tapIn(/^Pausar$/); await sleep(500);
    check("Pausar desde la ficha (pide confirmar por estar en boxes)", /Reanudar/.test(await pitTime()));
    await tapIn(/^Reanudar$/); await sleep(5300);
    const lapsBefore = (await lapsInDb()).length;
    await tapIn(/^Vuelta$/);
    check("Vuelta desde la ficha guarda la vuelta", await waitFor(async () => (await lapsInDb()).length === lapsBefore + 1), `${lapsBefore} → ${(await lapsInDb()).length}`);
    check("y la ficha sigue abierta", await dialogOpen());

    // Rellenar con el dedo: comentario, presiones con Enter, daños, gasolina y ruedas
    const fits = await page.evaluate(() => { const f = document.querySelector('[role=dialog] form').getBoundingClientRect(); return f.left >= 0 && f.right <= innerWidth + 0.5 && f.top >= 0 && f.bottom <= innerHeight + 0.5; });
    check("la ficha cabe en la pantalla del iPhone", fits);
    const zoomInputs = await page.evaluate(() => [...document.querySelectorAll("[role=dialog] input, [role=dialog] textarea")].filter((i) => parseFloat(getComputedStyle(i).fontSize) < 16).length);
    check("ningún campo de la ficha hace zoom en iPhone", zoomInputs === 0, `${zoomInputs} campos`);
    await page.tap("#pit-comments");
    await page.keyboard.type("Subvira en la 3");
    await page.tap('input[aria-label="Front Left: temperatura exterior"]');
    for (const v of ["80", "82", "85", "0,9"]) { await page.keyboard.type(v); await page.keyboard.press("Enter"); }
    const focused = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
    check("Enter salta de casilla en casilla (FL → FR)", focused === "Front Right: temperatura interior", focused);
    await page.screenshot({ path: path.join(OUT, "touch-ficha.png") });
    await tap(/^Con daños$/);
    await sleep(200);
    await tap(/^\+ Alerón delantero$/);
    await page.tap("#pit-fuel");
    await page.keyboard.type("5,5");
    await tap(/^Sí$/);
    await sleep(200);
    await page.screenshot({ path: path.join(OUT, "touch-ficha-2.png") });
    await tap(/^Guardar y Pit Out$/);
    await sleep(2500);
    check("'Guardar y Pit Out' cierra la ficha", !(await dialogOpen()));
    const { data: evs2 } = await sb.from("events").select("event_type").eq("session_id", s.id);
    check("y registra el Pit Out", (evs2 ?? []).some((e) => e.event_type === "Pit Out"));
    const op = await page.evaluate(() => JSON.parse(localStorage.getItem("vrs:outbox:v1") || "[]").find((o) => o.kind === "pit"));
    const { data: dbPit, error: pitErr } = await sb.from("pit_stops").select("*").maybeSingle();
    const saved = dbPit ?? op;
    const ok = saved && (saved.driver_comments ?? saved.driverComments) === "Subvira en la 3" && Number(saved.fuel_added_l ?? saved.fuelAddedL) === 5.5 && (saved.tyres_changed ?? saved.tyresChanged) === true && saved.damage === true && /Alerón delantero/.test(saved.damage_notes ?? saved.damageNotes) && saved.tyres?.fl?.out === 80 && saved.tyres?.fl?.p === 0.9 && saved.tyres?.fr?.in === undefined;
    check(dbPit ? "la ficha llega a la base de datos completa" : "la ficha queda guardada en el móvil completa (tabla aún sin crear)", ok, pitErr ? pitErr.message.slice(0, 60) : JSON.stringify(saved?.tyres));
    if (!dbPit) console.log("     (la ficha no está en el servidor:", pitErr ? "la tabla no existe todavía" : "no ha llegado", ")");
    void pitIn;

    // Sin cobertura: marcar vuelta, sale "Pendiente"; al volver se sube sola
    const net = await page.createCDPSession();
    await net.send("Network.enable");
    const offline = async (on) => {
      try { await page.setOfflineMode(on); }
      catch { await net.send("Network.overrideNetworkState", { offline: on, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); }
    };
    await offline(true);
    await page.evaluate(() => window.dispatchEvent(new Event("offline")));
    await sleep(5200);
    await tap(/^Vuelta$/);
    await sleep(1200);
    const pendingShown = await page.evaluate(() => [...document.querySelectorAll("[title]")].some((e) => /pendiente de enviar/i.test(e.title)));
    check("sin cobertura la vuelta queda 'Pendiente' en el móvil", pendingShown);
    check("y todavía no está en el servidor", (await lapsInDb()).length === 2);
    await offline(false);
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    check("al volver la cobertura se sube sola", await waitFor(async () => (await lapsInDb()).length === 3, 25000));

    // Editar con el dedo: abrir diálogo, comprobar teclado numérico, borrar y deshacer
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await sleep(800);
    await tap(/^Editar vuelta 1$/);
    await sleep(600);
    const dlg = await page.evaluate(() => {
      const d = document.querySelector('[role=dialog]');
      if (!d) return null;
      const r = d.querySelector("form, .max-w-md")?.getBoundingClientRect() ?? d.getBoundingClientRect();
      return { inputMode: d.querySelector("input")?.inputMode, fits: r.left >= 0 && r.right <= innerWidth };
    });
    check("el diálogo de editar se abre y cabe en pantalla", dlg?.fits, JSON.stringify(dlg));
    check("el tiempo abre el teclado numérico", dlg?.inputMode === "decimal");
    await page.screenshot({ path: path.join(OUT, "touch-dialogo.png") });
    await tap(/^Borrar$/);
    await sleep(800);
    const undo = await page.evaluate(() => /Deshacer/.test(document.body.innerText));
    check("borrar desde el diálogo ofrece 'Deshacer'", undo);
    if (undo) await tap(/^Deshacer$/);
    await sleep(6500);
    check("deshacer conserva la vuelta", (await lapsInDb()).length === 3);

    // Modo manual con el formato del teclado del móvil
    await page.evaluate(() => window.scrollTo(0, 0));
    await tap(/^Pausar$/);
    await sleep(400);
    await tap(/^Manual$/);
    await sleep(500);
    await page.tap('input[aria-label^="Tiempo de la vuelta"]');
    await page.keyboard.type("1.23.456");
    await page.keyboard.press("Enter");
    check("manual: '1.23.456' + Enter guarda la vuelta", await waitFor(async () => (await lapsInDb()).some((l) => l.lap_time_ms === 83456)));

    // Girar el móvil
    await page.setViewport({ width: 844, height: 390, deviceScaleFactor: 3, isMobile: true, hasTouch: true, isLandscape: true });
    await sleep(800);
    await tap(/^Cronómetro$/);
    await sleep(500);
    const land = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - 844, h: document.documentElement.scrollHeight }));
    check("en horizontal no hay scroll lateral", land.over <= 1, JSON.stringify(land));
    await page.screenshot({ path: path.join(OUT, "touch-horizontal.png") });

    const relevant = errors.filter((e) => !/favicon|DevTools|Failed to fetch|NetworkError|ERR_INTERNET_DISCONNECTED|fetch failed/i.test(e));
    check("sin errores de JavaScript", relevant.length === 0, relevant.slice(0, 3).join(" || "));
  } finally {
    await browser?.close().catch(() => {});
    await sb.rpc("delete_own_account");
    console.log("usuario de prueba borrado");
    console.log(`RESUMEN: ${checks.filter(Boolean).length}/${checks.length} ok`);
  }
})().catch((e) => { console.error("ERROR", e.message); process.exit(1); });
