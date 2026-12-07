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
(async () => {
  const email = `vrs-bot-${Date.now().toString(36)}-all@example.com`, password = "Bot-" + crypto.randomBytes(9).toString("hex");
  const sa = createClient(U, K, { auth: { persistSession: false } });
  const { data: A } = await sa.auth.signUp({ email, password });
  const sbB = createClient(U, K, { auth: { persistSession: false } });
  const { data: B } = await sbB.auth.signInWithPassword({ email, password });
  let b1, b2; const errors = [];
  try {
    const host = new URL(BASE).hostname;
    b1 = await puppeteer.launch({ executablePath: (process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe"), headless: true });
    b2 = await puppeteer.launch({ executablePath: (process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe"), headless: true });
    await b1.setCookie(...ck(A.session, host)); await b2.setCookie(...ck(B.session, host));
    const pa = await b1.newPage(), pb = await b2.newPage();
    for (const p of [pa, pb]) { p.on("pageerror", (e) => errors.push(e.message)); await p.evaluateOnNewDocument(() => { try { localStorage.setItem("vrs:install-dismissed-at", String(Date.now())); } catch {} }); }
    await pa.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await pb.setViewport({ width: 1280, height: 800 });
    await pb.goto(`${BASE}/sessions`, { waitUntil: "networkidle2" });
    check("el PC (B) está dentro antes", !new URL(pb.url()).pathname.startsWith("/login"), pb.url());
    await pa.goto(`${BASE}/settings`, { waitUntil: "networkidle2" });
    await pa.evaluate(() => [...document.querySelectorAll("h3")].find((h) => /todos los dispositivos/.test(h.textContent)).scrollIntoView({ block: "center" }));
    await sleep(300);
    await pa.screenshot({ path: path.join(__dirname, "out", "signout-all-iphone.png") });
    const size = await pa.evaluate(() => { const r = [...document.querySelectorAll("button")].find((x) => /Cerrar sesión en todos/.test(x.textContent)).getBoundingClientRect(); return r.height; });
    check("el botón tiene tamaño de dedo", size >= 40, String(size));
    // Primero, cancelar: no pasa nada
    pa.once("dialog", (d) => d.dismiss());
    await pa.evaluate(() => [...document.querySelectorAll("button")].find((x) => /Cerrar sesión en todos/.test(x.textContent)).click());
    await sleep(1500);
    check("si se cancela la confirmación, no cierra nada", new URL(pa.url()).pathname === "/settings");
    // Ahora sí
    let msg = "";
    pa.once("dialog", (d) => { msg = d.message(); d.accept(); });
    await pa.evaluate(() => [...document.querySelectorAll("button")].find((x) => /Cerrar sesión en todos/.test(x.textContent)).click());
    await pa.waitForFunction(() => location.pathname.startsWith("/login"), { timeout: 20000 }).catch(() => {});
    check("pide confirmación y avisa de que este también se cierra", /también en este/.test(msg));
    check("el móvil (A) acaba en la pantalla de entrar", new URL(pa.url()).pathname.startsWith("/login"), pa.url());
    await pa.goto(`${BASE}/sessions`, { waitUntil: "networkidle2" });
    check("el móvil ya no puede volver a entrar sin contraseña", new URL(pa.url()).pathname.startsWith("/login"), pa.url());
    await pb.goto(`${BASE}/sessions`, { waitUntil: "networkidle2" });
    check("el PC (B) queda fuera al abrir la app", new URL(pb.url()).pathname.startsWith("/login"), pb.url());
    const r = await sbB.auth.refreshSession({ refresh_token: B.session.refresh_token });
    check("el PC (B) no puede renovar su sesión", !!r.error, r.error?.message);
    check("sin errores de JavaScript", errors.length === 0, errors.join(" | ").slice(0, 200));
  } finally {
    await b1?.close().catch(() => {}); await b2?.close().catch(() => {});
    const d = createClient(U, K, { auth: { persistSession: false } });
    await d.auth.signInWithPassword({ email, password });
    const del = await d.rpc("delete_own_account");
    console.log(`RESUMEN: ${checks.filter(Boolean).length}/${checks.length} ok · ${del.error ? "ERROR al borrar " + del.error.message : "usuario borrado"}`);
  }
})().catch((e) => { console.error("ERROR", e.message); process.exit(1); });
