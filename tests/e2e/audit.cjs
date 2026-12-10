// Auditoría móvil-primero de VRS Studio: todas las páginas y pestañas en 5 tamaños.
// Uso: node audit.cjs <proyecto> [base] [salida]
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const { createRequire } = require("module");
const puppeteer = require("puppeteer-core");

const PROJECT = process.argv[2];
const BASE = process.argv[3] || "http://localhost:3000";
const OUT = process.argv[4] || path.join(__dirname, "out");
fs.mkdirSync(OUT, { recursive: true });
const req = createRequire(path.join(PROJECT, "package.json"));
const { createClient } = req("@supabase/supabase-js");
const env = Object.fromEntries(
  fs.readFileSync(path.join(PROJECT, ".env.local"), "utf8").split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const U = env.NEXT_PUBLIC_SUPABASE_URL;
const K = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const REF = new URL(U).hostname.split(".")[0];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function cookies(session, domain) {
  const value = "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url");
  const name = `sb-${REF}-auth-token`;
  const MAX = 3180;
  if (value.length <= MAX) return [{ name, value, domain, path: "/" }];
  const out = [];
  for (let i = 0; i * MAX < value.length; i++) out.push({ name: `${name}.${i}`, value: value.slice(i * MAX, (i + 1) * MAX), domain, path: "/" });
  return out;
}

const VIEWPORTS = [
  { tag: "android360", width: 360, height: 740, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  { tag: "iphone390", width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  { tag: "tablet768", width: 768, height: 1024, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
  { tag: "tablet1024", width: 1024, height: 768, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
  { tag: "pc1440", width: 1440, height: 900, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
].filter((v) => !process.env.VP || process.env.VP.split(",").includes(v.tag));

// Se ejecuta dentro de la página: devuelve los problemas encontrados.
function measure(touch, realWidth) {
  // En móvil el navegador ensancha la ventana si algo no cabe (y aleja el zoom): se compara con el ancho real.
  const vw = realWidth;
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const s = getComputedStyle(el);
    return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05;
  };
  const describe = (el) => {
    const t = (el.getAttribute("aria-label") || el.textContent || el.getAttribute("placeholder") || el.name || "").trim().replace(/\s+/g, " ").slice(0, 40);
    return `${el.tagName.toLowerCase()}${el.type ? "[" + el.type + "]" : ""} "${t}"`;
  };
  // ¿Está dentro de un contenedor con scroll horizontal propio? Entonces salirse es normal.
  const inScroller = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const ox = getComputedStyle(p).overflowX;
      if ((ox === "auto" || ox === "scroll" || ox === "hidden" || ox === "clip") && p.scrollWidth >= p.clientWidth) return true;
    }
    return false;
  };
  const overflowX = document.documentElement.scrollWidth - vw;
  const offenders = [];
  for (const el of document.querySelectorAll("body *")) {
    if (!visible(el) || inScroller(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.right > vw + 1 || r.left < -1) {
      offenders.push(`${describe(el)} [${Math.round(r.left)}→${Math.round(r.right)}] cls=${String(el.className).slice(0, 60)}`);
    }
  }
  const small = [];
  const zoom = [];
  if (touch) {
    for (const el of document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=radio], summary, label:has(input[type=checkbox])')) {
      if (!visible(el) || el.closest("[aria-hidden=true]")) continue;
      if (el.matches("input[type=checkbox], input[type=radio]") && el.closest("label")) continue;
      const r = el.getBoundingClientRect();
      if (r.height < 40 || r.width < 40) small.push(`${describe(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    for (const el of document.querySelectorAll("input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea")) {
      if (!visible(el)) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < 16) zoom.push(`${describe(el)} ${fs}px`);
    }
  }
  let tiny = 0;
  const tinyEx = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent.trim() || !n.parentElement || !visible(n.parentElement)) continue;
    const fs = parseFloat(getComputedStyle(n.parentElement).fontSize);
    if (fs < 11) {
      tiny++;
      if (tinyEx.length < 4) tinyEx.push(`"${n.textContent.trim().slice(0, 25)}" ${fs}px`);
    }
  }
  // Zonas con scroll lateral propio que esconden contenido (tablas, pestañas...).
  const scrollers = [];
  for (const el of document.querySelectorAll("body *")) {
    if (!visible(el)) continue;
    const ox = getComputedStyle(el).overflowX;
    if ((ox === "auto" || ox === "scroll") && el.scrollWidth > el.clientWidth + 2) {
      scrollers.push(`${el.tagName.toLowerCase()} oculta ${el.scrollWidth - el.clientWidth}px: ${(el.textContent || "").trim().replace(/s+/g, " ").slice(0, 40)}`);
    }
  }
  return { scrollers, overflowX, offenders: offenders.slice(0, 12), offendersCount: offenders.length, small: [...new Set(small)].slice(0, 25), smallCount: small.length, zoom: [...new Set(zoom)].slice(0, 15), zoomCount: zoom.length, tiny, tinyEx };
}

(async () => {
  const sb = createClient(U, K, { auth: { persistSession: false } });
  const run = Date.now().toString(36);
  const { data, error } = await sb.auth.signUp({ email: `vrs-bot-${run}-audit@example.com`, password: "Bot-" + crypto.randomBytes(9).toString("hex") });
  if (error) throw error;
  const uid = data.user.id;
  let browser;
  const report = [];
  try {
    // Datos realistas: sesión larga con sectores, eventos, setup, perfil; segunda sesión para comparar.
    const longName = "Entrenamientos libres Campeonato de España de Karting — Zuera tarde";
    const { data: s1 } = await sb.from("sessions").insert({
      user_id: uid, name: longName, circuit: "Circuito Internacional de Zuera", driver: "Piloto Con Nombre Muy Largo",
      team: "Escudería Monlau Motorsport Racing Team", category: "X30 Senior", championship: "CEK 2026", sectors_count: 3,
      weather: "Dry", air_temp: 21.5, track_temp: 33, notes: "Notas de prueba ".repeat(20),
    }).select().single();
    let total = 0;
    for (let k = 0; k < 24; k++) {
      const ms = 61000 + Math.round(Math.sin(k) * 900) + (k === 7 ? 30000 : 0);
      total += ms;
      await sb.rpc("record_lap", {
        p_id: crypto.randomUUID(), p_session_id: s1.id, p_lap_time_ms: ms, p_total_time_ms: total,
        p_track_state: k === 7 ? "Pit Lane" : k % 9 === 0 ? "Yellow Flag" : "Green Flag",
        p_notes: k === 3 ? "Tráfico en la curva 4, perdí mucho tiempo en la frenada" : null,
        p_sectors: [Math.round(ms * 0.3), Math.round(ms * 0.35), ms - Math.round(ms * 0.3) - Math.round(ms * 0.35)],
      });
    }
    await sb.from("events").insert([
      { session_id: s1.id, event_type: "Pit In", lap_number: 8, elapsed_ms: 7 * 61000 },
      { session_id: s1.id, event_type: "Pit Out", lap_number: 8, elapsed_ms: 7 * 61000 + 25000 },
      { session_id: s1.id, event_type: "Incidencia", lap_number: 12, elapsed_ms: 12 * 61000, notes: "Contacto con otro kart en la horquilla" },
      { session_id: s1.id, event_type: "Bandera", lap_number: 15, elapsed_ms: 15 * 61000 },
    ]);
    await sb.from("setups").upsert({ session_id: s1.id, steering: { presion_delantera: "0.65 bar", camber: "-1.5", nota: "Muy sobrevirador en curva lenta" }, rear_axle: { eje: "Medio", ancho: "1400 mm" }, engine: { piñon: "11", corona: "80", carburacion: "H1.5 L1.25" } }, { onConflict: "session_id" });
    await sb.from("profiles").upsert({ user_id: uid, display_name: "Piloto de Prueba", team: "Monlau", car_number: "77", category: "X30", country: "España", bio: "Bio de prueba" });
    const { data: s2 } = await sb.from("sessions").insert({ user_id: uid, name: "Carrera domingo", circuit: "Zuera", date: "2026-11-20" }).select().single();
    total = 0;
    for (let k = 0; k < 10; k++) { const ms = 61500 + k * 50; total += ms; await sb.rpc("record_lap", { p_id: crypto.randomUUID(), p_session_id: s2.id, p_lap_time_ms: ms, p_total_time_ms: total }); }
    const { data: genSlug } = await sb.rpc("generate_session_slug");
    // La base de datos puede sustituir el enlace: se lee el que ha quedado guardado.
    const { data: pub } = await sb.from("sessions").update({ is_public: true, public_slug: genSlug }).eq("id", s1.id).select("public_slug").single();
    const slug = pub.public_slug;

    browser = await puppeteer.launch({ executablePath: (process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe"), headless: true, args: ["--no-first-run"] });
    const host = new URL(BASE).hostname;
    const pages = [
      { name: "inicio", url: "/sessions" },
      { name: "nueva", url: "/sessions/new" },
      { name: "sesion-tiempos", url: `/sessions/${s1.id}`, tab: "Tiempos" },
      { name: "sesion-manual", url: `/sessions/${s1.id}`, tab: "Tiempos", manual: true },
      { name: "sesion-stints", url: `/sessions/${s1.id}`, tab: "Stints" },
      { name: "sesion-eventos", url: `/sessions/${s1.id}`, tab: "Eventos" },
      { name: "sesion-setup", url: `/sessions/${s1.id}`, tab: "Setup" },
      { name: "sesion-avanzado", url: `/sessions/${s1.id}`, tab: "Avanzado" },
      { name: "editar-vuelta", url: `/sessions/${s1.id}`, tab: "Tiempos", editLap: true },
      { name: "editar", url: `/sessions/${s1.id}/edit` },
      { name: "comparar", url: `/compare?a=${s1.id}&b=${s2.id}` },
      { name: "comparar-vacio", url: `/compare` },
      { name: "circuitos", url: "/circuits" },
      { name: "circuito-general", url: "/circuits/00000000-0000-4000-8000-00000000ca1a" },
      { name: "circuito-nuevo", url: "/circuits/new" },
      { name: "perfil", url: "/profile" },
      { name: "ajustes", url: "/settings" },
      { name: "publica", url: `/s/${slug}`, anon: true },
      { name: "login", url: "/login", anon: true },
      { name: "login-registro", url: "/login?mode=signup", anon: true },
      { name: "privacidad", url: "/privacidad", anon: true },
    ].filter((p) => !process.env.PAGES || process.env.PAGES.split(",").includes(p.name));

    for (const vp of VIEWPORTS) {
      for (const anon of [false, true]) {
        const ctx = await browser.createBrowserContext();
        const page = await ctx.newPage();
        const errors = [];
        page.on("pageerror", (e) => errors.push(e.message));
        page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
        if (!anon) await ctx.setCookie(...cookies(data.session, host));
        await page.evaluateOnNewDocument(() => {
          try { localStorage.setItem("vrs:install-dismissed-at", String(Date.now())); localStorage.removeItem("vrs:timing-mode"); } catch {}
        });
        await page.setViewport(vp);
        for (const pg of pages.filter((p) => !!p.anon === anon)) {
          errors.length = 0;
          try {
            await page.goto(BASE + pg.url, { waitUntil: "networkidle2", timeout: 90000 });
            await sleep(500);
            if (pg.tab) {
              for (let t = 0; t < 15; t++) {
                const ok = await page.evaluate((label) => {
                  const b = [...document.querySelectorAll("button,[role=tab]")].find((x) => x.textContent.trim() === label);
                  if (!b) return false;
                  b.click();
                  return b.getAttribute("aria-selected") === "true" || /bg-accent|text-on-accent/.test(b.className);
                }, pg.tab);
                if (ok) break;
                await sleep(400);
              }
              await sleep(500);
            }
            if (pg.manual) {
              await page.evaluate(() => [...document.querySelectorAll('[role="radio"]')].find((b) => /Manual/.test(b.textContent))?.click());
              await sleep(500);
            }
            if (pg.editLap) {
              await page.evaluate(() => document.querySelector('button[aria-label^="Editar"]')?.click());
              await sleep(800);
            }
            const m = await page.evaluate(measure, vp.hasTouch, vp.width);
            const shot = path.join(OUT, `${vp.tag}-${pg.name}.png`);
            await page.screenshot({ path: shot, fullPage: true });
            report.push({ vp: vp.tag, page: pg.name, ...m, errors: [...new Set(errors)].filter((e) => !/favicon|DevTools|Download the React/i.test(e)).slice(0, 4) });
          } catch (e) {
            report.push({ vp: vp.tag, page: pg.name, crash: e.message });
          }
        }
        await ctx.close();
      }
    }
  } finally {
    await browser?.close().catch(() => {});
    await sb.rpc("delete_own_account");
    console.log("usuario de prueba borrado");
  }
  fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 1));
  let clean = 0;
  for (const r of report) {
    if (r.crash) { console.log(`FALLA CRASH ${r.vp} ${r.page}: ${r.crash}`); continue; }
    const flags = [];
    if (r.overflowX > 1) flags.push(`SCROLL-H ${r.overflowX}px`);
    if (r.offendersCount) flags.push(`fuera:${r.offendersCount}`);
    if (r.smallCount) flags.push(`pequeños:${r.smallCount}`);
    if (r.zoomCount) flags.push(`zoom-iOS:${r.zoomCount}`);
    if (r.tiny) flags.push(`texto<11px:${r.tiny}`);
    if (r.errors.length) flags.push(`ERRORES:${r.errors.length}`);
    if (r.scrollers && r.scrollers.length) flags.push(`scroll-interno:${r.scrollers.length}`);
    if (!flags.length) clean++;
    console.log(`${flags.length ? "FALLA " : ""}${r.vp.padEnd(11)} ${r.page.padEnd(16)} ${flags.join("  ") || "ok"}`);
  }
  console.log(`RESUMEN: ${clean}/${report.length} ok`);
})().catch((e) => { console.error("ERROR", e); process.exit(1); });
