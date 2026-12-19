// The "2S" mark for the app icons: bone letters in a square, near-black tile (docs/design/DESIGN.md).
// Plain on purpose: no real organisation's logo.
export function Mark({ size }: { size: number }) {
  return (
    <div
      style={{
        width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center",
        background: "#0E0E0B",
      }}
    >
      <div
        style={{
          display: "flex", alignItems: "center", justifyContent: "center",
          width: size * 0.78, height: size * 0.78, border: `${Math.max(2, Math.round(size * 0.03))}px solid #E9E6DC`,
          background: "#171712", color: "#E9E6DC", fontSize: size * 0.4, fontWeight: 900, letterSpacing: -size * 0.01,
        }}
      >
        2S
      </div>
    </div>
  );
}
