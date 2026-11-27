/**
 * Full-screen ASCII ocean background, ported from stackedlol/ascii-sharks (MIT).
 * Fish and sharks are drawn as ASCII glyphs on a 2D canvas — zero dependencies.
 */
import { useEffect, useRef } from "react";
import { OceanEngine } from "./engine";
import type { SharkSpec } from "./world";

const ROSTER: SharkSpec[] = [
  { kind: "classic", size: 1 },
  { kind: "hammerhead", size: 0.85 },
  { kind: "mako", size: 0.7 },
  { kind: "nurse", size: 0.55 },
];

export function AsciiBackground({ dim = false }: { dim?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const engine = new OceanEngine(canvas, ROSTER);
    return () => engine.destroy();
  }, []);

  return (
    <div className="fixed inset-0" aria-hidden="true">
      <canvas
        ref={ref}
        className="absolute inset-0 h-full w-full font-mono"
      />
      {/* Tint the pure-black canvas toward the app's ocean navy and add a vignette */}
      <div className="ocean-tint pointer-events-none absolute inset-0" />
      {dim && <div className="ocean-dim pointer-events-none absolute inset-0" />}
    </div>
  );
}
