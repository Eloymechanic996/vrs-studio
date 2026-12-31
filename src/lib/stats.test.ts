import { describe, expect, it } from "vitest";
import {
  cleanLapIds,
  computeLapStats,
  computeStints,
  formatDelta,
  sectorLapIds,
  splitLaps,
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

describe("un toque de más parte la vuelta en dos", () => {
  const run = (...ms: number[]) => {
    let total = 0;
    return ms.map((t, i) => lap(i + 1, t, (total += t)));
  };
  const pairs = (laps: Lap[]) => splitLaps(laps).map(([a, b]) => [a.lap_number, b.lap_number]);

  it("ni la mitad larga es la mejor vuelta ni la corta cuenta", () => {
    const laps = run(60200, 60000, 45000, 15100, 60300, 60100);
    expect(pairs(laps)).toEqual([[3, 4]]);
    expect(computeLapStats(laps)).toMatchObject({ bestMs: 60000, cleanCount: 4, count: 6 });
    expect(sectorLapIds(laps).has("l3")).toBe(false);
  });

  it("también con pocas vueltas y con la mitad justa", () => {
    expect(computeLapStats(run(60000, 45000, 15000)).bestMs).toBe(60000);
    expect(pairs(run(60000, 60100, 30000, 30050))).toEqual([[3, 4]]);
  });

  it("si el resto de la vuelta acabó en boxes, también", () => {
    const laps = [...run(60000, 60200, 60100, 45000), lap(5, 19000, 244300, "Green Flag", "in")];
    expect(pairs(laps)).toEqual([[4, 5]]);
    expect(computeLapStats(laps).bestMs).toBe(60000);
  });

  it("no se inventa toques: ritmo que baja, vuelta corta a boxes o una primera lenta", () => {
    // La pista se seca: cada vuelta más rápida que la anterior.
    expect(pairs(run(70000, 66000, 62000, 58000, 54000, 50000))).toEqual([]);
    // La de entrada es corta porque la línea está después de la entrada a boxes.
    expect(
      pairs([...run(60000, 60200, 59900), lap(4, 25000, 205100, "Green Flag", "in")]),
    ).toEqual([]);
    // Una primera vuelta lentísima no convierte en mitades a las dos siguientes.
    expect(pairs(run(120000, 60000, 60000))).toEqual([]);
    expect(pairs(run(60000, 60100))).toEqual([]);
  });

  it("un stint que sólo tiene mitades y una buena se mide con la buena", () => {
    const laps = run(60000, 60100, 60200, 45000, 15000, 60300);
    const [, second] = computeStints(laps, [ev("Pit In", 180300), ev("Pit Out", 180400)]);
    expect(second.paceLaps).toBe(1);
    expect(second.bestMs).toBe(60300);
  });
});

describe("se queda en boxes", () => {
  const laps = [lap(1, 50000, 50000), lap(2, 50000, 100000), lap(3, 50000, 400000)];
  const events = [ev("Pit In", 100000), ev("Pit Out", 340000)];

  it("lo que se tardó en rellenar la ficha no es tiempo de parada", () => {
    expect(totalPitTimeMs(events)).toBe(240000);
    const stayed = new Set(["Pit In-100000"]);
    expect(totalPitTimeMs(events, stayed)).toBe(0);
    const stints = computeStints(laps, events, stayed);
    expect(stints.map((s) => [s.pitInMs, s.openedBy])).toEqual([
      [null, null],
      [null, "Pit In-100000"],
    ]);
  });

  it("en el enlace público no se sabe qué se dijo: con el crono parado, tampoco sale", () => {
    const stopped = [ev("Pit In", 100000), ev("Pit Out", 100001)];
    expect(totalPitTimeMs(stopped)).toBe(0);
    expect(computeStints(laps, stopped)).toHaveLength(2);
    expect(computeStints(laps, stopped)[1].pitInMs).toBeNull();
  });
});
