// Biblioteca de circuitos (Calafat general, crear, compartir por enlace, importar
// desde otra cuenta volviendo tras el login, seguridad) y vueltas de salida y de
// entrada con «¿Vuelve a salir?» en una sesión creada desde un circuito.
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
const PHONE = { width: 360, height: 780, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const CALAFAT = "00000000-0000-4000-8000-00000000ca1a";

(async () => {
  const pw = "Bot-" + crypto.randomBytes(9).toString("hex");
  const sb = createClient(U, K, { auth: { persistSession: false } });
  const sb2 = createClient(U, K, { auth: { persistSession: false } });
  const anon = createClient(U, K, { auth: { persistSession: false } });
  const { data } = await sb.auth.signUp({ email: `vrs-bot-${Date.now().toString(36)}-circ@example.com`, password: pw });
  const emailB = `vrs-bot-${Date.now().toString(36)}-antonio@example.com`;
  const { data: dataB } = await sb2.auth.signUp({ email: emailB, password: pw });
  const uid = data.user.id, uidB = dataB.user.id;
  let b;
  const errors = [];
  try {
    // Vueltas cortas para la prueba (mínimo 1 s).
    await sb.from("user_settings").upsert({ user_id: uid, min_lap_seconds: 1 });

    b = await puppeteer.launch({ executablePath: CHROME, headless: true });
    await b.setCookie(...ck(data.session, new URL(BASE).hostname));
    const p = await b.newPage();
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("dialog", (d) => d.accept());
    await p.evaluateOnNewDocument(() => { try { localStorage.setItem("vrs:install-dismissed-at", String(Date.now())); localStorage.setItem("vrs:timing-mode", "stopwatch"); } catch {} });
    await p.setViewport(PHONE);
    const body = () => p.evaluate(() => document.body.innerText);
    const overflow = () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const clickText = async (re, sel = "button, a") => {
      const ok = await p.evaluate((src, flags, sel) => { const r = new RegExp(src, flags); const el = [...document.querySelectorAll(sel)].find((x) => x.offsetParent && r.test((x.getAttribute("aria-label") || x.textContent).trim())); if (el) el.click(); return !!el; }, re.source, re.flags, sel);
      if (!ok) throw new Error("no encuentro " + re); await sleep(400);
    };
    const setField = async (name, value) => { const h = await p.$(`[name="${name}"]`); await h.click({ clickCount: 3 }); await p.keyboard.press("Backspace"); if (value) await h.type(value); };

    // ---- La biblioteca: Calafat general para todos
    await p.goto(`${BASE}/circuits`, { waitUntil: "networkidle2" });
    let t = await body();
    check("Circuitos está al lado de Sesiones en la cabecera", await p.evaluate(() => { const n = document.querySelector('nav[aria-label="Secciones"]'); return !!n && /Sesiones/.test(n.textContent) && /Circuitos/.test(n.textContent); }));
    check("Calafat sale como circuito general", /Circuit de Calafat/.test(t) && /General/.test(t), t.slice(0, 200));
    check("la lista no tiene scroll lateral en un móvil de 360 px", (await overflow()) <= 0, `${await overflow()}px`);
    await p.goto(`${BASE}/circuits/${CALAFAT}`, { waitUntil: "networkidle2" });
    t = await body();
    check("la ficha de Calafat tiene sus datos (3.250 m, horario, 16 curvas, 10 m)", /3\.250 m/.test(t) && /Horario/.test(t) && /16 \(9 a derechas, 7 a izquierdas\)/.test(t) && /10 m/.test(t), t.slice(0, 400));
    check("un general no se edita: se copia", /Copiar a mi biblioteca/.test(t) && !/Editar/.test(t));
    const gen = await sb.from("circuits").update({ name: "Hackeado" }).eq("id", CALAFAT).select();
    const genIns = await sb.from("circuits").insert({ name: "General falso", user_id: null });
    check("nadie puede cambiar un general ni crear uno", (gen.data ?? []).length === 0 && !!genIns.error, genIns.error?.message);

    // ---- Crear un circuito propio
    await p.goto(`${BASE}/circuits/new`, { waitUntil: "networkidle2" });
    await setField("name", "Kartódromo de prueba");
    await clickText(/^Una variante$/);
    await setField("layout_name", "Corto");
    await setField("length_m", "1200");
    await p.select('[name="direction"]', "counterclockwise");
    await p.select('[name="track_kind"]', "kart");
    await setField("corners_right", "5");
    await setField("corners_left", "4");
    await setField("width_m", "8,5");
    await setField("usual_pit_box", "7");
    await setField("sectors_count", "3");
    await setField("lap_record", "48.321");
    await setField("website", "ejemplo.com");
    check("el formulario no tiene scroll lateral", (await overflow()) <= 0);
    await clickText(/^Crear circuito$/);
    await p.waitForFunction(() => /^\/circuits\/[0-9a-f-]{36}$/.test(location.pathname), { timeout: 15000 });
    const myId = new URL(p.url()).pathname.split("/").pop();
    const mine = (await sb.from("circuits").select("*").eq("id", myId).single()).data;
    check("se guarda con todos los datos", mine && mine.user_id === uid && mine.is_variant && mine.layout_name === "Corto" && mine.length_m === 1200 && mine.direction === "counterclockwise" && Number(mine.width_m) === 8.5 && mine.usual_pit_box === "7" && mine.sectors_count === 3 && mine.lap_record_ms === 48321 && mine.website === "https://ejemplo.com", JSON.stringify(mine));
    t = await body();
    check("la ficha muestra 9 curvas, el récord y la variante", /9 \(5 a derechas, 4 a izquierdas\)/.test(t) && /48\.321/.test(t) && /Corto \(variante\)/.test(t));

    // ---- Compartir con un enlace
    await clickText(/^Compartir$/);
    let token = null;
    for (let i = 0; i < 20 && !token; i++) { token = (await sb.from("circuits").select("share_token").eq("id", myId).single()).data?.share_token; if (!token) await sleep(300); }
    check("Compartir crea el enlace", /^[A-Za-z0-9]{16}$/.test(token || ""), token);
    const linkBox = await p.waitForSelector('input[aria-label="Enlace del circuito"]', { timeout: 8000 }).catch(() => null);
    if (!linkBox) await p.screenshot({ path: path.join(__dirname, "out", "circuits-share.png"), fullPage: true });
    check("la ficha enseña el enlace completo", linkBox && (await linkBox.evaluate((x) => x.value)).endsWith(`/c/${token}`), linkBox ? "" : (await body()).slice(0, 300));
    const shared = (await anon.rpc("get_shared_circuit", { p_token: token })).data;
    check("el enlace da los datos sin dueño ni box habitual", shared && shared.name === "Kartódromo de prueba" && !("user_id" in shared) && !("usual_pit_box" in shared) && !("share_token" in shared), JSON.stringify(shared));
    check("con un enlace inventado no sale nada", !(await anon.rpc("get_shared_circuit", { p_token: "AAAAAAAAAAAAAAAA" })).data);
    const spy = await sb2.from("circuits").select("id").eq("id", myId);
    const spyUp = await sb2.from("circuits").update({ name: "Mío" }).eq("id", myId).select();
    check("otro usuario no ve ni cambia tu circuito por su id", (spy.data ?? []).length === 0 && (spyUp.data ?? []).length === 0);

    // ---- Antonio abre el enlace sin haber entrado, inicia sesión y lo añade
    const ctx = await b.createBrowserContext();
    const pa = await ctx.newPage();
    pa.on("pageerror", (e) => errors.push(e.message));
    await pa.setViewport(PHONE);
    await pa.goto(`${BASE}/c/${token}`, { waitUntil: "networkidle2" });
    let ta = await pa.evaluate(() => document.body.innerText);
    check("sin sesión, el enlace enseña el circuito y cómo añadirlo", /Kartódromo de prueba/.test(ta) && /Iniciar sesión y añadirlo/.test(ta));
    check("el enlace no se indexa en buscadores", await pa.evaluate(() => /noindex/.test(document.querySelector('meta[name="robots"]')?.content || "")));
    await pa.evaluate(() => [...document.querySelectorAll("a")].find((a) => /Iniciar sesión y añadirlo/.test(a.textContent)).click());
    await pa.waitForFunction(() => location.pathname === "/login", { timeout: 10000 });
    await pa.type('input[name="email"]', emailB);
    await pa.type('input[name="password"]', pw);
    await Promise.all([pa.waitForNavigation({ waitUntil: "networkidle2" }), pa.evaluate(() => document.querySelector('form button[type="submit"]').click())]);
    check("al entrar vuelve al circuito compartido", new URL(pa.url()).pathname === `/c/${token}`, pa.url());
    await pa.evaluate(() => [...document.querySelectorAll("button")].find((x) => /Añadir a mi biblioteca/.test(x.textContent)).click());
    await pa.waitForFunction(() => /^\/circuits\/[0-9a-f-]{36}$/.test(location.pathname), { timeout: 15000 });
    const copyId = new URL(pa.url()).pathname.split("/").pop();
    const copy = (await sb2.from("circuits").select("*").eq("id", copyId).single()).data;
    check("Antonio tiene su copia, con los datos pero sin tu box ni tu enlace", copy && copy.user_id === uidB && copy.length_m === 1200 && copy.lap_record_ms === 48321 && copy.usual_pit_box === null && copy.share_token === null, JSON.stringify(copy));
    await ctx.close();

    // ---- Dejar de compartir
    await clickText(/Dejar de compartir/);
    let gone = false;
    for (let i = 0; i < 20 && !gone; i++) { gone = !(await anon.rpc("get_shared_circuit", { p_token: token })).data; if (!gone) await sleep(300); }
    const r404 = await fetch(`${BASE}/c/${token}`);
    check("al dejar de compartir el enlace ya no abre nada", gone && r404.status === 404, `${r404.status}`);

    // ---- Nueva sesión desde el circuito: box y sectores propuestos
    await p.goto(`${BASE}/sessions/new?circuit=${myId}`, { waitUntil: "networkidle2" });
    check("el circuito viene elegido, con tu box y sus sectores", (await p.$eval('select[aria-label="Circuito de la biblioteca"]', (x) => x.value)) === myId && (await p.$eval('[name="pit_box"]', (x) => x.value)) === "7" && (await p.$eval('[name="sectors_count"]', (x) => x.value)) === "3");
    await setField("pit_box", "9");
    await setField("sectors_count", "0");
    await setField("name", "Test en el kartódromo");
    await clickText(/^Crear sesión$/);
    await p.waitForFunction(() => /^\/sessions\/[0-9a-f-]{36}$/.test(location.pathname), { timeout: 15000 });
    const sid = new URL(p.url()).pathname.split("/").pop();
    const sess = (await sb.from("sessions").select("*").eq("id", sid).single()).data;
    check("la sesión guarda el circuito, su nombre y el box del día", sess.circuit_id === myId && sess.circuit === "Kartódromo de prueba · Corto" && sess.pit_box === "9", JSON.stringify([sess.circuit_id, sess.circuit, sess.pit_box]));
    t = await body();
    check("la cabecera de la sesión enseña el circuito y el box", /Kartódromo de prueba · Corto/.test(t) && /Box 9/.test(t));
    const foreign = await sb.from("sessions").update({ circuit_id: copyId }).eq("id", sid).select();
    check("no se puede usar en tu sesión un circuito de otro", !!foreign.error, foreign.error?.message);

    // ---- Vueltas de salida y de entrada
    await clickText(/^Iniciar$/);
    await sleep(300);
    check("al iniciar se avisa de que es vuelta de salida", /Vuelta de salida/.test(await body()));
    await sleep(1500); await clickText(/^Vuelta$/);
    await sleep(1500); await clickText(/^Vuelta$/);
    await sleep(1500); await clickText(/^Pit In$/);
    await sleep(500);
    check("Pit In abre la ficha con «¿Vuelve a salir?»", /¿Vuelve a salir\?/i.test(await body()));
    await clickText(/^No, se queda$/);
    await p.evaluate(() => [...document.querySelectorAll("[role=dialog] button")].find((x) => x.textContent.trim() === "Guardar").click());
    await sleep(800);
    const runLabel = await p.evaluate(() => [...document.querySelectorAll("button")].map((x) => x.textContent.trim()).find((x) => /^(Pausar|Reanudar|Iniciar)$/.test(x)));
    check("se queda en boxes: el crono se para", runLabel !== "Pausar", runLabel);
    await sleep(800);
    await clickText(/^(Reanudar|Iniciar)$/);
    await sleep(1500); await clickText(/^Vuelta$/);
    await sleep(1500); await clickText(/^Vuelta$/);
    let laps = [];
    for (let i = 0; i < 25; i++) { laps = (await sb.from("laps").select("lap_number, lap_kind").eq("session_id", sid).order("lap_number")).data ?? []; if (laps.length >= 5) break; await sleep(400); }
    check("tipos: salida, lanzada, entrada, salida, lanzada", laps.map((l) => l.lap_kind).join() === "out,normal,in,out,normal", JSON.stringify(laps));
    const evs = (await sb.from("events").select("event_type, lap_number").eq("session_id", sid).order("elapsed_ms")).data ?? [];
    check("Pit In en la vuelta de entrada y Pit Out al volver a salir", evs.map((e) => e.event_type).join() === "Pit In,Pit Out" && evs[0].lap_number === 3, JSON.stringify(evs));
    let stop = null;
    for (let i = 0; i < 15 && !stop; i++) { stop = (await sb.from("pit_stops").select("rejoins").eq("session_id", sid).maybeSingle()).data; if (!stop) await sleep(400); }
    check("la ficha guarda que no volvió a salir", stop?.rejoins === false, JSON.stringify(stop));
    t = await body();
    check("la tabla marca las vueltas Out e In", /\bOut\b/.test(t) && /\bIn\b/.test(t));

    check("sin errores de JavaScript", errors.length === 0, errors.join(" | "));
  } catch (e) {
    console.log("ERROR", e.message);
  } finally {
    await b?.close().catch(() => {});
    const d = await sb.rpc("delete_own_account");
    const d2 = await sb2.rpc("delete_own_account");
    console.log(`RESUMEN: ${checks.filter(Boolean).length}/${checks.length} ok · ${d.error || d2.error ? "ERROR al borrar" : "usuarios de prueba borrados"}`);
  }
})();
