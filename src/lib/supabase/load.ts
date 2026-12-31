/**
 * Leer de la base sin callarse los fallos. Supabase no lanza errores: devuelve
 * `data: null`, y con un `?? []` detrás la pantalla decía «Aún no hay vueltas»
 * cuando lo que pasaba es que no se habían podido cargar.
 */
type LoadError = { message: string; code?: string };

/** El dato, o un error que acaba en la pantalla de «Algo ha fallado · Reintentar». */
export function must<T>(result: { data: T; error: LoadError | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

/** La tabla aún no existe (migración sin aplicar): no es un fallo de carga. */
export function isMissingTable(error: LoadError | null): boolean {
  return error?.code === "42P01" || error?.code === "PGRST205";
}

const PAGE = 1000;

/**
 * Todas las filas, de mil en mil: la API no da más de mil por petición y las que
 * sobran se pierden sin avisar. La consulta tiene que ir ordenada por algo único.
 */
export async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: LoadError | null }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const rows = must(await page(from, from + PAGE - 1)) ?? [];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}
