// Lecciones del curso básico (/curso). Para poner un vídeo en una lección:
// - YouTube: `youtube` con el id del vídeo (lo que va tras «v=» en el enlace).
// - Archivo propio: `src` con la dirección del .mp4.
// Mientras una lección no tenga vídeo, se muestra «Vídeo en preparación».
export type Lesson = {
  slug: string;
  title: string;
  summary: string;
  steps: string[];
  youtube?: string;
  src?: string;
};

export const LESSONS: Lesson[] = [
  {
    slug: "empezar",
    title: "Crear la cuenta e instalar la app",
    summary: "Regístrate con tu correo y añade VRS Studio a la pantalla de inicio del móvil.",
    steps: [
      "Entra en «Crear cuenta», pon tu correo y una contraseña y confirma el correo.",
      "En el iPhone: botón Compartir de Safari → «Añadir a pantalla de inicio».",
      "En Android: menú de Chrome → «Instalar aplicación».",
      "Instalada se abre a pantalla completa y funciona aunque se vaya la cobertura.",
    ],
  },
  {
    slug: "sesion",
    title: "Crear una sesión",
    summary: "Cada tanda, entreno o carrera es una sesión con su circuito, piloto y condiciones.",
    steps: [
      "Pulsa «Nueva sesión» y elige la modalidad (karting, monoplazas, rally…).",
      "Rellena el circuito, el piloto, el tipo (libres, clasificación, carrera…) y el clima.",
      "Si el circuito tiene sectores, indica cuántos para cronometrarlos.",
      "Puedes duplicar una sesión anterior para no volver a escribirlo todo.",
    ],
  },
  {
    slug: "cronometrar",
    title: "Cronometrar vueltas",
    summary: "El cronómetro de pista: vueltas, sectores, estado de pista y vista horizontal.",
    steps: [
      "Pulsa «Iniciar» cuando el coche pase por meta y «Vuelta» en cada paso.",
      "Si te equivocas, pulsa «Deshacer» en el aviso que sale tras marcar.",
      "Cambia el estado de pista (bandera amarilla, safety car…) para marcar las vueltas afectadas.",
      "Gira el móvil: verás los botones grandes, y el candado evita toques sin querer.",
    ],
  },
  {
    slug: "boxes",
    title: "Eventos y paradas en boxes",
    summary: "Apunta Pit In, Pit Out y la ficha de boxes con presiones, temperaturas y gasolina.",
    steps: [
      "Usa los botones rápidos (Pit In, Pit Out…) mientras cronometras.",
      "En la ficha de la parada apunta presiones y temperaturas de cada rueda.",
      "Fija una presión objetivo en caliente y la app te dice cuánto subir o bajar.",
      "Copia las presiones de la parada anterior con un toque.",
    ],
  },
  {
    slug: "analizar",
    title: "Analizar, comparar y compartir",
    summary: "Stints, consistencia, consumo, comparación entre sesiones y resumen para el equipo.",
    steps: [
      "En «Stints» verás las tandas entre paradas, la consistencia y el consumo de gasolina.",
      "La vuelta teórica suma tus mejores sectores.",
      "«Comparar» enfrenta dos sesiones: tiempos, sectores y boxes.",
      "«Compartir» manda el resumen por WhatsApp o crea un enlace público de solo lectura.",
    ],
  },
];
