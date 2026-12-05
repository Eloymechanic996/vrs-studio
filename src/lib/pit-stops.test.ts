import { describe, expect, it } from "vitest";
import {
  hasContent,
  normalizeTyres,
  numberToField,
  parseDecimal,
  pitSummary,
  tempOrder,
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
