import { ImageResponse } from "next/og";

// Imagen que sale al compartir un enlace de la web (WhatsApp, redes…).
export const alt = "VRS Studio · Cronómetro de vueltas y control de competición";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: 80,
          background: "linear-gradient(135deg, #0a0a0a 55%, #7f1d1d)",
          color: "white",
        }}
      >
        <div style={{ display: "flex", fontSize: 88, fontWeight: 700 }}>
          VRS<span style={{ color: "#ef4444", marginLeft: 24 }}>Studio</span>
        </div>
        <div style={{ marginTop: 24, fontSize: 44, color: "#d4d4d4" }}>
          Cronómetro de vueltas y control de competición
        </div>
        <div style={{ marginTop: 40, fontSize: 30, color: "#a3a3a3" }}>
          Karting · Monoplazas · Rally · Turismos · Endurance
        </div>
      </div>
    ),
    size,
  );
}
