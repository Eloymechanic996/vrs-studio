// Pruebas de navegador de VRS Studio (Chrome de verdad + usuarios de prueba en Supabase).
//
//   npm run e2e                         → todas contra http://localhost:3100 (npm run build && npx next start -p 3100)
//   npm run e2e -- https://mi-web.app   → todas contra otra dirección
//   npm run e2e -- touch pit-edge       → solo esas
//
// Cada prueba crea su usuario de prueba (vrs-bot-…@example.com) y lo borra al terminar.
// Chrome: se usa el instalado en Windows; en otro sitio, exportar CHROME_PATH.
// Las capturas quedan en tests/e2e/out (no se suben a git).
const path = require("path");
const { spawnSync } = require("child_process");

const ALL = ["touch", "pit-ideas", "pit-edge", "pit-db", "signout-all", "pw-others", "land-test", "track-tools", "bugfixes", "landing", "tyre-sets", "circuits", "audit"];
const args = process.argv.slice(2);
const base = args.find((a) => /^https?:\/\//.test(a)) || "http://localhost:3100";
const picked = args.filter((a) => !/^https?:\/\//.test(a));
const names = picked.length ? picked : ALL;
const root = path.resolve(__dirname, "../..");
require("fs").mkdirSync(path.join(__dirname, "out"), { recursive: true });

const rows = [];
for (const name of names) {
  const file = path.join(__dirname, `${name}.cjs`);
  process.stdout.write(`▶ ${name} … `);
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [file, root, base], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const out = `${r.stdout || ""}${r.stderr || ""}`;
  const summary = (out.match(/RESUMEN: ([^\n]*)/) || [])[1] || "sin resumen";
  const fails = out.split(/\r?\n/).filter((l) => /^(FALLA|ERROR)/.test(l));
  const ok = r.status === 0 && fails.length === 0 && /RESUMEN: (\d+)\/\1 ok/.test(out);
  rows.push({ name, ok, summary, secs: Math.round((Date.now() - t0) / 1000) });
  console.log(`${ok ? "ok" : "FALLA"} · ${summary} · ${rows.at(-1).secs}s`);
  for (const l of fails.slice(0, 10)) console.log(`    ${l}`);
}
const bad = rows.filter((r) => !r.ok);
console.log(`\n${rows.length - bad.length}/${rows.length} pruebas ok contra ${base}`);
process.exit(bad.length ? 1 : 0);
