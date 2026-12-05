const path = require("path"), fs = require("fs"), crypto = require("crypto");
const { createRequire } = require("module");
const puppeteer = require("puppeteer-core");
const PROJECT = process.argv[2], BASE = process.argv[3];
const req = createRequire(path.join(PROJECT, "package.json"));
const { createClient } = req("@supabase/supabase-js");
const ExcelJS = req("exceljs");
const env = Object.fromEntries(fs.readFileSync(path.join(PROJECT, ".env.local"), "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const U = env.NEXT_PUBLIC_SUPABASE_URL, K = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY, REF = new URL(U).hostname.split(".")[0];
const ck = (s, d) => { const v = "base64-" + Buffer.from(JSON.stringify(s)).toString("base64url"); const n = `sb-${REF}-auth-token`; if (v.length <= 3180) return [{ name: n, value: v, domain: d, path: "/" }]; const o = []; for (let i = 0; i * 3180 < v.length; i++) o.push({ name: `${n}.${i}`, value: v.slice(i * 3180, (i + 1) * 3180), domain: d, path: "/" }); return o; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const checks = []; const check = (n, ok, d = "") => { checks.push(!!ok); console.log(ok ? "ok   " : "FALLA", n, d); };
const OUT = path.join(__dirname, "out");
(async () => {
  const sb = createClient(U, K, { auth: { persistSession: false } });
  const { data } = await sb.auth.signUp({ email: `vrs-bot-${Date.now().toString(36)}-ideas@example.com`, password: "Bot-" + crypto.randomBytes(9).toString("hex") });
  let b; const errors = [];
  try {
    const { data: s } = await sb.from("sessions").insert({ user_id: data.user.id, name: "Ideas de boxes" }).select().single();
    let t = 0;
    for (let k = 0; k < 15; k++) { t += 61000; await sb.rpc("record_lap", { p_id: crypto.randomUUID(), p_session_id: s.id, p_lap_time_ms: 61000 + k * 30, p_total_time_ms: t }); }
    const mkEv = async (type, lap, ms) => (await sb.from("events").insert({ session_id: s.id, event_type: type, lap_number: lap, elapsed_ms: ms }).select().single()).data;
    const p1 = await mkEv("Pit In", 5, 5 * 61000 + 1000); await mkEv("Pit Out", 5, 5 * 61000 + 30000);
    const p2 = await mkEv("Pit In", 10, 10 * 61000 + 1000); await mkEv("Pit Out", 10, 10 * 61000 + 30000);
    await sb.from("pit_stops").insert({ event_id: p1.id, session_id: s.id, driver_comments: "Subvira en lentas", tyres: { fl: { in: 82, mid: 80, out: 78, p: 0.9 }, fr: { in: 84, mid: 81, out: 79, p: 0.9 }, rl: { in: 76, mid: 75, out: 74, p: 0.85 }, rr: { in: 77, mid: 75, out: 74, p: 0.85 } }, fuel_added_l: 5.5 });
    await sb.from("pit_stops").insert({ event_id: p2.id, session_id: s.id, tyres: { fl: { in: 102, mid: 90, out: 84, p: 0.95 }, fr: { in: 90, mid: 97, out: 85, p: 0.95 }, rl: { in: 80, mid: 78, out: 79, p: 0.85 }, rr: { in: 79, mid: 77, out: 78, p: 0.85 } }, fuel_added_l: 4.2, tyres_changed: true, damage: true, damage_notes: "Alerón delantero" });

    b = await puppeteer.launch({ executablePath: (process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe"), headless: true });
    await b.setCookie(...ck(data.session, new URL(BASE).hostname));
    for (const [name, vp] of [["iphone", { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }], ["pc", { width: 1440, height: 1000 }]]) {
      const p = await b.newPage();
      p.on("pageerror", (e) => errors.push(e.message));
      await p.evaluateOnNewDocument(() => { try { localStorage.setItem("vrs:install-dismissed-at", String(Date.now())); } catch {} });
      await p.setViewport(vp);
      await p.goto(`${BASE}/sessions/${s.id}`, { waitUntil: "networkidle2" });
      await sleep(600);
      await p.evaluate(() => [...document.querySelectorAll("[role=tab]")].find((x) => x.textContent.trim() === "Stints").click());
      await sleep(600);
      const txt = await p.evaluate(() => document.body.innerText);
      if (name === "iphone") {
        check("Stints: gasolina total 9,7 L", /9,7 L/.test(txt));
        check("Stints: 2 fichas y 1 cambio de ruedas", /Paradas en boxes \(2\)/.test(txt) && /Cambios de ruedas\s*1/i.test(txt));
        check("avisa de demasiada caída en DI (interior 18 °C más caliente)", /FL: Interior 18 °C más caliente: demasiada caída/.test(txt));
        check("avisa de presión alta en DD (centro caliente)", /FR: Centro 9,5 °C más caliente: presión alta/.test(txt));
        check("compara con la parada anterior (DI +12 °C)", /\+12/.test(txt));
        check("presión con diferencia (+0,05)", /\+0,05/.test(txt));
        check("parada 2 va antes del stint #3", /antes del stint #3/.test(txt));
        const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        check("Stints sin scroll lateral en iPhone", over <= 1, String(over));
      }
      const card = await p.evaluateHandle(() => [...document.querySelectorAll("h3,div")].find((x) => x.textContent.trim().startsWith("Paradas en boxes"))?.closest(".rounded-xl,[class*=card]") ?? document.body);
      await p.evaluate(() => { const el = [...document.querySelectorAll("*")].find((x) => x.textContent.trim().startsWith("Paradas en boxes (") && x.children.length < 3); el?.scrollIntoView({ block: "start" }); window.scrollBy(0, -70); });
      await sleep(300);
      await p.screenshot({ path: path.join(OUT, `ideas-stints-${name}.png`) });
      void card;
      if (name === "iphone") {
        // Lectura en directo en la ficha
        await p.evaluate(() => [...document.querySelectorAll("[role=tab]")].find((x) => x.textContent.trim() === "Eventos").click());
        await sleep(500);
        await p.evaluate(() => document.querySelector('button[aria-label^="Ficha de la parada (vuelta 10"]').click());
        await sleep(500);
        const live = await p.evaluate(() => document.querySelector("[role=dialog]").innerText);
        check("la ficha muestra la lectura en directo", /demasiada caída/.test(live) && /presión alta/.test(live) && /Caída correcta/.test(live));
        const inp = 'input[aria-label="Front Left: temperatura interior"]';
        await p.click(inp, { clickCount: 3 }); await p.keyboard.type("86");
        await sleep(200);
        const live2 = await p.evaluate(() => [...document.querySelectorAll("[role=dialog] fieldset")][0].innerText);
        check("al corregir el dato la lectura cambia sola", !/demasiada caída/.test(live2) && /Caída correcta/.test(live2), live2.replace(/\s+/g, " ").slice(-80));
        await p.evaluate(() => { const f = [...document.querySelectorAll("[role=dialog] fieldset")][0]; f.scrollIntoView({ block: "start" }); });
        await sleep(200);
        await p.screenshot({ path: path.join(OUT, "ideas-ficha-iphone.png") });
      }
      await p.close();
    }
    // Excel
    const cookie = ck(data.session, "x").map((c) => `${c.name}=${c.value}`).join("; ");
    const res = await fetch(`${BASE}/api/sessions/${s.id}/export`, { headers: { cookie } });
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(Buffer.from(await res.arrayBuffer()));
    const boxes = wb.getWorksheet("Boxes"); const resumen = wb.getWorksheet("Resumen");
    const lectura = boxes?.getRow(3).getCell(boxes.columnCount).value;
    check("Excel: columna de lectura en Boxes", /FL: Interior 18 °C más caliente/.test(String(lectura)), String(lectura).slice(0, 90));
    let fuel = null; resumen.eachRow((r) => { if (r.getCell(1).value === "Gasolina añadida (L)") fuel = r.getCell(2).value; });
    check("Excel: gasolina total en Resumen", fuel === 9.7, String(fuel));
    check("sin errores de JavaScript", errors.length === 0, errors.join(" | ").slice(0, 200));
  } finally {
    await b?.close().catch(() => {}); await sb.rpc("delete_own_account");
    console.log(`RESUMEN: ${checks.filter(Boolean).length}/${checks.length} ok · usuario borrado`);
  }
})().catch((e) => { console.error("ERROR", e.message); process.exit(1); });
