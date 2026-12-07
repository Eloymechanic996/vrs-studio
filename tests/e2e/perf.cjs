// Medida de peso y velocidad en un móvil lento (CPU x4): HTML, JS, CSS, nodos del DOM,
// tareas largas al cargar y tiempo de respuesta al tocar.
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const zlib = require("zlib");
const { createRequire } = require("module");
const puppeteer = require("puppeteer-core");
const PROJECT = process.argv[2];
const BASE = process.argv[3] || "http://localhost:3100";
const req = createRequire(path.join(PROJECT, "package.json"));
const { createClient } = req("@supabase/supabase-js");
const env = Object.fromEntries(fs.readFileSync(path.join(PROJECT, ".env.local"), "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const U = env.NEXT_PUBLIC_SUPABASE_URL, K = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY, REF = new URL(U).hostname.split(".")[0];
const ck = (s, d) => { const v = "base64-" + Buffer.from(JSON.stringify(s)).toString("base64url"); const n = `sb-${REF}-auth-token`; if (v.length <= 3180) return [{ name: n, value: v, domain: d, path: "/" }]; const o = []; for (let i = 0; i * 3180 < v.length; i++) o.push({ name: `${n}.${i}`, value: v.slice(i * 3180, (i + 1) * 3180), domain: d, path: "/" }); return o; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const kb = (n) => (n / 1024).toFixed(1) + " KB";
const LAPS = Number(process.argv[4] || 60);

(async () => {
  const sb = createClient(U, K, { auth: { persistSession: false } });
  const { data, error } = await sb.auth.signUp({ email: `vrs-bot-${Date.now().toString(36)}-perf@example.com`, password: "Bot-" + crypto.randomBytes(9).toString("hex") });
  if (error) throw error;
  let browser;
  try {
    const sessions = [];
    for (let i = 0; i < 12; i++) {
      const { data: s } = await sb.from("sessions").insert({ user_id: data.user.id, name: `Entreno ${i + 1} con nombre bastante largo para ver`, circuit: "Circuit de Barcelona-Catalunya", driver: "Piloto Pruebas" }).select().single();
      sessions.push(s);
    }
    const s = sessions[0];
    let t = 0;
    for (let k = 0; k < LAPS; k++) { const ms = 60000 + Math.round(Math.random() * 3000); t += ms; await sb.rpc("record_lap", { p_id: crypto.randomUUID(), p_session_id: s.id, p_lap_time_ms: ms, p_total_time_ms: t }); }
    for (let k = 0; k < 10; k++) await sb.from("events").insert({ session_id: s.id, event_type: k % 2 ? "Pit Out" : "Pit In", lap_number: k * 3 + 1, elapsed_ms: k * 180000 });

    browser = await puppeteer.launch({ executablePath: (process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe"), headless: true });
    const host = new URL(BASE).hostname;
    await browser.setCookie(...ck(data.session, host));
    const results = {};
    for (const [name, url] of [["inicio", "/sessions"], ["sesion", `/sessions/${s.id}`], ["comparar", `/compare?a=${s.id}&b=${sessions[1].id}`]]) {
      const page = await browser.newPage();
      await page.evaluateOnNewDocument(() => { try { localStorage.setItem("vrs:install-dismissed-at", String(Date.now())); } catch {} });
      await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
      const cdp = await page.createCDPSession();
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      const bytes = { document: 0, script: 0, stylesheet: 0, font: 0, other: 0 };
      let html = "";
      page.on("response", async (r) => {
        try {
          const type = r.request().resourceType();
          if (!r.url().startsWith(BASE)) return;
          const buf = await r.buffer();
          const gz = zlib.gzipSync(buf).length;
          const k = type in bytes ? type : "other";
          bytes[k] += gz;
          if (type === "document") html = buf.toString("utf8");
        } catch {}
      });
      await page.evaluateOnNewDocument(() => {
        window.__long = [];
        new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(e.duration))).observe({ type: "longtask", buffered: true });
      });
      const t0 = Date.now();
      await page.goto(BASE + url, { waitUntil: "networkidle0", timeout: 120000 });
      const load = Date.now() - t0;
      await sleep(1500);
      const m = await page.evaluate(() => {
        const nav = performance.getEntriesByType("navigation")[0];
        const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime;
        return {
          dom: document.getElementsByTagName("*").length,
          hiddenDom: [...document.querySelectorAll(".hidden *")].length,
          svgs: document.querySelectorAll("svg").length,
          fcp: Math.round(fcp ?? 0),
          domContentLoaded: Math.round(nav.domContentLoadedEventEnd),
          longTasks: window.__long.length,
          blocking: Math.round(window.__long.reduce((a, d) => a + Math.max(0, d - 50), 0)),
        };
      });
      const flight = (html.match(/self\.__next_f\.push/g) || []).length;
      const flightBytes = [...html.matchAll(/<script>self\.__next_f\.push\((.*?)\)<\/script>/gs)].reduce((a, x) => a + x[1].length, 0);
      results[name] = { load, ...m, gz: Object.fromEntries(Object.entries(bytes).map(([k, v]) => [k, kb(v)])), htmlRaw: kb(Buffer.byteLength(html)), rscInHtml: kb(flightBytes), rscChunks: flight };

      if (name === "sesion") {
        // Respuesta al tocar: cambiar de pestaña y marcar vuelta.
        const tapLatency = async (fn) => page.evaluate(async (src) => {
          const t = performance.now();
          eval(src);
          await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
          return Math.round(performance.now() - t);
        }, fn);
        const click = (txt) => `{const el=[...document.querySelectorAll("button")].find(b=>b.offsetParent&&b.textContent.trim()===${JSON.stringify(txt)}); if(!el) throw new Error("no encuentro ${txt}: "+[...document.querySelectorAll("button")].filter(b=>b.offsetParent).map(b=>b.textContent.trim()).join("|")); el.click()}`;
        results[name].tapEventos = await tapLatency(click("Eventos"));
        results[name].tapTiempos = await tapLatency(click("Tiempos"));
        results[name].tapIniciar = await tapLatency(click("Reanudar"));
        await sleep(5300);
        results[name].tapVuelta = await tapLatency(click("Vuelta"));
        // Coste del reloj en marcha: tiempo de script por segundo.
        const a = (await cdp.send("Performance.enable"), await cdp.send("Performance.getMetrics")).metrics;
        await sleep(3000);
        const b = (await cdp.send("Performance.getMetrics")).metrics;
        const g = (arr, n) => arr.find((x) => x.name === n).value;
        results[name].clockScriptMsPerSec = Math.round(((g(b, "ScriptDuration") - g(a, "ScriptDuration")) * 1000) / 3);
        results[name].clockLayoutMsPerSec = Math.round((((g(b, "LayoutDuration") + g(b, "RecalcStyleDuration")) - (g(a, "LayoutDuration") + g(a, "RecalcStyleDuration"))) * 1000) / 3);
        fs.writeFileSync(path.join(__dirname, "out", "sesion.html"), html);
      }
      await page.close();
    }
    console.log(JSON.stringify(results, null, 1));
  } finally {
    await browser?.close().catch(() => {});
    await sb.rpc("delete_own_account");
    console.log("usuario de prueba borrado");
  }
})().catch((e) => { console.error("ERROR", e.message); process.exit(1); });
