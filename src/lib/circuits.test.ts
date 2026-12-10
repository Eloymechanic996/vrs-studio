import { describe, expect, it } from "vitest";
import { circuitSummary, circuitTitle, copyOf, formatMeters, newShareToken } from "./circuits";

describe("circuitos", () => {
  it("formatea la longitud con punto de miles", () => {
    expect(formatMeters(3250)).toBe("3.250 m");
    expect(formatMeters(800)).toBe("800 m");
    expect(formatMeters(12500)).toBe("12.500 m");
    expect(formatMeters(null)).toBeNull();
  });
  it("título y resumen", () => {
    expect(circuitTitle({ name: "Calafat", layout_name: "Trazado completo" })).toBe("Calafat · Trazado completo");
    expect(circuitTitle({ name: "Calafat", layout_name: null })).toBe("Calafat");
    expect(circuitSummary({ length_m: 3250, direction: "clockwise", corners_right: 9, corners_left: 7 })).toBe(
      "3.250 m · Horario · 16 curvas",
    );
  });
  it("al copiar no se lleva dueño, enlace ni box", () => {
    const c = copyOf({ name: "X", length_m: 1, user_id: "u", share_token: "t", usual_pit_box: "7" } as never);
    expect(c).toEqual({ name: "X", length_m: 1 });
  });
  it("el enlace es de 16 letras y números", () => {
    expect(newShareToken()).toMatch(/^[A-Za-z0-9]{16}$/);
    expect(newShareToken()).not.toBe(newShareToken());
  });
});
