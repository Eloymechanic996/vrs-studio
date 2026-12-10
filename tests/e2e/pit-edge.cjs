// Casos raros de la ficha de boxes y su análisis.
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
const OUT = path.join(__dirname, "out");
const waitFor = async (fn, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(500); } return false; };

(async () => {
  const sb = createClient(U, K, { auth: { persistSession: false } });
  const { data } = await sb.auth.signUp({ email: `vrs-bot-${Date.now().toString(36)}-edge@example.com`, password: "Bot-" + crypto.randomBytes(9).toString("hex") });
  let b; const errors = [];
  try {
    const { data: s } = await sb.from("sessions").insert({ user_id: data.user.id, name: "Casos raros" }).select().single();
    b = await puppeteer.launch({ executablePath: (process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe"), headless: true });
    await b.setCookie(...ck(data.session, new URL(BASE).hostname));
    const p = await b.newPage();
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("dialog", (d) => d.accept());
    await p.evaluateOnNewDocument(() => { try { localStorage.setItem("vrs:install-dismissed-at", String(Date.now())); } catch {} });
    await p.setViewport({ width: 360, height: 740, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const url = `${BASE}/sessions/${s.id}`;
    await p.goto(url, { waitUntil: "networkidle2" });
    const click = (txt) => p.evaluate((t) => { const root = document.querySelector("[role=dialog]") ?? document; const el = [...root.querySelectorAll("button,[role=tab]")].find((x) => x.offsetParent && x.textContent.trim() === t); if (!el) throw new Error("no " + t); el.click(); }, txt);
    const dlg = () => p.evaluate(() => !!document.querySelector('[role=dialog][aria-label="Parada en boxes"]'));
    const events = async () => (await sb.from("events").select("id,event_type").eq("session_id", s.id)).data ?? [];
    const pits = async () => (await sb.from("pit_stops").select("*").eq("session_id", s.id)).data ?? [];
    const queue = () => p.evaluate(() => JSON.parse(localStorage.getItem("vrs:outbox:v1") || "[]"));

    // A. Borrador: escribir, tocar fuera, recargar la página y volver a abrir desde Eventos
    await sleep(800);
    await click("Iniciar"); await sleep(300);
    await click("Pit In"); await sleep(600);
    check("A1 Pit In abre la ficha (cronómetro en marcha)", await dlg());
    await p.type("#pit-comments", "Vibra el volante");
    await p.type('input[aria-label="Rear Right: presión"]', "0,8");
    await p.mouse.click(5, 5); // toque fuera del recuadro (en el móvil la ficha ocupa casi todo)
    await sleep(300);
    const closedByBackdrop = !(await dlg());
    if (!closedByBackdrop) await p.keyboard.press("Escape");
    await sleep(300);
    check("A2 se cierra sin guardar (toque fuera o Esc)", !(await dlg()));
    await p.reload({ waitUntil: "networkidle2" }); await sleep(800);
    await click("Eventos"); await sleep(600);
    await p.evaluate(() => document.querySelector('button[aria-label^="Ficha de la parada"]').click()); await sleep(500);
    const restored = await p.evaluate(() => ({ note: /Borrador recuperado/.test(document.querySelector("[role=dialog]").innerText), c: document.querySelector("#pit-comments").value, pr: document.querySelector('input[aria-label="Rear Right: presión"]').value }));
    check("A3 tras recargar, el borrador vuelve con lo escrito", restored.note && restored.c === "Vibra el volante" && restored.pr === "0,8", JSON.stringify(restored));
    await click("Descartar borrador"); await sleep(200);
    check("A4 'Descartar borrador' deja la ficha vacía", await p.evaluate(() => document.querySelector("#pit-comments").value === "" && !/Borrador recuperado/.test(document.querySelector("[role=dialog]").innerText)));
    await p.type("#pit-comments", "Vibra el volante");
    // F. Dato no válido: no guarda y explica qué revisar
    await p.type('input[aria-label="Front Left: temperatura interior"]', "abc");
    await click("Guardar"); await sleep(300);
    const err = await p.evaluate(() => document.querySelector("[role=dialog]").innerText.match(/Revisa[^\n]*/)?.[0]);
    check("F1 un dato no válido no se guarda y dice cuál revisar", (await dlg()) && /FL \(Front Left\)/.test(err || ""), err);
    await p.click('input[aria-label="Front Left: temperatura interior"]', { clickCount: 3 }); await p.keyboard.press("Backspace");
    await p.type('input[aria-label="Front Left: temperatura interior"]', "88,5");
    await click("Guardar"); await sleep(300);
    check("F2 corregido, se guarda y se cierra", !(await dlg()));
    check("F3 llega a la base de datos con decimales", await waitFor(async () => (await pits()).some((x) => x.driver_comments === "Vibra el volante" && x.tyres?.fl?.in === 88.5)));
    check("F4 al guardar, el borrador se borra", await p.evaluate(() => !Object.keys(localStorage).some((k) => k.startsWith("vrs:pit-draft:"))));
    // E. Reabrir muestra lo guardado con coma
    await p.reload({ waitUntil: "networkidle2" }); await sleep(800);
    await click("Eventos"); await sleep(500);
    await p.evaluate(() => document.querySelector('button[aria-label^="Ficha de la parada"]').click()); await sleep(500);
    const reopened = await p.evaluate(() => ({ v: document.querySelector('input[aria-label="Front Left: temperatura interior"]').value, note: /Borrador/.test(document.querySelector("[role=dialog]").innerText) }));
    check("E1 al reabrir muestra lo guardado (88,5) y sin aviso de borrador", reopened.v === "88,5" && !reopened.note, JSON.stringify(reopened));
    await p.keyboard.press("Escape"); await sleep(300);

    // H. Coche que acaba en boxes: sin "antes del stint" inexistente
    for (let k = 0; k < 3; k++) await sb.rpc("record_lap", { p_id: crypto.randomUUID(), p_session_id: s.id, p_lap_time_ms: 61000, p_total_time_ms: 61000 * (k + 1) });
    await p.reload({ waitUntil: "networkidle2" }); await sleep(800);
    await click("Stints"); await sleep(600);
    const stx = await p.evaluate(() => document.body.innerText);
    check("H1 parada sin salida: no inventa un stint", /sin salida de boxes/.test(stx) && !/antes del stint #2/.test(stx));
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check("G1 Stints sin scroll lateral en Android de 360 px", over <= 1, String(over));

    // B. Sin cobertura: Pit In + ficha + Pit Out, recarga sin red no pierde nada, al volver se sube todo
    await click("Tiempos"); await sleep(400);
    await click("Pit Out"); await sleep(1500);
    const net = await p.createCDPSession(); await net.send("Network.enable");
    const offline = async (on) => { try { await p.setOfflineMode(on); } catch { await net.send("Network.overrideNetworkState", { offline: on, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); } };
    await offline(true); await p.evaluate(() => window.dispatchEvent(new Event("offline")));
    await click("Pit In"); await sleep(500);
    await p.type("#pit-fuel", "6");
    await click("Guardar y Pit Out"); await sleep(800);
    const q1 = await queue();
    check("B1 sin red: Pit In, ficha y Pit Out quedan en el móvil", q1.filter((o) => !o.synced && o.kind !== "lap").map((o) => o.kind).slice(-3).join() === "event,pit,event", q1.filter((o) => !o.synced).map((o) => o.kind).join(","));
    await offline(false); await p.evaluate(() => window.dispatchEvent(new Event("online")));
    check("B2 al volver la red se sube todo, en orden", await waitFor(async () => (await pits()).some((x) => Number(x.fuel_added_l) === 6)));
    // El Pit Out va detrás de la ficha en la cola: se espera a que llegue también.
    const twoAndTwo = (evs) => evs.filter((e) => e.event_type === "Pit In").length === 2 && evs.filter((e) => e.event_type === "Pit Out").length === 2;
    check("B3 eventos: 2 Pit In y 2 Pit Out", await waitFor(async () => twoAndTwo(await events()), 15000));

    // C. Borrar un Pit In con su ficha: se va la ficha y no queda nada "Enviando"
    await click("Eventos"); await sleep(600);
    const delBtns = await p.evaluate(() => document.querySelectorAll('button[aria-label="Borrar evento"]').length);
    await p.evaluate(() => [...document.querySelectorAll("tr")].find((tr) => /Pit In/.test(tr.innerText) && /6 L/.test(tr.innerText)).querySelector('button[aria-label="Borrar evento"]').click());
    const c1 = await waitFor(async () => (await pits()).length === 1, 15000);
    if (!c1) console.log("     detalle:", JSON.stringify((await events()).map((e) => [e.event_type, e.lap_number])), JSON.stringify((await pits()).map((x) => [x.event_id, x.fuel_added_l])), await p.evaluate(() => [...document.querySelectorAll("tr")].map((tr) => tr.innerText.replace(/\s+/g, " ").slice(0, 120)).join(" || ")), await p.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem("vrs:outbox:v1") || "[]").filter((o) => !o.synced).map((o) => [o.kind, o.error]))));
    check("C1 borrar el Pit In con ficha", c1, `${delBtns} botones`);
    const badge = await p.evaluate(() => /Enviando|Sin conexión/.test(document.querySelector("header").innerText));
    check("C2 no se queda nada 'Enviando'", !badge);

    // C3. Ficha que falla porque su Pit In ya no existe → se descarta sola
    await p.evaluate((sid) => { const q = JSON.parse(localStorage.getItem("vrs:outbox:v1") || "[]"); q.push({ kind: "pit", id: crypto.randomUUID(), sessionId: sid, createdAt: new Date().toISOString(), eventId: crypto.randomUUID(), driverComments: "huérfana", tyres: {}, pressureUnit: "bar", damage: false, damageNotes: null, fuelAddedL: null, tyresChanged: false }); localStorage.setItem("vrs:outbox:v1", JSON.stringify(q)); }, s.id);
    await p.reload({ waitUntil: "networkidle2" });
    const gone = await waitFor(async () => !(await queue()).some((o) => o.driverComments === "huérfana"), 20000);
    check("C3 una ficha de un Pit In borrado no se queda atascada", gone);

    // D. Borrar la cuenta con fichas
    check("sin errores de JavaScript", errors.length === 0, errors.join(" | ").slice(0, 200));
    await p.screenshot({ path: path.join(OUT, "edge-final.png") });
  } finally {
    await b?.close().catch(() => {});
    const { error } = await sb.rpc("delete_own_account");
    check("D1 borrar la cuenta con fichas de boxes funciona", !error, error?.message);
    console.log(`RESUMEN: ${checks.filter(Boolean).length}/${checks.length} ok`);
  }
})().catch((e) => { console.error("ERROR", e.message); process.exit(1); });
