import { describe, expect, it } from "vitest";
import {
  cleanLapIds,
  computeLapStats,
  computeStints,
  formatDelta,
  sectorLapIds,
  theoreticalBestLap,
  totalPitTimeMs,
} from "./stats";
import type { EventType, Lap, LapEvent, TrackState } from "./supabase/types";

function lap(n: number, ms: number, total: number, state: TrackState = "Green Flag", kind = "normal"): Lap {
  return {
    id: `l${n}`,
    session_id: "s",
    lap_number: n,
    lap_time_ms: ms,
    total_time_ms: total,
    track_state: state,
    notes: null,
    created_at: "",
    lap_kind: kind,
  };
}

function ev(type: EventType, ms: number): LapEvent {
  return {
    id: `${type}-${ms}`,
    session_id: "s",
    event_type: type,
    lap_number: null,
    elapsed_ms: ms,
    notes: null,
    created_at: "",
  };
}

describe("computeLapStats", () => {
  it("no toma como mejor una vuelta con bandera", () => {
    const stats = computeLapStats([
      lap(1, 50000, 50000),
      lap(2, 45000, 95000, "Yellow Flag"),
      lap(3, 49000, 144000),
    ]);
    expect(stats.bestId).toBe("l3");
    expect(stats.cleanCount).toBe(2);
  });

  it("ignora vueltas imposibles por doble toque", () => {
    const stats = computeLapStats([
      lap(1, 50000, 50000),
      lap(2, 150, 50150),
      lap(3, 49000, 99150),
      lap(4, 51000, 150150),
    ]);
    expect(stats.bestMs).toBe(49000);
  });

  it("deja fuera una vuelta de salida muy lenta", () => {
    const laps = [lap(1, 70000, 70000), lap(2, 50000, 120000), lap(3, 50500, 170500)];
    expect(cleanLapIds(laps).has("l1")).toBe(false);
    expect(computeLapStats(laps).cleanCount).toBe(2);
  });

  it("sin vueltas verdes usa la más rápida y no calcula media", () => {
    const stats = computeLapStats([lap(1, 60000, 60000, "Safety Car"), lap(2, 55000, 115000, "Red Flag")]);
    expect(stats.bestMs).toBe(55000);
    expect(stats.averageMs).toBeNull();
  });

  it("sin vueltas no falla", () => {
    expect(computeLapStats([]).bestMs).toBeNull();
  });
});

describe("computeStints", () => {
  const laps = [
    lap(1, 50000, 50000),
    lap(2, 50100, 100100),
    lap(3, 50200, 150300),
    lap(4, 60000, 210300, "Pit Lane"),
    lap(5, 50000, 300000),
    lap(6, 50300, 350300),
  ];
  const events = [ev("Pit In", 200000), ev("Pit Out", 250000)];

  it("separa por paradas sin perder la vuelta que acaba durante la parada", () => {
    const stints = computeStints(laps, events);
    expect(stints.map((s) => s.laps.length)).toEqual([4, 2]);
    expect(stints[1].pitInMs).toBe(50000);
  });

  it("numera seguido aunque un tramo no tenga vueltas", () => {
    const stints = computeStints(laps.slice(4), events);
    expect(stints.map((s) => s.index)).toEqual([1]);
  });

  it("calcula el decay con vueltas limpias", () => {
    const stints = computeStints(laps, events);
    expect(stints[0].decayMsPerLap).toBeCloseTo(100);
  });

  it("suma solo paradas completas", () => {
    expect(totalPitTimeMs(events)).toBe(50000);
    expect(totalPitTimeMs([ev("Pit In", 100)])).toBe(0);
  });
});

describe("utilidades", () => {
  it("formatea deltas", () => {
    expect(formatDelta(1234)).toBe("+1.234");
    expect(formatDelta(-50)).toBe("-0.050");
    expect(formatDelta(null)).toBe("—");
  });
  it("vuelta teórica exige todos los sectores", () => {
    expect(theoreticalBestLap([1000, 2000])).toBe(3000);
    expect(theoreticalBestLap([1000, null])).toBeNull();
  });
});

describe("paradas con toques de más", () => {
  it("un doble toque en Pit In no descuadra las paradas siguientes", () => {
    const events = [
      ev("Pit In", 130000),
      ev("Pit In", 130300),
      ev("Pit Out", 160000),
      ev("Pit In", 400000),
      ev("Pit Out", 420000),
    ];
    expect(totalPitTimeMs(events)).toBe(50000);
    const laps = [lap(1, 60000, 60000), lap(2, 70000, 130000), lap(3, 60000, 220000), lap(4, 60000, 280000), lap(5, 60000, 440000)];
    const stints = computeStints(laps, events);
    expect(stints.map((s) => s.pitInMs)).toEqual([null, 30000, 20000]);
  });

  it("un Pit Out sin Pit In se ignora", () => {
    expect(totalPitTimeMs([ev("Pit Out", 1000), ev("Pit In", 5000), ev("Pit Out", 8000)])).toBe(3000);
  });
});

describe("vueltas de salida y de entrada", () => {
  it("no cuentan para la mejor vuelta ni para la media", () => {
    const laps = [
      lap(1, 58000, 58000, "Green Flag", "out"),
      lap(2, 60000, 118000),
      lap(3, 60200, 178200),
      lap(4, 59000, 237200, "Green Flag", "in"),
    ];
    const s = computeLapStats(laps);
    expect(s.bestId).toBe("l2");
    expect(s.averageMs).toBe(60100);
    expect(cleanLapIds(laps).has("l1")).toBe(false);
  });
});

describe("consistencia con pocas vueltas", () => {
  it("con una o dos vueltas no se califica", () => {
    expect(computeLapStats([lap(1, 60000, 60000)]).cv).toBeNull();
    expect(computeLapStats([lap(1, 60000, 60000), lap(2, 60100, 120100)]).cv).toBeNull();
    expect(
      computeLapStats([lap(1, 60000, 60000), lap(2, 60100, 120100), lap(3, 60200, 180300)]).cv,
    ).not.toBeNull();
  });
});

describe("salida y entrada no son ritmo", () => {
  it("un stint con una sola vuelta lanzada no presume de consistencia", () => {
    const laps = [lap(1, 75000, 75000, "Green Flag", "out"), lap(2, 60000, 135000), lap(3, 80000, 215000, "Green Flag", "in")];
    const [stint] = computeStints(laps, []);
    expect(stint.laps).toHaveLength(3);
    expect(stint.paceLaps).toBe(1);
    expect(stint.averageMs).toBe(60000);
  });
  it("sus sectores no cuentan para la vuelta teórica", () => {
    const laps = [lap(1, 75000, 75000, "Green Flag", "out"), lap(2, 60000, 135000), lap(3, 61000, 196000, "Red Flag" as TrackState)];
    expect([...sectorLapIds(laps)]).toEqual(["l2"]);
    expect(sectorLapIds([laps[0]]).size).toBe(1);
  });
});
