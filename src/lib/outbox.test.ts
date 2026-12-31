import { beforeAll, describe, expect, it, vi } from "vitest";

// Sin red: el envío falla como "sin conexión" y todo se queda en la cola.
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => {
    throw new Error("Sin conexión");
  },
}));

const store = new Map<string, string>();

beforeAll(() => {
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  vi.stubGlobal("window", { addEventListener: () => {} });
  vi.stubGlobal("navigator", { onLine: false });
});

function lapOp(id: string) {
  return {
    kind: "lap" as const,
    id,
    sessionId: "s",
    createdAt: "",
    lapTimeMs: 60000,
    totalTimeMs: 60000,
    trackState: "Green Flag" as const,
    notes: null,
    sectors: null,
  };
}

describe("cola sin conexión con dos pestañas", () => {
  it("lo que guarda otra pestaña no se pierde al añadir una vuelta aquí", async () => {
    const { enqueue } = await import("./outbox");
    enqueue(lapOp("A1"));
    // Otra pestaña, con su propia copia, añade B1 al almacenamiento.
    const saved = JSON.parse(store.get("vrs:outbox:v1") ?? "[]");
    store.set("vrs:outbox:v1", JSON.stringify([...saved, lapOp("B1")]));
    enqueue(lapOp("A2"));
    const ids = JSON.parse(store.get("vrs:outbox:v1") ?? "[]").map(
      (o: { id: string }) => o.id,
    );
    expect(ids).toEqual(["A1", "B1", "A2"]);
  });
});

function pitOp(id: string, eventId: string, fuel: number, error?: string) {
  return {
    kind: "pit" as const,
    id,
    sessionId: "s",
    createdAt: "",
    eventId,
    driverComments: null,
    tyres: {},
    pressureUnit: "bar" as const,
    damage: false,
    damageNotes: null,
    fuelAddedL: fuel,
    tyresChanged: false,
    tyreSetId: null,
    error,
  };
}

describe("fichas de parada en la cola", () => {
  it("gana la última ficha guardada y un fallo anterior se descarta", async () => {
    const { enqueuePit, mergePitStops } = await import("./outbox");
    store.set(
      "vrs:outbox:v1",
      JSON.stringify([pitOp("p1", "ev1", 5, "falló")]),
    );
    enqueuePit(pitOp("p2", "ev1", 8));
    const queue = JSON.parse(store.get("vrs:outbox:v1") ?? "[]");
    expect(queue.map((o: { id: string }) => o.id)).toEqual(["p2"]);
    const merged = mergePitStops(
      [{ ...pitOp("x", "ev1", 1), eventId: "ev1" }],
      queue,
      "s",
    );
    expect(merged.stops.get("ev1")?.fuelAddedL).toBe(8);
    expect(merged.pendingIds.has("ev1")).toBe(true);
    expect(merged.failed.size).toBe(0);
  });

  it("quitar un Pit In sin enviar se lleva su ficha", async () => {
    const { removeOp } = await import("./outbox");
    store.set(
      "vrs:outbox:v1",
      JSON.stringify([
        {
          kind: "event",
          id: "ev2",
          sessionId: "s",
          createdAt: "",
          eventType: "Pit In",
          lapNumber: 1,
          elapsedMs: 0,
          notes: null,
        },
        pitOp("p3", "ev2", 3),
        pitOp("p4", "otro", 3),
      ]),
    );
    removeOp("ev2");
    const ids = JSON.parse(store.get("vrs:outbox:v1") ?? "[]").map(
      (o: { id: string }) => o.id,
    );
    expect(ids).toEqual(["p4"]);
  });
});

describe("deshacer una vuelta", () => {
  it("sin enviar: sale de la cola y no hace falta tocar el servidor", async () => {
    const { enqueue, withdrawOp } = await import("./outbox");
    store.set("vrs:outbox:v1", "[]");
    enqueue(lapOp("U1"));
    const remote = vi.fn(async () => true);
    expect(await withdrawOp("U1", remote)).toBe(true);
    expect(remote).not.toHaveBeenCalled();
    expect(JSON.parse(store.get("vrs:outbox:v1") ?? "[]")).toEqual([]);
  });
  it("ya enviada: se borra en el servidor", async () => {
    const { withdrawOp } = await import("./outbox");
    store.set(
      "vrs:outbox:v1",
      JSON.stringify([{ ...lapOp("U2"), synced: true }]),
    );
    const remote = vi.fn(async () => false);
    expect(await withdrawOp("U2", remote)).toBe(false);
    expect(remote).toHaveBeenCalledOnce();
    expect(JSON.parse(store.get("vrs:outbox:v1") ?? "[]")).toEqual([]);
  });
});

describe("datos rechazados", () => {
  it("descartar quita solo lo que tiene error", async () => {
    const { discardFailed } = await import("./outbox");
    store.set(
      "vrs:outbox:v1",
      JSON.stringify([{ ...lapOp("F1"), error: "sesión borrada" }, lapOp("P1"), { ...lapOp("S1"), synced: true }]),
    );
    discardFailed();
    const ids = JSON.parse(store.get("vrs:outbox:v1") ?? "[]").map((o: { id: string }) => o.id);
    expect(ids).toEqual(["P1", "S1"]);
  });
});

describe("juegos de ruedas en la cola", () => {
  it("lo último guardado manda y solo hay un juego de salida", async () => {
    const { mergeTyreSets } = await import("./outbox");
    const server = [
      { id: "a", name: "A", target: null, isStart: true, createdAt: "2026-12-05T10:00:00Z" },
      { id: "b", name: "B", target: null, isStart: false, createdAt: "2026-12-05T10:01:00Z" },
    ];
    const op = (id: string, tyreSetId: string, name: string, isStart: boolean) => ({
      kind: "tyreSet" as const,
      id,
      sessionId: "s",
      createdAt: "2026-12-05T10:02:00Z",
      tyreSetId,
      name,
      targetPressure: 0.95,
      targetUnit: "bar" as const,
      isStart,
    });
    const merged = mergeTyreSets(server, [op("1", "b", "B2", true), op("2", "c", "C", false)], "s");
    expect(merged.sets.map((t) => [t.id, t.name, t.isStart])).toEqual([
      ["a", "A", false],
      ["b", "B2", true],
      ["c", "C", false],
    ]);
    expect(merged.sets[1].target).toEqual({ value: 0.95, unit: "bar" });
    expect([...merged.pendingIds]).toEqual(["b", "c"]);
  });

  it("guardar otra vez un juego pendiente sustituye lo anterior", async () => {
    const { enqueueTyreSet } = await import("./outbox");
    store.set("vrs:outbox:v1", "[]");
    const base = { kind: "tyreSet" as const, sessionId: "s", createdAt: "x", tyreSetId: "t", targetPressure: null, targetUnit: null, isStart: false };
    enqueueTyreSet({ ...base, id: "o1", name: "Uno" });
    enqueueTyreSet({ ...base, id: "o2", name: "Dos" });
    const queue = JSON.parse(store.get("vrs:outbox:v1") ?? "[]");
    expect(queue.filter((o: { kind: string }) => o.kind === "tyreSet").map((o: { name: string }) => o.name)).toEqual(["Dos"]);
  });

  it("cambiar un juego pendiente no lo pone detrás de la ficha que lo usa", async () => {
    const { enqueueTyreSet, enqueuePit } = await import("./outbox");
    store.set("vrs:outbox:v1", "[]");
    const base = { kind: "tyreSet" as const, sessionId: "s", createdAt: "x", tyreSetId: "t", targetPressure: null, targetUnit: null, isStart: false };
    enqueueTyreSet({ ...base, id: "o1", name: "Uno" });
    enqueuePit({ kind: "pit", id: "p1", sessionId: "s", createdAt: "x", eventId: "e1", tyresChanged: true, tyreSetId: "t" } as Parameters<typeof enqueuePit>[0]);
    enqueueTyreSet({ ...base, id: "o2", name: "Dos" });
    const queue = JSON.parse(store.get("vrs:outbox:v1") ?? "[]");
    expect(queue.map((o: { id: string }) => o.id)).toEqual(["o2", "p1"]);
  });
});

describe("setup en la cola", () => {
  const values = (caster: string) => ({ steering: { Caster: caster }, rear_axle: {}, engine: {} });
  const setupOp = (id: string, caster: string, extra: object = {}) => ({
    kind: "setup" as const,
    id,
    sessionId: "s",
    createdAt: "x",
    values: values(caster),
    ...extra,
  });

  it("sin cobertura se queda en el dispositivo, y sólo el último de cada sesión", async () => {
    const { enqueueSetup } = await import("./outbox");
    store.set("vrs:outbox:v1", JSON.stringify([lapOp("V1"), setupOp("otra", "9", { sessionId: "z" })]));
    enqueueSetup(setupOp("a", "1"));
    enqueueSetup(setupOp("b", "2"));
    const queue = JSON.parse(store.get("vrs:outbox:v1") ?? "[]");
    expect(queue.map((o: { id: string }) => o.id)).toEqual(["V1", "otra", "b"]);
  });

  it("al volver a abrir manda lo escrito aquí, y sin nada pendiente, lo del servidor", async () => {
    const { mergeSetup } = await import("./outbox");
    const server = { id: "x", session_id: "s", updated_at: "", ...values("0") };
    expect(mergeSetup(server, [setupOp("a", "1")], "s").values.steering.Caster).toBe("1");
    expect(mergeSetup(server, [setupOp("a", "1")], "otra").values.steering.Caster).toBe("0");
    expect(mergeSetup(null, [], "s")).toEqual({
      values: { steering: {}, rear_axle: {}, engine: {} },
      op: null,
    });
  });
});
