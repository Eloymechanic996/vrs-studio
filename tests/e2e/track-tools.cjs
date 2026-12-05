// Herramientas de pista: deshacer vuelta, candado de la vista compacta, copiar
// presiones de la parada anterior, presión objetivo, consumo de gasolina,
// comparar fichas entre sesiones y compartir el resumen.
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
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const LAND = { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true };

(async () => {
  const sb = createClient(U, K, { auth: { persistSession: false } });
  const { data } = await sb.auth.signUp({ email: `vrs-bot-${Date.now().toString(36)}-tools@example.com`, password: "Bot-" + crypto.randomBytes(9).toString("hex") });
  const uid = data.user.id;
  let b;
  const errors = [];
  try {
    const { data: s1 } = await sb.from("sessions").insert({ user_id: uid, name: "Deshacer" }).select().single();
    const { data: s2 } = await sb.from("sessions").insert({ user_id: uid, name: "Boxes", circuit: "Zuera" }).select().single();
    // Sesión con 22 vueltas y dos paradas: la 1.ª en la vuelta 11 (5 L, presiones), la 2.ª en la 21 (5,4 L).
    for (let n = 1; n <= 22; n++) {
      const r = await sb.rpc("record_lap", { p_id: crypto.randomUUID(), p_session_id: s2.id, p_lap_time_ms: 60000 + n * 10, p_total_time_ms: n * 60000 });
      if (r.error) throw new Error("record_lap: " + r.error.message);
    }
    const e1 = crypto.randomUUID(), e2 = crypto.randomUUID();
    await sb.from("events").insert([
      { id: e1, session_id: s2.id, event_type: "Pit In", lap_number: 11, elapsed_ms: 600000 },
      { id: e2, session_id: s2.id, event_type: "Pit In", lap_number: 21, elapsed_ms: 1200000 },
    ]);
    const pr = await sb.from("pit_stops").insert([
      { event_id: e1, session_id: s2.id, fuel_added_l: 5, pressure_unit: "bar", tyres: { fl: { p: 0.9, in: 90, mid: 86, out: 82 }, fr: { p: 0.95 } } },
      { event_id: e2, session_id: s2.id, fuel_added_l: 5.4, pressure_unit: "bar", tyres: {} },
    ]);
    if (pr.error) throw new Error("pit_stops: " + pr.error.message);
    // El coche sale con el «Juego A»: su objetivo es el que se compara en la ficha.
    const tset = await sb.from("tyre_sets").insert({ session_id: s2.id, name: "Juego A", is_start: true }).select().single();
    if (tset.error) throw new Error("tyre_sets: " + tset.error.message);

    b = await puppeteer.launch({ executablePath: CHROME, headless: true });
    await b.setCookie(...ck(data.session, new URL(BASE).hostname));
    const open = async (vp, url) => {
      const p = await b.newPage();
      p.on("pageerror", (e) => errors.push(e.message));
      await p.evaluateOnNewDocument(() => {
        try { localStorage.setItem("vrs:install-dismissed-at", String(Date.now())); localStorage.setItem("vrs:timing-mode", "stopwatch"); localStorage.setItem("vrs:clock-style", "classic"); } catch {}
        window.__shared = null;
        Object.defineProperty(navigator, "share", { configurable: true, value: async (d) => { window.__shared = d; } });
      });
      await p.setViewport(vp);
      await p.goto(`${BASE}${url}`, { waitUntil: "networkidle2" });
      await sleep(500);
      return p;
    };
    const btn = (p, re) => p.evaluateHandle((src) => [...document.querySelectorAll("button")].find((x) => (new RegExp(src).test(x.textContent.trim()) || new RegExp(src).test(x.getAttribute("aria-label") || "")) && x.offsetParent), re.source).then((h) => h.asElement());
    const tap = async (p, re) => { const h = await btn(p, re); if (!h) throw new Error("no encuentro " + re); await h.tap(); await sleep(350); };
    const lapsIn = async (sid) => (await sb.from("laps").select("id").eq("session_id", sid)).data?.length ?? -1;
    const bodyText = (p) => p.evaluate(() => document.body.innerText);

    // ---- M-181 Deshacer la última vuelta
    let p = await open(PHONE, `/sessions/${s1.id}`);
    await tap(p, /^Iniciar$/); await sleep(5600);
    await tap(p, /^\+?\s*Vuelta$/);
    const toastText = await p.evaluate(() => [...document.querySelectorAll("[aria-live=polite] > div")].map((d) => d.innerText).join(" | "));
    check("al marcar sale el aviso con la vuelta y Deshacer", /Vuelta 1 · 00:0[5-9]\.\d{3}/.test(toastText) && /Deshacer/.test(toastText), toastText.replace(/\n/g, " "));
    let n = 0; for (let i = 0; i < 20 && n !== 1; i++) { await sleep(400); n = await lapsIn(s1.id); }
    check("la vuelta llega a guardarse", n === 1, `${n}`);
    await tap(p, /^Deshacer$/); await sleep(1500);
    n = await lapsIn(s1.id);
    check("Deshacer la borra (también del servidor)", n === 0, `${n} vuelta(s)`);
    const lapTime = await p.evaluate(() => document.querySelector('[data-t="main"]')?.textContent);
    check("y la vuelta en curso sigue contando desde la salida", /^00:0[6-9]|^00:1/.test(lapTime || ""), lapTime);
    await sleep(300); await tap(p, /^\+?\s*Vuelta$/); await sleep(300);
    await tap(p, /^Deshacer$/);
    n = 0; await sleep(1500); n = await lapsIn(s1.id);
    check("Deshacer antes de que salga hacia el servidor también vale", n === 0, `${n}`);
    await p.close();

    // ---- M-182 Candado en la vista compacta
    p = await open(LAND, `/sessions/${s1.id}`);
    await tap(p, /Bloquear la pantalla/);
    const st = await p.evaluate(() => {
      const f = (re) => [...document.querySelectorAll("button")].find((x) => re.test(x.textContent.trim()) && x.offsetParent);
      return { run: f(/^(Pausar|Reanudar|Iniciar)$/)?.disabled, pit: f(/^Pit In$/)?.disabled, lap: f(/^\+?\s*Vuelta$/)?.disabled, full: !!f(/Vista completa/) };
    });
    check("con candado: Pausar y Pit In bloqueados, Vuelta no", st.run === true && st.pit === true && st.lap === false && !st.full, JSON.stringify(st));
    const lock = await btn(p, /Pantalla bloqueada/);
    const box = await lock.boundingBox();
    await p.touchscreen.touchStart(box.x + box.width / 2, box.y + box.height / 2); await sleep(150); await p.touchscreen.touchEnd(); await sleep(300);
    check("un toque corto no desbloquea", !!(await btn(p, /Pantalla bloqueada/)));
    await p.touchscreen.touchStart(box.x + box.width / 2, box.y + box.height / 2); await sleep(1100); await p.touchscreen.touchEnd(); await sleep(400);
    const after = await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => /^Pit In$/.test(x.textContent.trim()) && x.offsetParent)?.disabled);
    check("mantener pulsado desbloquea", !(await btn(p, /Pantalla bloqueada/)) && after === false);
    await p.screenshot({ path: path.join(__dirname, "out", "tools-lock.png") });
    await p.close();

    // ---- M-186 / M-185 Ficha: copiar presiones y objetivo
    p = await open(PHONE, `/sessions/${s2.id}`);
    await tap(p, /^Eventos$/); await sleep(500);
    await tap(p, /Ficha de la parada \(vuelta 21\)/); await sleep(400);
    check("la ficha ofrece copiar las presiones de la anterior", !!(await btn(p, /Copiar presiones de la parada anterior/)));
    await tap(p, /Copiar presiones de la parada anterior/);
    const copied = await p.evaluate(() => ["Front Left", "Front Right", "Rear Left"].map((w) => document.querySelector(`input[aria-label="${w}: presión"]`)?.value));
    check("copia FL 0,9 y FR 0,95 (RL sigue vacía)", copied[0] === "0,9" && copied[1] === "0,95" && copied[2] === "", JSON.stringify(copied));
    const target = await p.$('input[aria-label^="Presión objetivo"]');
    await target.type("0,95"); await sleep(300);
    const readings = await bodyText(p);
    check("FL dice cuánto subir en frío", /0,05 bar por debajo: sube unos 0,05 bar en frío/.test(readings));
    check("FR sale en objetivo", /En objetivo/.test(readings));
    await p.screenshot({ path: path.join(__dirname, "out", "tools-target.png") });
    await p.evaluate(() => [...document.querySelectorAll("[role=dialog] button")].find((x) => x.textContent.trim() === "Guardar").click());
    let saved = null;
    for (let i = 0; i < 20; i++) { await sleep(500); const r = await sb.from("tyre_sets").select("*").eq("id", tset.data.id).single(); saved = r.data; if (saved?.target_pressure !== null) break; }
    const ps = await sb.from("pit_stops").select("tyres").eq("event_id", e2).single();
    check("la ficha se guarda con las presiones copiadas", ps.data?.tyres?.fl?.p === 0.9, JSON.stringify(ps.data?.tyres));
    check("el objetivo queda guardado en el juego montado", Number(saved?.target_pressure) === 0.95 && saved?.target_pressure_unit === "bar", `${saved?.target_pressure} ${saved?.target_pressure_unit}`);

    // ---- M-184 Consumo en Stints
    await p.goto(`${BASE}/sessions/${s2.id}`, { waitUntil: "networkidle2" }); await sleep(400);
    await tap(p, /^Stints$/); await sleep(500);
    const stints = await bodyText(p);
    check("Stints: consumo 0,52 L/vuelta y vueltas por carga", /0,52 L\/vuelta/.test(stints) && /5,4 L dan para ~10 vueltas/.test(stints), (stints.match(/Consumo[^\n]*\n[^\n]*\n[^\n]*/) || [""])[0].replace(/\n/g, " | "));

    // ---- M-189 Compartir
    await tap(p, /Compartir resumen/); await sleep(400);
    const shared = await p.evaluate(() => window.__shared?.text || "");
    check("Compartir manda el resumen", /^🏁 Boxes · Zuera · /.test(shared) && /22 vueltas · mejor 01:00\.010 \(V1\)/.test(shared) && /2 paradas · 10,4 L/.test(shared), shared.replace(/\n/g, " | "));
    await p.close();

    // ---- M-188 Comparar
    p = await open({ width: 1280, height: 900 }, `/compare?a=${s2.id}&b=${s1.id}`);
    const cmp = await bodyText(p);
    check("Comparar enseña la tarjeta Boxes con las medias por rueda", /Boxes/.test(cmp) && /86 \/ 0,9/.test(cmp) && /0,52 L\/vuelta/.test(cmp), (cmp.match(/Boxes[\s\S]{0,300}/) || [""])[0].replace(/\n/g, " | ").slice(0, 250));
    await p.screenshot({ path: path.join(__dirname, "out", "tools-compare.png"), fullPage: true });
    const pm = await open(PHONE, `/compare?a=${s2.id}&b=${s1.id}`);
    check("en el móvil no hay scroll lateral", (await pm.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
    await pm.close(); await p.close();

    check("sin errores de JavaScript", errors.length === 0, errors.join(" | "));
  } catch (e) {
    console.log("ERROR", e.message);
  } finally {
    await b?.close().catch(() => {});
    const d = await sb.rpc("delete_own_account");
    console.log(`RESUMEN: ${checks.filter(Boolean).length}/${checks.length} ok · ${d.error ? "ERROR " + d.error.message : "usuario borrado"}`);
  }
})();
