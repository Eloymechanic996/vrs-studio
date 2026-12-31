import { describe, expect, it } from "vitest";
import {
  hasContent,
  normalizeTyres,
  numberToField,
  parseDecimal,
  pitSummary,
  tempOrder,
  wheelReading,
  balanceReading,
  pitTotals,
  delta,
  formatSigned,
  parseTarget,
  mountTimeline,
  pitTyreContext,
  type TyreSet,
  targetReading,
  previousWithPressures,
  fuelUse,
  pitAverages,
  commonUnit,
  type PitStopData,
} from "./pit-stops";

const empty: PitStopData = {
  eventId: "e1",
  driverComments: null,
  tyres: {},
  pressureUnit: "bar",
  damage: false,
  damageNotes: null,
  fuelAddedL: null,
  tyresChanged: false,
  tyreSetId: null,
};

describe("parseDecimal", () => {
  it("acepta coma y punto decimal", () => {
    expect(parseDecimal("1,25")).toBe(1.25);
    expect(parseDecimal(" 85.5 ")).toBe(85.5);
    expect(parseDecimal("90")).toBe(90);
  });
  it("vacío es null y lo raro es inválido", () => {
    expect(parseDecimal("")).toBeNull();
    expect(parseDecimal("   ")).toBeNull();
    expect(parseDecimal("abc")).toBe("invalid");
    expect(parseDecimal("1,2,3")).toBe("invalid");
    expect(parseDecimal("1e5")).toBe("invalid");
  });
});

describe("normalizeTyres", () => {
  it("se queda solo con ruedas y campos conocidos con números", () => {
    expect(
      normalizeTyres({ fl: { in: 80, mid: "x", p: 0.9, foo: 1 }, zz: { in: 1 }, rr: {} }),
    ).toEqual({ fl: { in: 80, p: 0.9 } });
    expect(normalizeTyres(null)).toEqual({});
    expect(normalizeTyres([1, 2])).toEqual({});
  });
});

describe("ficha", () => {
  it("una ficha vacía no cuenta", () => {
    expect(hasContent(empty)).toBe(false);
    expect(hasContent({ ...empty, tyresChanged: true })).toBe(true);
  });
  it("resume lo importante en una línea", () => {
    const s = pitSummary({
      ...empty,
      fuelAddedL: 5.5,
      tyresChanged: true,
      damage: true,
      damageNotes: "Alerón delantero",
      tyres: { fl: { p: 0.9 }, fr: { p: 0.95 } },
    });
    expect(s).toBe("+5,5 L · Cambio de ruedas · Daños: Alerón delantero · Presiones 0,9/0,95 bar");
  });
  it("lo exterior queda hacia fuera del coche", () => {
    expect(tempOrder("fl")).toEqual(["out", "mid", "in"]);
    expect(tempOrder("rr")).toEqual(["in", "mid", "out"]);
  });
  it("los números se muestran con coma", () => {
    expect(numberToField(0.95)).toBe("0,95");
    expect(numberToField(undefined)).toBe("");
  });
});

describe("lectura de neumáticos", () => {
  it("caída: interior un poco más caliente es lo normal", () => {
    expect(wheelReading({ in: 88, out: 82 })).toEqual([
      { tone: "success", text: "Caída correcta" },
    ]);
    expect(wheelReading({ in: 100, out: 80 })[0].text).toBe(
      "Interior 20 °C más caliente: demasiada caída",
    );
    expect(wheelReading({ in: 78, out: 85 })[0].text).toBe(
      "Exterior 7 °C más caliente: le falta caída",
    );
  });
  it("centro: presión alta o baja", () => {
    expect(wheelReading({ in: 80, mid: 90, out: 80 })[1].text).toBe(
      "Centro 10 °C más caliente: presión alta",
    );
    expect(wheelReading({ in: 80, mid: 72, out: 80 })[1].text).toBe(
      "Centro 8 °C más frío: presión baja",
    );
    expect(wheelReading({ in: 84, mid: 82, out: 80 })[1].text).toBe("Presión equilibrada");
  });
  it("sin datos suficientes no dice nada", () => {
    expect(wheelReading(undefined)).toEqual([]);
    expect(wheelReading({ mid: 80, p: 1 })).toEqual([]);
  });
  it("reparto delante/detrás", () => {
    const r = balanceReading({
      fl: { mid: 95 },
      fr: { mid: 95 },
      rl: { mid: 80 },
      rr: { mid: 80 },
    });
    expect(r[0].text).toMatch(/^Delante 15 °C más caliente/);
    expect(balanceReading({ fl: { mid: 80 }, rr: { mid: 82 } })).toEqual([]);
  });
  it("totales y diferencias", () => {
    const t = pitTotals([
      { ...empty, fuelAddedL: 5.5, tyresChanged: true },
      { ...empty, fuelAddedL: 4.2, damage: true },
      empty,
    ]);
    expect(t).toEqual({ fuelL: 9.7, tyreChanges: 1, damaged: 1 });
    expect(delta(0.95, 0.9)).toBe(0.05);
    expect(delta(80, null)).toBeNull();
    expect(formatSigned(3)).toBe("+3");
    expect(formatSigned(-0.05, 2)).toBe("−0,05");
    expect(formatSigned(0)).toBe("±0");
  });
});

describe("presión objetivo", () => {
  it("lee el objetivo guardado", () => {
    expect(parseTarget("0.95", "bar")).toEqual({ value: 0.95, unit: "bar" });
    expect(parseTarget(null, null)).toBeNull();
    expect(parseTarget(undefined, undefined)).toBeNull();
    expect(parseTarget(1, "kpa")).toBeNull();
  });
  it("dice cuánto tocar en frío", () => {
    const t = { value: 0.95, unit: "bar" as const };
    expect(targetReading(0.96, "bar", t)?.text).toBe("En objetivo");
    expect(targetReading(1.0, "bar", t)?.text).toBe("0,05 bar por encima: baja unos 0,05 bar en frío");
    expect(targetReading(0.9, "bar", t)?.tone).toBe("warning");
    expect(targetReading(undefined, "bar", t)).toBeNull();
    expect(targetReading(1, "bar", null)).toBeNull();
  });
  it("convierte si la ficha va en otra unidad", () => {
    const t = { value: 1, unit: "bar" as const };
    expect(targetReading(14.5, "psi", t)?.text).toBe("En objetivo");
    expect(targetReading(13.5, "psi", t)?.text).toMatch(/^1 psi por debajo/);
  });
});

describe("parada anterior", () => {
  const ev = (id: string, ms: number) => ({ id, event_type: "Pit In", elapsed_ms: ms });
  const withP = (p: number) => ({ ...empty, tyres: { fl: { p } } });
  it("la última anterior con presiones", () => {
    const stops = new Map<string, PitStopData>([
      ["a", withP(0.9)],
      ["b", { ...empty, fuelAddedL: 3 }],
      ["c", withP(1.1)],
    ]);
    const events = [ev("a", 1000), ev("b", 2000), ev("c", 9000), ev("now", 5000)];
    expect(previousWithPressures(events, stops, "now", 5000)?.tyres.fl?.p).toBe(0.9);
    expect(previousWithPressures(events, stops, "c", 9000)?.tyres.fl?.p).toBe(0.9);
    expect(previousWithPressures(events, new Map(), "now", 5000)).toBeNull();
  });
});

describe("consumo de gasolina", () => {
  it("litros por vuelta y vueltas que da la última carga", () => {
    const r = fuelUse([
      { lap: 11, fuelAddedL: 5 },
      { lap: 21, fuelAddedL: 5.4 },
    ]);
    expect(r).toEqual({ perLap: 0.52, laps: 20, litres: 10.4, lastFill: 5.4, lapsPerFill: 10 });
  });
  it("una parada sólo de ruedas no parte el tramo", () => {
    // 6 L tras 10 vueltas y otros 6 tras otras 10, con una parada de ruedas en medio.
    const r = fuelUse([
      { lap: 11, fuelAddedL: 6 },
      { lap: 16, fuelAddedL: null },
      { lap: 21, fuelAddedL: 6 },
    ]);
    expect(r).toMatchObject({ perLap: 0.6, laps: 20, litres: 12 });
  });
  it("sin gasolina apuntada no hay consumo", () => {
    expect(fuelUse([{ lap: 5, fuelAddedL: null }])).toBeNull();
    expect(fuelUse([])).toBeNull();
  });
});

describe("comparar fichas entre sesiones", () => {
  it("media por rueda, con las presiones en la misma unidad", () => {
    const a: PitStopData = { ...empty, tyres: { fl: { in: 90, mid: 85, out: 80, p: 1 } } };
    const b: PitStopData = { ...empty, pressureUnit: "psi", tyres: { fl: { mid: 95, p: 14.5038 } } };
    const r = pitAverages([a, b, empty], "bar");
    expect(r.count).toBe(2);
    expect(r.wheels.fl).toEqual({ temp: 90, p: 1 });
    expect(r.wheels.rr).toEqual({ temp: null, p: null });
    expect(commonUnit([a, b, { ...b }])).toBe("psi");
    expect(commonUnit([])).toBe("bar");
  });
});

describe("juegos de ruedas", () => {
  const set = (id: string, isStart = false): TyreSet => ({
    id,
    name: id.toUpperCase(),
    target: null,
    isStart,
    createdAt: "2026-12-05T10:00:00Z",
  });
  const sets = [set("a", true), set("b"), set("c")];
  const ev = (id: string, ms: number, type = "Pit In") => ({ id, event_type: type, elapsed_ms: ms });
  const events = [ev("p1", 100), ev("o1", 150, "Pit Out"), ev("p2", 300), ev("o2", 350, "Pit Out"), ev("p3", 500)];
  const stops = new Map<string, PitStopData>([
    ["p1", { ...empty, eventId: "p1", tyresChanged: true, tyreSetId: "b" }],
    // Sin cambio de ruedas: sigue el mismo juego aunque diga uno.
    ["p2", { ...empty, eventId: "p2", tyresChanged: false, tyreSetId: "c" }],
    // Se vuelve a montar el A.
    ["p3", { ...empty, eventId: "p3", tyresChanged: true, tyreSetId: "a" }],
  ]);

  it("sigue qué juego lleva el coche en cada tramo", () => {
    const tl = mountTimeline(events, stops, sets);
    expect(tl.get(null)).toBe("a");
    expect(tl.get("p1")).toBe("b");
    expect(tl.get("p2")).toBe("b");
    expect(tl.get("p3")).toBe("a");
  });

  it("la ficha sabe con qué juego entró el coche", () => {
    expect(pitTyreContext(events, stops, sets, "p1")).toEqual({ mounted: sets[0], firstStint: true });
    expect(pitTyreContext(events, stops, sets, "p2")).toEqual({ mounted: sets[1], firstStint: false });
    expect(pitTyreContext(events, stops, sets, "p3").mounted?.id).toBe("b");
  });

  it("un juego borrado o desconocido no cambia lo montado", () => {
    const s2 = new Map(stops);
    s2.set("p1", { ...empty, eventId: "p1", tyresChanged: true, tyreSetId: "borrado" });
    expect(mountTimeline(events, s2, sets).get("p1")).toBe("a");
    expect(mountTimeline(events, stops, []).get(null)).toBeNull();
  });

  it("el resumen dice qué juego se monta", () => {
    expect(pitSummary({ ...empty, tyresChanged: true }, "Juego B")).toContain("Monta Juego B");
    expect(pitSummary({ ...empty, tyresChanged: true })).toContain("Cambio de ruedas");
  });
});
