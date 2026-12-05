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
} from "./pit-stops";

const empty = {
  eventId: "e1",
  driverComments: null,
  tyres: {},
  pressureUnit: "bar" as const,
  damage: false,
  damageNotes: null,
  fuelAddedL: null,
  tyresChanged: false,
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
    expect(s).toBe("+5,5 L · Ruedas nuevas · Daños: Alerón delantero · Presiones 0,9/0,95 bar");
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
