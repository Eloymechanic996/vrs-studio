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
const exe = (process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe");
const email = `vrs-bot-${Date.now().toString(36)}-pw@example.com`;
let pw = "Bot-" + crypto.randomBytes(9).toString("hex");
const login = async () => { const c = createClient(U, K, { auth: { persistSession: false } }); const { data, error } = await c.auth.signInWithPassword({ email, password: pw }); if (error) throw error; return data.session; };
const inside = async (browser) => { const p = await browser.newPage(); await p.goto(`${BASE}/sessions`, { waitUntil: "networkidle2" }); const ok = !new URL(p.url()).pathname.startsWith("/login"); await p.close(); return ok; };
async function round(signOutOthers) {
  const host = new URL(BASE).hostname;
  const bA = await puppeteer.launch({ executablePath: exe, headless: true }), bB = await puppeteer.launch({ executablePath: exe, headless: true });
  try {
    await bA.setCookie(...ck(await login(), host)); await bB.setCookie(...ck(await login(), host));
    const pa = await bA.newPage(); const errors = []; pa.on("pageerror", (e) => errors.push(e.message));
    await pa.evaluateOnNewDocument(() => { try { localStorage.setItem("vrs:install-dismissed-at", String(Date.now())); } catch {} });
    await pa.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await pa.goto(`${BASE}/settings`, { waitUntil: "networkidle2" });
    const note = await pa.evaluate(() => /se cierra la sesión en tus demás dispositivos/.test(document.body.innerText));
    check("el formulario avisa de que se cierran los demás", note);
    const next = "Bot-" + crypto.randomBytes(9).toString("hex");
    await pa.evaluate(() => { const f = [...document.querySelectorAll("form")].find((x) => /Cambiar contraseña/.test(x.textContent)); f.scrollIntoView({ block: "center" }); });
    const form = await pa.evaluateHandle(() => [...document.querySelectorAll("form")].find((x) => /Cambiar contraseña/.test(x.textContent)));
    const [cur, neu] = await Promise.all([form.$('input[autocomplete="current-password"]'), form.$('input[autocomplete="new-password"]')]);
    await cur.type(pw); await neu.type(next);
    if (signOutOthers) await pa.screenshot({ path: path.join(__dirname, "out", "pw-others.png") });
    await pa.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Cambiar contraseña").click());
    const toast = await pa.waitForFunction(() => /Contraseña actualizada[^\n]*/.exec(document.body.innerText)?.[0], { timeout: 20000 }).then((h) => h.jsonValue()).catch(() => null);
    pw = next;
    const tag = signOutOthers ? "[marcada]" : "[desmarcada]";
    check(`${tag} la contraseña se cambia`, !!toast, toast);
    check(`${tag} este dispositivo sigue dentro`, await inside(bA));
    check(`${tag} el otro dispositivo ${signOutOthers ? "queda fuera" : "sigue dentro"}`, (await inside(bB)) === !signOutOthers);
    check(`${tag} la contraseña nueva funciona`, !!(await login().catch(() => null)));
    check(`${tag} sin errores de JavaScript`, errors.length === 0, errors.join(" | "));
  } finally { await bA.close().catch(() => {}); await bB.close().catch(() => {}); }
}
(async () => {
  await createClient(U, K, { auth: { persistSession: false } }).auth.signUp({ email, password: pw });
  try { await round(true); }
  finally {
    const c = createClient(U, K, { auth: { persistSession: false } }); await c.auth.signInWithPassword({ email, password: pw });
    const d = await c.rpc("delete_own_account");
    console.log(`RESUMEN: ${checks.filter(Boolean).length}/${checks.length} ok · ${d.error ? "ERROR " + d.error.message : "usuario borrado"}`);
  }
})().catch((e) => { console.error("ERROR", e.message); process.exit(1); });
