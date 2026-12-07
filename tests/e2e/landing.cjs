// Portada pública (/inicio), curso (/curso) y archivos para buscadores.
const path = require("path"), fs = require("fs"), crypto = require("crypto");
const { createRequire } = require("module");
const puppeteer = require("puppeteer-core");
const PROJECT = process.argv[2], BASE = process.argv[3];
const req = createRequire(path.join(PROJECT, "package.json"));
const { createClient } = req("@supabase/supabase-js");
const env = Object.fromEntries(fs.readFileSync(path.join(PROJECT, ".env.local"), "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const U = env.NEXT_PUBLIC_SUPABASE_URL, K = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY, REF = new URL(U).hostname.split(".")[0];
const ck = (s, d) => { const v = "base64-" + Buffer.from(JSON.stringify(s)).toString("base64url"); const n = `sb-${REF}-auth-token`; if (v.length <= 3180) return [{ name: n, value: v, domain: d, path: "/" }]; const o = []; for (let i = 0; i * 3180 < v.length; i++) o.push({ name: `${n}.${i}`, value: v.slice(i * 3180, (i + 1) * 3180), domain: d, path: "/" }); return o; };
const checks = []; const check = (n, ok, d = "") => { checks.push(!!ok); console.log(ok ? "ok   " : "FALLA", n, d); };
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

(async () => {
  const sb = createClient(U, K, { auth: { persistSession: false } });
  let b, data;
  const errors = [];
  try {
    // Sin sesión: la portada lleva a /inicio; un enlace interno sigue yendo al login.
    let r = await fetch(`${BASE}/`, { redirect: "manual" });
    check("sin sesión / redirige a /inicio", r.status >= 300 && r.status < 400 && /\/inicio$/.test(r.headers.get("location") || ""), `${r.status} ${r.headers.get("location")}`);
    const html = await (await fetch(`${BASE}/inicio`)).text();
    check("/inicio tiene título y descripción para buscadores", /<title>[^<]*Cronómetro de vueltas/.test(html) && /<meta name="description" content="[^"]*karting/.test(html));
    check("/inicio tiene datos estructurados (WebApplication y FAQ)", /"@type":"WebApplication"/.test(html) && /"@type":"FAQPage"/.test(html));
    check("/inicio tiene canonical e imagen para compartir", /rel="canonical" href="https?:[^"]+\/inicio"/.test(html) && /property="og:image"/.test(html));
    const robots = await (await fetch(`${BASE}/robots.txt`)).text();
    check("robots.txt permite /inicio y bloquea /sessions y /s/", /Allow: \/inicio/.test(robots) && /Disallow: \/sessions/.test(robots) && /Disallow: \/s\//.test(robots) && /Sitemap: /.test(robots), robots.replace(/\n/g, " | "));
    const sm = await (await fetch(`${BASE}/sitemap.xml`)).text();
    check("sitemap.xml lista /inicio y /curso", /\/inicio<\/loc>/.test(sm) && /\/curso<\/loc>/.test(sm));
    const og = await fetch(`${BASE}/opengraph-image`);
    check("la imagen para compartir es un PNG", og.ok && /image\/png/.test(og.headers.get("content-type") || ""), `${og.status}`);

    b = await puppeteer.launch({ executablePath: CHROME, headless: true });
    const p = await b.newPage();
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => { if (m.type() === "error" && /Content Security Policy/i.test(m.text())) errors.push(m.text()); });
    await p.setViewport(PHONE);
    await p.goto(`${BASE}/`, { waitUntil: "networkidle2" });
    check("en el navegador / acaba en /inicio", new URL(p.url()).pathname === "/inicio", p.url());
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check("/inicio sin scroll horizontal en móvil", overflow <= 0, `${overflow}px`);
    const links = await p.evaluate(() => [...document.querySelectorAll("a")].map((a) => a.getAttribute("href")));
    check("/inicio enlaza a crear cuenta, login y curso", links.includes("/login?mode=signup") && links.includes("/login") && links.includes("/curso"));
    await p.evaluate(() => [...document.querySelectorAll("a")].find((a) => a.getAttribute("href") === "/curso").click());
    await p.waitForFunction(() => location.pathname === "/curso", { timeout: 10000 });
    await p.waitForFunction(() => /Lección 5/.test(document.body.innerText), { timeout: 10000 });
    const lessons = await p.evaluate(() => document.querySelectorAll("main section[id]").length);
    check("/curso enseña las 5 lecciones", lessons === 5, `${lessons}`);
    const vids = await p.evaluate(() => Promise.all([...document.querySelectorAll("main video")].map((v) => new Promise((r) => { if (v.readyState >= 1) return r(v.duration); v.preload = "metadata"; v.onloadedmetadata = () => r(v.duration); v.onerror = () => r(-1); v.load(); setTimeout(() => r(0), 15000); }))));
    check("/curso tiene los 5 vídeos y cargan", vids.length === 5 && vids.every((d) => d > 50), JSON.stringify(vids.map((d) => Math.round(d))));
    const ov2 = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check("/curso sin scroll horizontal en móvil", ov2 <= 0, `${ov2}px`);
    await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
    check("el login enlaza a «¿Qué es VRS Studio?»", await p.evaluate(() => [...document.querySelectorAll("a")].some((a) => a.getAttribute("href") === "/inicio")));
    await p.goto(`${BASE}/sessions/00000000-0000-4000-8000-000000000000`, { waitUntil: "networkidle2" });
    check("sin sesión, un enlace interno sigue llevando al login", new URL(p.url()).pathname === "/login", p.url());

    // Con sesión: / también lleva a /inicio, que ofrece «Ir a mis sesiones».
    ({ data } = await sb.auth.signUp({ email: `vrs-bot-${Date.now().toString(36)}-land@example.com`, password: "Bot-" + crypto.randomBytes(9).toString("hex") }));
    await b.setCookie(...ck(data.session, new URL(BASE).hostname));
    await p.goto(`${BASE}/`, { waitUntil: "networkidle2" });
    check("con sesión / también acaba en /inicio", new URL(p.url()).pathname === "/inicio", p.url());
    const t1 = await p.evaluate(() => document.body.innerText);
    const l1 = await p.evaluate(() => [...document.querySelectorAll("a")].map((a) => a.getAttribute("href")));
    check("con sesión /inicio ofrece «Ir a mis sesiones» y no «Crear cuenta»", /Ir a mis sesiones/.test(t1) && l1.includes("/sessions") && !l1.includes("/login?mode=signup") && !l1.includes("/login"), JSON.stringify(l1));
    await p.goto(`${BASE}/curso`, { waitUntil: "networkidle2" });
    const l2 = await p.evaluate(() => [...document.querySelectorAll("a")].map((a) => a.getAttribute("href")));
    check("con sesión /curso lleva a tus sesiones", l2.includes("/sessions") && !l2.includes("/login?mode=signup"), JSON.stringify(l2));
    await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
    check("con sesión /login lleva a /sessions", new URL(p.url()).pathname === "/sessions", p.url());
    check("/sessions es la lista de sesiones", /Nueva sesión/.test(await p.evaluate(() => document.body.innerText)));
    check("sin errores de JavaScript ni de CSP", errors.length === 0, errors.join(" | "));
  } catch (e) {
    console.log("ERROR", e.message);
  } finally {
    await b?.close().catch(() => {});
    let tail = "sin usuario";
    if (data?.session) { const d = await sb.rpc("delete_own_account"); tail = d.error ? "ERROR " + d.error.message : "usuario borrado"; }
    console.log(`RESUMEN: ${checks.filter(Boolean).length}/${checks.length} ok · ${tail}`);
  }
})();
