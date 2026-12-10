// Juegos de ruedas («stints» que se montan): crear, elegir el de salida, montarlos
// en boxes (y volver a montar uno usado), objetivo por juego y sin cobertura.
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
  const { data } = await sb.auth.signUp({ email: `vrs-bot-${Date.now().toString(36)}-tyres@example.com`, password: "Bot-" + crypto.randomBytes(9).toString("hex") });
  const uid = data.user.id;
  let b;
  const errors = [];
  try {
    // 15 vueltas de 60 s y dos paradas completas: en la vuelta 5 y en la 10.
    const { data: s } = await sb.from("sessions").insert({ user_id: uid, name: "Ruedas" }).select().single();
    for (let n = 1; n <= 15; n++) {
      const r = await sb.rpc("record_lap", { p_id: crypto.randomUUID(), p_session_id: s.id, p_lap_time_ms: 60000 + n * 10, p_total_time_ms: n * 60000 + (n > 5 ? 30000 : 0) + (n > 10 ? 30000 : 0) });
      if (r.error) throw new Error("record_lap: " + r.error.message);
    }
    const e1 = crypto.randomUUID(), e2 = crypto.randomUUID();
    const ev = await sb.from("events").insert([
      { id: e1, session_id: s.id, event_type: "Pit In", lap_number: 6, elapsed_ms: 301000 },
      { id: crypto.randomUUID(), session_id: s.id, event_type: "Pit Out", lap_number: 6, elapsed_ms: 330000 },
      { id: e2, session_id: s.id, event_type: "Pit In", lap_number: 11, elapsed_ms: 631000 },
      { id: crypto.randomUUID(), session_id: s.id, event_type: "Pit Out", lap_number: 11, elapsed_ms: 660000 },
    ]);
    if (ev.error) throw new Error("events: " + ev.error.message);

    b = await puppeteer.launch({ executablePath: CHROME, headless: true });
    await b.setCookie(...ck(data.session, new URL(BASE).hostname));
    const p = await b.newPage();
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("dialog", (d) => d.accept());
    await p.evaluateOnNewDocument(() => { try { localStorage.setItem("vrs:install-dismissed-at", String(Date.now())); } catch {} });
    await p.setViewport(PHONE);
    await p.goto(`${BASE}/sessions/${s.id}`, { waitUntil: "networkidle2" }); await sleep(500);

    const btn = async (re) => { for (const h of await p.$$("button")) { const t = await h.evaluate((x) => (x.offsetParent ? (x.getAttribute("aria-label") || x.textContent).trim() : "")); if (re.test(t)) return h; } return null; };
    // Se toca en la pantalla visible: Chrome puede dejar la vista desplazada tras escribir en la ficha.
    const tap = async (re) => { const h = await btn(re); if (!h) throw new Error("no encuentro " + re); const pt = await h.evaluate((x) => { x.scrollIntoView({ block: "center", behavior: "instant" }); const r = x.getBoundingClientRect(); const vv = window.visualViewport; return { x: r.left + r.width / 2 - (vv?.offsetLeft ?? 0), y: r.top + r.height / 2 - (vv?.offsetTop ?? 0) }; }); await p.touchscreen.tap(pt.x, pt.y); await sleep(350); };
    const body = () => p.evaluate(() => document.body.innerText);
    const sets = async () => (await sb.from("tyre_sets").select("*").eq("session_id", s.id).order("created_at")).data ?? [];
    const waitSets = async (ok) => { let v = []; for (let i = 0; i < 20; i++) { v = await sets(); if (ok(v)) break; await sleep(400); } return v; };
    const typeIn = async (sel, text) => { const h = await p.$(sel); await h.evaluate((x) => { x.focus(); x.select(); }); await p.keyboard.press("Backspace"); await h.type(text); };
    const saveDialog = () => p.evaluate(() => [...document.querySelectorAll("[role=dialog] button")].find((x) => x.textContent.trim() === "Guardar").click());

    // ---- Crear juegos en Stints
    await tap(/^Stints$/); await sleep(400);
    check("sin juegos, Stints lo explica", /Aún no hay juegos/.test(await body()));
    await tap(/^Nuevo juego$/);
    check("el nombre se propone solo («Juego 1»)", (await p.$eval('input[aria-label="Nombre del juego"]', (x) => x.value)) === "Juego 1");
    await typeIn('input[aria-label="Nombre del juego"]', "Nuevas");
    await typeIn('input[aria-label^="Presión objetivo en caliente"]', "0,95");
    await tap(/^Crear juego$/);
    let v = await waitSets((x) => x.length === 1);
    check("se crea «Nuevas» con 0,95 bar y es el de salida (el primero)", v[0]?.name === "Nuevas" && Number(v[0]?.target_pressure) === 0.95 && v[0]?.target_pressure_unit === "bar" && v[0]?.is_start === true, JSON.stringify(v[0]));
    await tap(/^Nuevo juego$/);
    await typeIn('input[aria-label="Nombre del juego"]', "Usadas");
    await typeIn('input[aria-label^="Presión objetivo en caliente"]', "0,9");
    await tap(/^Crear juego$/);
    v = await waitSets((x) => x.length === 2);
    const nuevas = v.find((x) => x.name === "Nuevas"), usadas = v.find((x) => x.name === "Usadas");
    check("se crea «Usadas» sin ser de salida", usadas && usadas.is_start === false && Number(usadas.target_pressure) === 0.9);
    await p.select('select[aria-label="Juego de salida"]', usadas.id);
    v = await waitSets((x) => x.find((t) => t.name === "Usadas")?.is_start);
    check("cambiar el de salida deja solo uno marcado", v.filter((t) => t.is_start).map((t) => t.name).join() === "Usadas", JSON.stringify(v.map((t) => [t.name, t.is_start])));
    await p.select('select[aria-label="Juego de salida"]', nuevas.id);
    v = await waitSets((x) => x.find((t) => t.name === "Nuevas")?.is_start);
    check("y se puede volver al anterior", v.filter((t) => t.is_start).map((t) => t.name).join() === "Nuevas");

    // ---- 1.ª parada: rodaba con Nuevas, monta Usadas
    await tap(/^Eventos$/); await sleep(400);
    await tap(/Ficha de la parada \(vuelta 6\)/); await sleep(400);
    const running = await p.$eval('select[aria-label^="Juego de ruedas con el que rodaba"]', (x) => x.options[x.selectedIndex].text);
    check("1.ª parada: rodaba con el juego de salida (Nuevas)", running === "Nuevas", running);
    await p.type('input[aria-label="Front Left: presión"]', "1"); await sleep(200);
    check("compara con el objetivo de Nuevas (0,95)", /0,05 bar por encima: baja unos 0,05 bar en frío/.test(await body()));
    await tap(/^Sí$/);
    const opts = await p.$$eval('select[aria-label="Juego de ruedas que se monta"] option', (o) => o.map((x) => x.textContent));
    check("al cambiar ruedas pregunta qué juego se monta", opts.some((t) => /Usadas · 0,9 bar/.test(t)) && opts.some((t) => /Juego nuevo/.test(t)), JSON.stringify(opts));
    await saveDialog(); await sleep(400);
    check("sin elegir juego no deja guardar", /Elige qué juego de ruedas montas/.test(await body()));
    await p.select('select[aria-label="Juego de ruedas que se monta"]', usadas.id);
    await saveDialog();
    let pit = null; for (let i = 0; i < 20; i++) { await sleep(400); pit = (await sb.from("pit_stops").select("*").eq("event_id", e1).maybeSingle()).data; if (pit) break; }
    check("la ficha guarda que se monta Usadas", pit?.tyres_changed === true && pit?.tyre_set_id === usadas.id, JSON.stringify(pit && { c: pit.tyres_changed, t: pit.tyre_set_id }));

    // ---- 2.ª parada: rodaba con Usadas, vuelve a montar Nuevas
    await tap(/Ficha de la parada \(vuelta 11\)/); await sleep(400);
    const txt = await body();
    check("2.ª parada: rodaba con Usadas (sin poder cambiarlo aquí)", /Rodaba con\s*Usadas/i.test(txt) && !(await p.$('select[aria-label^="Juego de ruedas con el que rodaba"]')), (txt.match(/Rodaba con[^\n]*\n[^\n]*/i) || [""])[0]);
    await typeIn('input[aria-label^="Presión objetivo en caliente de Usadas"]', "0,92");
    await tap(/^Sí$/);
    await p.select('select[aria-label="Juego de ruedas que se monta"]', nuevas.id);
    await saveDialog();
    for (let i = 0; i < 20; i++) { await sleep(400); pit = (await sb.from("pit_stops").select("*").eq("event_id", e2).maybeSingle()).data; if (pit) break; }
    check("se puede volver a montar un juego ya usado (Nuevas)", pit?.tyre_set_id === nuevas.id);
    v = await waitSets((x) => Number(x.find((t) => t.name === "Usadas")?.target_pressure) === 0.92);
    check("cambiar el objetivo en la ficha lo cambia en el juego (Usadas 0,92)", Number(v.find((t) => t.name === "Usadas")?.target_pressure) === 0.92);
    check("el resumen del evento dice qué se monta", /Monta Usadas/.test(await body()) && /Monta Nuevas/.test(await body()));

    // ---- Stints: cada stint con su juego
    await p.reload({ waitUntil: "networkidle2" }); await sleep(500);
    await tap(/^Stints$/); await sleep(500);
    const st = await p.evaluate(() => [...document.querySelectorAll("div")].filter((d) => /^Stint #\d/.test(d.innerText) && d.innerText.length < 400).map((d) => d.innerText.replace(/\n/g, " ")));
    const juegoDe = (n) => (st.find((t) => t.startsWith(`Stint #${n}`)) || "").match(/(Nuevas|Usadas|Sin juego)/)?.[1];
    check("stint #1 Nuevas, #2 Usadas, #3 Nuevas", juegoDe(1) === "Nuevas" && juegoDe(2) === "Usadas" && juegoDe(3) === "Nuevas", JSON.stringify([juegoDe(1), juegoDe(2), juegoDe(3)]));
    check("la lista dice en qué stints se ha usado cada juego", /stints #1, #3/.test(await body()) && /stint #2/.test(await body()));
    check("la parada enseña «Monta Usadas»", /Monta Usadas/.test(await body()));
    check("sin scroll lateral en el móvil", (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
    await p.screenshot({ path: path.join(__dirname, "out", "tyre-sets.png"), fullPage: true });

    // ---- Sin cobertura: crear un juego y que se envíe al volver
    // Chrome nuevo ya no admite setOfflineMode: se usa la orden equivalente.
    const net = await p.createCDPSession(); await net.send("Network.enable");
    const offline = async (on) => { try { await p.setOfflineMode(on); } catch { await net.send("Network.overrideNetworkState", { offline: on, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); } };
    await offline(true);
    await tap(/^Nuevo juego$/);
    await typeIn('input[aria-label="Nombre del juego"]', "Lluvia");
    await tap(/^Crear juego$/); await sleep(800);
    check("sin cobertura el juego sale ya en la lista, pendiente", /Lluvia/.test(await body()) && /Enviando/.test(await body()));
    await offline(false);
    await p.evaluate(() => window.dispatchEvent(new Event("online")));
    v = await waitSets((x) => x.some((t) => t.name === "Lluvia"));
    check("al volver la cobertura llega al servidor", v.some((t) => t.name === "Lluvia"));

    // ---- Borrar un juego: las paradas que lo montaban se quedan sin juego
    // La lista se vuelve a pintar al sincronizar: si el botón cambia, se busca otra vez.
    for (let i = 0; i < 5; i++) { try { await tap(/^Borrar Usadas$/); break; } catch { await sleep(500); } }
    v = await waitSets((x) => !x.some((t) => t.name === "Usadas"));
    pit = (await sb.from("pit_stops").select("tyre_set_id, tyres_changed").eq("event_id", e1).single()).data;
    check("borrar Usadas: desaparece y la parada se queda sin juego", !v.some((t) => t.name === "Usadas") && pit?.tyre_set_id === null && pit?.tyres_changed === true, JSON.stringify(pit));

    // ---- Seguridad: otro usuario no ve ni toca estos juegos
    const sb2 = createClient(U, K, { auth: { persistSession: false } });
    await sb2.auth.signUp({ email: `vrs-bot-${Date.now().toString(36)}-tyres2@example.com`, password: "Bot-" + crypto.randomBytes(9).toString("hex") });
    const other = await sb2.from("tyre_sets").select("id").eq("session_id", s.id);
    const ins = await sb2.from("tyre_sets").insert({ session_id: s.id, name: "Intruso" });
    check("otro usuario no ve los juegos ni puede añadir", (other.data ?? []).length === 0 && !!ins.error, ins.error?.message);
    await sb2.rpc("delete_own_account");

    check("sin errores de JavaScript", errors.length === 0, errors.join(" | "));
  } catch (e) {
    console.log("ERROR", e.message, (e.stack || "").split("\n").slice(1, 4).join(" | "));
  } finally {
    await b?.close().catch(() => {});
    const d = await sb.rpc("delete_own_account");
    console.log(`RESUMEN: ${checks.filter(Boolean).length}/${checks.length} ok · ${d.error ? "ERROR " + d.error.message : "usuario borrado"}`);
  }
})();
