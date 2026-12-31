import { describe, expect, it } from "vitest";
import { allRows, isMissingTable, must } from "./load";

describe("leer de la base", () => {
  it("un fallo no se convierte en una lista vacía", () => {
    expect(must({ data: [1], error: null })).toEqual([1]);
    expect(() => must({ data: null, error: { message: "fetch failed" } })).toThrow("fetch failed");
  });

  it("trae todas las filas aunque la API sólo dé mil por petición", async () => {
    const rows = Array.from({ length: 2300 }, (_, i) => i);
    const asked: number[] = [];
    const got = await allRows((from, to) => {
      asked.push(from);
      return Promise.resolve({ data: rows.slice(from, to + 1), error: null });
    });
    expect(got).toEqual(rows);
    expect(asked).toEqual([0, 1000, 2000]);
  });

  it("si una página falla, falla todo: una copia a medias parece entera", async () => {
    await expect(
      allRows((from) =>
        Promise.resolve(
          from === 0
            ? { data: Array.from({ length: 1000 }, (_, i) => i), error: null }
            : { data: null, error: { message: "se cortó" } },
        ),
      ),
    ).rejects.toThrow("se cortó");
  });

  it("una tabla que aún no existe no es un fallo de carga", () => {
    expect(isMissingTable({ message: "", code: "PGRST205" })).toBe(true);
    expect(isMissingTable({ message: "fetch failed" })).toBe(false);
    expect(isMissingTable(null)).toBe(false);
  });
});
