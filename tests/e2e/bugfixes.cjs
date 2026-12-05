// Bugs pendientes de la sesión 2 arreglados en la sesión 8 (M-191): cada
// comprobación dice el código del Excel.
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
const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

(async () => {
  const sb = createClient(U, K, { auth: { persistSession: false } });
  const { data } = await sb.auth.signUp({ email: `vrs-bot-${Date.now().toString(36)}-fix@example.com`, password: "Bot-" + crypto.randomBytes(9).toString("hex") });
  const uid = data.user.id;
  let b;
  const errors = [];
  try {
    const { data: s1 } = await sb.from("sessions").insert({ user_id: uid, name: "Arreglos" }).select().single();
    const { data: s3 } = await sb.from("sessions").insert({ user_id: uid, name: "Sectores", sectors_count: 3 }).select().single();
    await sb.rpc("record_lap", { p_id: crypto.randomUUID(), p_session_id: s1.id, p_lap_time_ms: 61000, p_total_time_ms: 61000 });

    b = await puppeteer.launch({ executablePath: CHROME, headless: true });
    await b.setCookie(...ck(data.session, new URL(BASE).hostname));
    const open = async (vp, url, ua) => {
      const p = await b.newPage();
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("dialog", (d) => d.accept());
      if (ua) await p.setUserAgent(ua);
      await p.evaluateOnNewDocument(() => { try { localStorage.setItem("vrs:timing-mode", "stopwatch"); } catch {} });
      await p.setViewport(vp);
      await p.goto(`${BASE}${url}`, { waitUntil: "networkidle2" });
      await sleep(400);
      return p;
    };
    const text = (p) => p.evaluate(() => document.body.innerText);

    // M-131: una sola vuelta no es "Excelente"
    let p = await open(PHONE, `/sessions/${s1.id}`);
    p.evaluateOnNewDocument(() => { try { localStorage.setItem("vrs:install-dismissed-at", String(Date.now())); } catch {} });
    const cons = await p.evaluate(() => { const el = [...document.querySelectorAll("p")].find((x) => /^Consistencia$/i.test(x.textContent.trim())); return el?.parentElement?.innerText.replace(/\n/g, " "); });
    check("M-131 con una vuelta la consistencia sale «—»", /—/.test(cons || "") && !/Excelente/.test(cons || ""), cons);

    // M-135: el estado de pista se recuerda y el Pit In no se lleva la nota
    for (const sel of await p.$$("select")) {
      const ok = await sel.evaluate((x) => [...x.options].some((o) => o.value === "Safety Car") && !!x.offsetParent);
      if (ok) { await sel.select("Safety Car"); break; }
    }
    await sleep(300);
    await p.reload({ waitUntil: "networkidle2" }); await sleep(600);
    const ts = await p.evaluate(() => [...document.querySelectorAll("select")].filter((x) => x.offsetParent && [...x.options].some((o) => o.value === "Safety Car")).map((x) => x.value));
    check("M-135 tras recargar sigue en Safety Car", ts.includes("Safety Car"), JSON.stringify(ts));
    const note = await p.$('input[placeholder^="Opcional"]');
    await note.type("Pide más freno");
    await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "Pit In" && x.offsetParent).click()); await sleep(600);
    await p.keyboard.press("Escape"); await sleep(300);
    const noteAfter = await p.$eval('input[placeholder^="Opcional"]', (x) => x.value);
    check("M-135 el Pit In no se queda la nota de la vuelta", noteAfter === "Pide más freno", noteAfter);

    // M-123: lo rechazado no se queda en «Enviando» para siempre
    await p.evaluate((sid) => {
      const q = JSON.parse(localStorage.getItem("vrs:outbox:v1") || "[]");
      q.push({ kind: "lap", id: "00000000-0000-4000-8000-000000000001", sessionId: sid, createdAt: new Date().toISOString(), lapTimeMs: 60000, totalTimeMs: 60000, trackState: "Green Flag", notes: null, sectors: null, error: "sesión borrada" });
      localStorage.setItem("vrs:outbox:v1", JSON.stringify(q));
    }, "11111111-1111-4111-8111-111111111111");
    await p.reload({ waitUntil: "networkidle2" }); await sleep(600);
    let hdr = await p.evaluate(() => document.querySelector("header")?.innerText || "");
    check("M-123 la cabecera dice «1 sin guardar» y no «Enviando»", /1 sin guardar/.test(hdr) && !/Enviando/.test(hdr), hdr.replace(/\n/g, " "));
    await p.evaluate(() => [...document.querySelectorAll("header button")].find((x) => /sin guardar/.test(x.textContent)).click()); await sleep(500);
    hdr = await p.evaluate(() => document.querySelector("header")?.innerText || "");
    check("M-123 se puede descartar", !/sin guardar/.test(hdr));
    await p.close();

    // M-124: los sectores se cargan por sesión (sin lista de ids)
    for (let n = 1; n <= 3; n++) await sb.rpc("record_lap", { p_id: crypto.randomUUID(), p_session_id: s3.id, p_lap_time_ms: 60000, p_total_time_ms: n * 60000, p_sectors: [20000, 20000, 20000] });
    const q = await sb.from("lap_sectors").select("id, lap_id, laps!inner(session_id)").eq("laps.session_id", s3.id).range(0, 999);
    check("M-124 la consulta por sesión trae todos los sectores", !q.error && q.data.length === 9, q.error?.message || `${q.data.length}`);
    p = await open({ width: 1280, height: 900 }, `/sessions/${s3.id}`);
    // La vuelta teórica solo sale si se han cargado los sectores de las vueltas.
    const theo = await p.evaluate(() => { const t = document.body.innerText; return /Vuelta teórica[\s\S]{0,80}01:00\.000/i.test(t) && (t.match(/S\d: 00:20\.000/gi) || []).length === 3; });
    check("M-124 la página carga los sectores (vuelta teórica 01:00.000)", theo);
    await p.close();

    // M-145: el aviso de instalar no sale en el login ni en el enlace público
    const anon = await b.createBrowserContext();
    const pl = await anon.newPage(); await pl.setUserAgent(IPHONE_UA); await pl.setViewport(PHONE);
    await pl.goto(`${BASE}/login`, { waitUntil: "networkidle2" }); await sleep(2200);
    check("M-145 en /login no sale «Instalar VRS Studio»", !/Instalar VRS Studio/.test(await text(pl)));
    // M-146: código basura → enlace no válido
    await pl.goto(`${BASE}/auth/confirm?code=basura`, { waitUntil: "networkidle2" });
    const msg = decodeURIComponent(new URL(pl.url()).searchParams.get("error") || "");
    check("M-146 un código basura dice que el enlace no vale", /no es válido/.test(msg), msg || pl.url());
    await pl.close(); await anon.close();

    // M-149 / M-144 / M-148: sin JavaScript
    const html404 = await (await fetch(`${BASE}/s/no-existe-${Date.now()}`)).text();
    check("M-149 /s/ inexistente sin JavaScript dice que no existe", /El enlace no existe/.test(html404));
    const loginHtml = await (await fetch(`${BASE}/login`)).text();
    check("M-144 sin JavaScript sale un aviso", /<noscript>[\s\S]*necesita JavaScript/.test(loginHtml));
    const manifest = await (await fetch(`${BASE}/manifest.json`)).json();
    check("M-148 manifest con tildes, lang es e iconos any/maskable separados", manifest.lang === "es" && /competición/.test(manifest.description) && manifest.icons.every((i) => !/ /.test(i.purpose)));

    check("sin errores de JavaScript", errors.length === 0, errors.join(" | "));
  } catch (e) {
    console.log("ERROR", e.message);
  } finally {
    await b?.close().catch(() => {});
    const d = await sb.rpc("delete_own_account");
    console.log(`RESUMEN: ${checks.filter(Boolean).length}/${checks.length} ok · ${d.error ? "ERROR " + d.error.message : "usuario borrado"}`);
  }
})();
