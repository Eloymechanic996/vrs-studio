import { describe, expect, it } from "vitest";
import { nextQuery, safeNext } from "./safe-next";

describe("adónde volver tras entrar", () => {
  it("acepta un circuito compartido", () => {
    expect(safeNext("/c/AbCdEfGh23456789")).toBe("/c/AbCdEfGh23456789");
  });
  it("cualquier otra cosa lleva a tus sesiones", () => {
    for (const v of ["https://malo.com", "//malo.com", "/c/../settings", "/settings", "/c/abc", "", null, undefined, 42])
      expect(safeNext(v)).toBe("/sessions");
  });
  it("el destino normal no añade nada al enlace", () => {
    expect(nextQuery("/sessions")).toBe("");
    expect(nextQuery("/c/AbCdEfGh23456789")).toBe("next=%2Fc%2FAbCdEfGh23456789");
  });
});
