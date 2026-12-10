// Lecciones del curso básico (/curso): los 5 episodios de «VRS Studio · La serie».
// Para cambiar un vídeo:
// - Archivo propio: `src` con la ruta del .mp4 (los de `public/curso/`).
// - YouTube: `youtube` con el id del vídeo (lo que va tras «v=» en el enlace).
// Sin ninguno de los dos se muestra «Vídeo en preparación».
export type Lesson = {
  slug: string;
  title: string;
  summary: string;
  /** Duración en segundos (para mostrarla). */
  seconds?: number;
  steps: string[];
  youtube?: string;
  src?: string;
};

/** 91 → «1:31» */
export function lessonDuration(l: Lesson): string | null {
  if (!l.seconds) return null;
  return `${Math.floor(l.seconds / 60)}:${String(l.seconds % 60).padStart(2, "0")}`;
}

export const LESSONS: Lesson[] = [
  {
    slug: "tu-cuenta",
    title: "Tu cuenta",
    summary: "Crear la cuenta, entrar y recuperar la contraseña. E instalar la app en el móvil.",
    seconds: 91,
    src: "/curso/ep01-tu-cuenta.mp4",
    steps: [
      "Entra en «Crear cuenta», pon tu correo y una contraseña, o usa «Continuar con Google».",
      "La próxima vez que abras la app entras directamente con tus datos.",
      "¿Has olvidado la contraseña? Pon tu correo y te llegará un enlace para recuperarla.",
      "El aviso «Instalar VRS Studio» la añade al móvil o al ordenador para abrirla más rápido y usarla sin conexión.",
    ],
  },
  {
    slug: "hazla-tuya",
    title: "Hazla tuya",
    summary: "Configuración: colores de la app, estilo del cronómetro y tu cuenta.",
    seconds: 56,
    src: "/curso/ep02-hazla-tuya.mp4",
    steps: [
      "Tema: oscuro, claro, automático o «Sol directo», con el máximo contraste para usarla a pleno sol.",
      "Estilo: Racing, Lo-fi, Aviación, Retro, Verde británico, Neón… El cambio se aplica al momento.",
      "Cronómetro: estilo del reloj, semáforo de salida, tiempo mínimo por vuelta, pantalla siempre encendida y vibración al marcar.",
      "Cuenta: cambia tu correo o tu contraseña, cierra sesión en todos tus dispositivos, descarga tus datos o borra la cuenta.",
    ],
  },
  {
    slug: "primera-sesion",
    title: "Primera sesión en pista",
    summary: "Creamos una sesión y sacamos el cronómetro: vueltas, boxes y tiempos a mano.",
    seconds: 89,
    src: "/curso/ep03-primera-sesion.mp4",
    steps: [
      "Pulsa «Nueva sesión», elige «Hoy en pista» y rellena modalidad, tipo y piloto. El circuito lo eliges de tu biblioteca (pestaña Circuitos) y apuntas en qué box estás.",
      "Arriba tienes las pestañas: Tiempos, Stints, Eventos, Setup y Avanzado.",
      "Pulsa «Iniciar» al salir: esa primera vuelta es la de salida. Luego «Vuelta» en cada paso por meta; cada vuelta aparece en la lista y el resumen se actualiza.",
      "Al entrar a boxes pulsa «Pit In»: la vuelta se cierra como vuelta de entrada. Las de salida y entrada no cuentan para la mejor vuelta ni la media.",
      "Pit In abre la ficha de boxes: presiones y temperaturas, estado del coche, gasolina, cambio de ruedas y si vuelve a salir. Si se queda, el crono se para hasta la próxima salida.",
      "En «Manual» metes los tiempos uno a uno o pegas una lista entera de golpe.",
      "El reloj tiene varios estilos: clásico, pizarra de boxes, cronógrafo…",
    ],
  },
  {
    slug: "stints-eventos-setup",
    title: "Stints, eventos y setup",
    summary: "Todo lo que pasa en una sesión, más allá del tiempo.",
    seconds: 106,
    src: "/curso/ep04-stints-eventos-setup.mp4",
    steps: [
      "Stints: cada tanda entre paradas, con su mejor vuelta, media y consistencia.",
      "Juegos de ruedas: créalos en Stints con su presión objetivo, elige con cuál sales y, al cambiar ruedas en boxes, cuál montas.",
      "Eventos: paradas, banderas y safety car, con la ficha de cada parada.",
      "Setup: apunta los reglajes. En karting, dirección, eje trasero y motor; en rally, tren delantero, trasero y motor.",
      "Si preparas la sesión otro día, cuando llegue pulsa «Estoy en pista hoy».",
    ],
  },
  {
    slug: "compara",
    title: "Compara tus sesiones",
    summary: "Condiciones de pista, comparación entre dos sesiones y evolución de tiempos.",
    seconds: 79,
    src: "/curso/ep05-compara.mp4",
    steps: [
      "Las sesiones preparadas salen en «Próximas sesiones»; el resto, en el historial.",
      "Si la sesión es de hoy, te pide las condiciones: clima y temperatura del aire y de la pista.",
      "Pulsa «Comparar» y elige la sesión A y la sesión B.",
      "Verás la diferencia en mejor vuelta, media y consistencia, la evolución de tiempos y la comparación vuelta a vuelta.",
    ],
  },
];
