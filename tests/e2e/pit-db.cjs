const path = require("path"), fs = require("fs"), crypto = require("crypto");
const { createRequire } = require("module");
const PROJECT = process.argv[2];
const req = createRequire(path.join(PROJECT, "package.json"));
const { createClient } = req("@supabase/supabase-js");
const env = Object.fromEntries(fs.readFileSync(path.join(PROJECT, ".env.local"), "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const U = env.NEXT_PUBLIC_SUPABASE_URL, K = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const checks = []; const check = (n, ok, d = "") => { checks.push(!!ok); console.log(ok ? "ok   " : "FALLA", n, d); };
const mk = async (tag) => { const c = createClient(U, K, { auth: { persistSession: false } }); const { data, error } = await c.auth.signUp({ email: `vrs-bot-${Date.now().toString(36)}-${tag}@example.com`, password: "Bot-" + crypto.randomBytes(9).toString("hex") }); if (error) throw error; return { c, uid: data.user.id }; };
(async () => {
  const A = await mk("pita"), B = await mk("pitb");
  try {
    const sa = (await A.c.from("sessions").insert({ user_id: A.uid, name: "A" }).select().single()).data;
    const sa2 = (await A.c.from("sessions").insert({ user_id: A.uid, name: "A2" }).select().single()).data;
    const sb = (await B.c.from("sessions").insert({ user_id: B.uid, name: "B" }).select().single()).data;
    const ev = (await A.c.from("events").insert({ session_id: sa.id, event_type: "Pit In", lap_number: 3, elapsed_ms: 1000 }).select().single()).data;
    const evB = (await B.c.from("events").insert({ session_id: sb.id, event_type: "Pit In", lap_number: 1, elapsed_ms: 1000 }).select().single()).data;
    const good = { event_id: ev.id, session_id: sa.id, driver_comments: "Subvira", tyres: { fl: { in: 85, mid: 82, out: 80, p: 0.9 }, rr: { p: 0.95 } }, pressure_unit: "bar", damage: true, damage_notes: "Alerón", fuel_added_l: 5.5, tyres_changed: true };
    let r = await A.c.from("pit_stops").upsert(good, { onConflict: "event_id" });
    check("el dueño guarda una ficha completa", !r.error, r.error?.message);
    r = await A.c.from("pit_stops").upsert({ ...good, fuel_added_l: 8 }, { onConflict: "event_id" });
    const row = (await A.c.from("pit_stops").select("*").eq("event_id", ev.id).single()).data;
    check("corregirla la sobrescribe (una ficha por parada)", !r.error && Number(row?.fuel_added_l) === 8 && row.tyres.fl.p === 0.9);
    check("el otro usuario no la ve", ((await B.c.from("pit_stops").select("*")).data ?? []).length === 0);
    r = await B.c.from("pit_stops").upsert({ ...good, event_id: ev.id, session_id: sa.id, fuel_added_l: 99 }, { onConflict: "event_id" });
    const after = (await A.c.from("pit_stops").select("fuel_added_l").eq("event_id", ev.id).single()).data;
    check("el otro usuario no puede cambiarla", Number(after.fuel_added_l) === 8, r.error?.message);
    r = await B.c.from("pit_stops").insert({ event_id: ev.id, session_id: sb.id });
    check("ni colgar una ficha suya del evento ajeno", !!r.error, r.error?.message);
    r = await A.c.from("pit_stops").insert({ event_id: evB.id, session_id: sa.id });
    check("ni al revés", !!r.error, r.error?.message);
    const ev2 = (await A.c.from("events").insert({ session_id: sa.id, event_type: "Pit In", lap_number: 5, elapsed_ms: 2000 }).select().single()).data;
    r = await A.c.from("pit_stops").insert({ event_id: ev2.id, session_id: sa2.id });
    check("la ficha tiene que ser de la misma sesión que el evento", !!r.error, r.error?.message);
    for (const [name, tyres] of [["rueda inventada", { xx: { in: 1 } }], ["campo inventado", { fl: { hot: 1 } }], ["texto en vez de número", { fl: { in: "85" } }], ["temperatura absurda", { fl: { in: 9000 } }], ["no es un objeto", [1, 2]]]) {
      r = await A.c.from("pit_stops").insert({ event_id: ev2.id, session_id: sa.id, tyres });
      check(`rechaza ${name}`, !!r.error, r.error?.message?.slice(0, 60));
    }
    r = await A.c.from("pit_stops").insert({ event_id: ev2.id, session_id: sa.id, fuel_added_l: -3 });
    check("rechaza gasolina negativa", !!r.error);
    r = await A.c.from("pit_stops").insert({ event_id: ev2.id, session_id: sa.id, driver_comments: "x".repeat(1001) });
    check("rechaza comentarios de más de 1000", !!r.error);
    r = await A.c.from("pit_stops").insert({ event_id: ev2.id, session_id: sa.id, pressure_unit: "kpa" });
    check("rechaza una unidad rara", !!r.error);
    const anon = createClient(U, K, { auth: { persistSession: false } });
    r = await anon.from("pit_stops").select("*");
    check("sin cuenta no se lee nada", !!r.error || (r.data ?? []).length === 0, r.error?.message?.slice(0, 50));
    await A.c.from("events").delete().eq("id", ev.id);
    check("borrar el Pit In borra su ficha", ((await A.c.from("pit_stops").select("*")).data ?? []).length === 0);
  } finally {
    await A.c.rpc("delete_own_account"); await B.c.rpc("delete_own_account");
    console.log(`RESUMEN: ${checks.filter(Boolean).length}/${checks.length} ok · usuarios de prueba borrados`);
  }
})().catch((e) => { console.error("ERROR", e.message); process.exit(1); });
