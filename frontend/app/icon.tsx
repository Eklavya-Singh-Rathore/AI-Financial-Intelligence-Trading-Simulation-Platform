import { ImageResponse } from "next/og";

export const size = { width: 48, height: 48 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    <div style={{
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      width: "100%",
      height: "100%",
      background: "#fbfaf6",
      border: "2px solid #35533e",
      color: "#35533e",
      fontSize: 32,
    }}>F</div>,
    size,
  );
}
