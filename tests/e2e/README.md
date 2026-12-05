# Pruebas de navegador

Abren Chrome de verdad (con `puppeteer-core`), crean un usuario de prueba en Supabase,
usan la app como lo haría alguien en pista y borran el usuario al terminar.

```bash
npm run build && npx next start -p 3100   # en otra terminal
npm run e2e                               # todas
npm run e2e -- touch land-test            # solo algunas
npm run e2e -- https://virtual-racing-studio-wms.vercel.app   # contra la web publicada
```

| Prueba | Qué comprueba |
|---|---|
| `touch` | Uso con el dedo en móvil: cronómetro, vueltas, eventos, ficha de boxes, sin cobertura |
| `pit-ideas` | Análisis de las fichas de boxes (lecturas, comparación, totales, Excel) |
| `pit-edge` | Casos raros de la ficha: borrador, sin red, datos inválidos, borrar evento |
| `pit-db` | Reglas de la tabla `pit_stops` en la base de datos (RLS y límites) |
| `signout-all` | Cerrar sesión en todos los dispositivos (dos navegadores) |
| `pw-others` | Cambiar la contraseña cierra los demás dispositivos |
| `land-test` | Vista compacta del cronómetro en horizontal, los 8 estilos |
| `track-tools` | Deshacer vuelta, candado, copiar presiones, presión objetivo, consumo, comparar boxes y compartir |
| `bugfixes` | Bugs arreglados en el repaso M-191 (cada comprobación dice su código M-xxx) |
| `audit` | 18 pantallas × 5 tamaños: scroll lateral, botones pequeños, zoom en iOS, errores |
| `perf` | Medición de rendimiento (no entra en `npm run e2e`; lanzarla a mano) |

Necesitan `.env.local` con la URL y la clave pública de Supabase. Chrome: el de Windows, o `CHROME_PATH`.
