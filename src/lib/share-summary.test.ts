import { describe, expect, it } from "vitest";
import { sessionShareText } from "./share-summary";
import type { Lap } from "@/lib/supabase/types";

const lap = (n: number, ms: number): Lap =>
  ({
    id: `l${n}`,
    session_id: "s",
    lap_number: n,
    lap_time_ms: ms,
    total_time_ms: ms * n,
    track_state: "Green Flag",
    notes: "nota privada",
    created_at: "",
  }) as Lap;

describe("resumen para compartir", () => {
  it("lo esencial, sin notas", () => {
    const text = sessionShareText({
      name: "Entreno",
      circuit: "Zuera",
      date: "2026-12-05",
      laps: [lap(1, 62000), lap(2, 60500), lap(3, 61000)],
      pitIns: 1,
      pitStops: [
        {
          eventId: "e",
          driverComments: "secreto",
          tyres: {},
          pressureUnit: "bar",
          damage: false,
          damageNotes: null,
          fuelAddedL: 5.5,
          tyresChanged: false,
          tyreSetId: null,
        },
      ],
      url: "https://x.app/s/abc",
    });
    expect(text.split("\n")[0]).toBe("🏁 Entreno · Zuera · 05/12/2026");
    expect(text).toContain("3 vueltas · mejor ");
    expect(text).toContain("(V2)");
    expect(text).toContain("1 parada · 5,5 L de gasolina");
    expect(text).toContain("https://x.app/s/abc");
    expect(text).not.toMatch(/nota|secreto/);
  });
  it("sin vueltas ni enlace", () => {
    const text = sessionShareText({ name: "S", circuit: null, date: "2026-01-02", laps: [], pitIns: 0, pitStops: [], url: null });
    expect(text).toBe("🏁 S · 02/01/2026\nAún sin vueltas.");
  });
});
