// Crop illustrations at a growth stage (0 = sprout … 5 = ready to harvest).
// Rendered, not flat: leaves are lit top-to-bottom with a vein and a stalk, fruit is lit by a
// radial light with a rim and a soft shadow, and the soil is a graded mound with ambient shade.
// Every crop shares the same grammar so a page of them reads as one set.
import { useId } from "react";
import type { ArtKind } from "@/domain/library";

/* ---------- leaf shapes (drawn from the stalk at 0,0 towards +x) ---------- */
type LeafShape = "lens" | "broad" | "palmate" | "compound" | "wavy";
const LEAF_PATH: Record<Exclude<LeafShape, "compound">, string> = {
  lens: "M0 0 C3 -8 13 -10 22 -4 C25 -1.5 24 2 21 4 C14 9 4 7 0 0Z",
  broad: "M0 0 C2 -9 12 -12 20 -7 C25 -3 24 5 18 8 C11 11 3 8 0 0Z",
  wavy: "M0 0 C2 -8 9 -11 14 -9 C16 -11 19 -10 19 -7 C23 -6 24 -2 21 0 C24 3 22 7 18 7 C16 10 12 9 11 7 C6 9 2 6 0 0Z",
  palmate: "M0 0 C1 -5 4 -9 9 -8 C10 -12 16 -13 18 -9 C23 -9 26 -4 23 -1 C26 3 23 8 18 7 C16 11 10 10 9 7 C4 8 1 5 0 0Z",
};

type Tone = [string, string, string]; // light, mid, dark
const TONES = {
  fresh: ["#b4e08f", "#5fa84f", "#2f7a3a"] as Tone,
  deep: ["#9ed283", "#4b9447", "#246a33"] as Tone,
  olive: ["#c0dd8c", "#6ea24c", "#3d7332"] as Tone,
};

interface Look {
  leaf: LeafShape;
  tone: Tone;
  flower: { petal: string; center: string } | null;
  fruit: (s: number, id: string) => React.ReactNode;
  spots: [number, number][];
  canopy: number;
  /** Height multiplier: bush crops sit low. */
  tall?: number;
}

function Leaf({ x, y, angle, size, shape, id, stalk = true }: { x: number; y: number; angle: number; size: number; shape: LeafShape; id: string; stalk?: boolean }) {
  if (shape === "compound") {
    // A tomato leaf: a petiole carrying three leaflets.
    return (
      <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${size})`}>
        <path d="M0 0 C6 -1 12 -1 18 -0.5" stroke={`url(#${id}-stem)`} strokeWidth={1.1} strokeLinecap="round" fill="none" />
        <g transform="translate(6 -0.5) rotate(-40) scale(0.55)"><path d={LEAF_PATH.wavy} fill={`url(#${id}-leaf)`} /></g>
        <g transform="translate(7 0) rotate(40) scale(0.55)"><path d={LEAF_PATH.wavy} fill={`url(#${id}-leaf)`} /></g>
        <g transform="translate(14 -0.5) rotate(-5) scale(0.7)">
          <path d={LEAF_PATH.wavy} fill={`url(#${id}-leaf)`} />
          <path d="M0 0 L17 -1" stroke="#fff" strokeWidth={0.6} opacity={0.35} strokeLinecap="round" />
        </g>
      </g>
    );
  }
  const d = LEAF_PATH[shape];
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${size})`}>
      {stalk && <path d="M-3 0.5 C-1.5 0.2 -0.5 0 0 0" stroke={`url(#${id}-stem)`} strokeWidth={1.2} strokeLinecap="round" fill="none" />}
      <path d={d} fill={`url(#${id}-leaf)`} />
      <path d="M0 0 C7 -1 14 -1.5 21 -1" stroke="#fff" strokeWidth={0.7} opacity={0.38} strokeLinecap="round" fill="none" />
      <path d="M6 -0.8 L9 -5 M11 -1.2 L15 -6 M7 -0.4 L10 3.5 M12 -0.8 L16 3.8" stroke="#fff" strokeWidth={0.4} opacity={0.22} strokeLinecap="round" />
    </g>
  );
}

function Flower({ x, y, petal, center, s = 1 }: { x: number; y: number; petal: string; center: string; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      {[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx={0} cy={-2.9} rx={1.7} ry={2.5} fill={petal} transform={`rotate(${a})`} />)}
      {[0, 72, 144, 216, 288].map((a) => <ellipse key={`h${a}`} cx={0} cy={-3.6} rx={0.7} ry={1.1} fill="#fff" opacity={0.45} transform={`rotate(${a})`} />)}
      <circle r={1.5} fill={center} />
      <circle r={0.6} cx={-0.4} cy={-0.4} fill="#fff" opacity={0.5} />
    </g>
  );
}

/* ---------- fruit helpers ---------- */
const rim = (d: string) => <path d={d} fill="none" stroke="#fff" strokeWidth={0.9} opacity={0.32} strokeLinecap="round" />;
const cap = (color: string, w = 5) => (
  <path d={`M0 0 C${w * 0.5} -${w * 0.6} ${w} -${w * 0.2} ${w} ${w * 0.1} C${w * 0.6} ${w * 0.25} ${w * 0.25} ${w * 0.35} 0 ${w * 0.5} C-${w * 0.25} ${w * 0.35} -${w * 0.6} ${w * 0.25} -${w} ${w * 0.1} C-${w} -${w * 0.2} -${w * 0.5} -${w * 0.6} 0 0Z`} fill={color} />
);
const stemlet = (color: string, h = 3) => <path d={`M0 0.5 C0.3 -${h * 0.4} -0.3 -${h * 0.8} 0 -${h}`} stroke={color} strokeWidth={1.3} strokeLinecap="round" fill="none" />;

type FruitKind = "tomato" | "cucumber" | "habanero" | "aubergine" | "african-eggplant" | "okra" | "bean" | "pea" | "pepper" | "courgette";
type RosetteKind = "lettuce" | "kale" | "cabbage" | "leafy" | "chard";
type RootKind = "carrot" | "beetroot" | "radish" | "onion";
const ROSETTES: readonly string[] = ["lettuce", "kale", "cabbage", "leafy", "chard"];
const ROOTS: readonly string[] = ["carrot", "beetroot", "radish", "onion"];

const LOOKS: Record<FruitKind, Look> = {
  bean: {
    leaf: "broad",
    tone: TONES.fresh,
    canopy: 1.0,
    flower: { petal: "#f4f0fb", center: "#c9b8e8" },
    tall: 0.72,
    spots: [[-17, 20], [15, 16], [-19, 34], [18, 32]],
    fruit: (s, id) => (
      <g transform={`scale(${s})`} filter={`url(#${id}-drop)`}>
        <path d="M-1.6 0 C-3 6 -3.4 13 -1.4 19 C-0.6 20.6 0.9 20.4 1.4 18.8 C2.8 13 2.6 6 1.6 0Z" fill={`url(#${id}-bean)`} />
        <path d="M-0.6 3 C-1.3 8 -1.3 13 -0.5 17" stroke="#fff" strokeWidth={0.7} opacity={0.4} strokeLinecap="round" fill="none" />
        <circle cx={0} cy={0.2} r={1.5} fill="#2f7a3a" />
      </g>
    ),
  },
  pea: {
    leaf: "lens",
    tone: TONES.fresh,
    canopy: 0.85,
    flower: { petal: "#ffffff", center: "#e6efd9" },
    spots: [[-12, 22], [11, 18], [-3, 36], [13, 38]],
    fruit: (s, id) => (
      <g transform={`scale(${s}) rotate(18)`} filter={`url(#${id}-drop)`}>
        <path d="M0 0 C4.5 3 5 11 0.6 15.5 C-0.2 13 -2.6 8 -2.4 4 C-2.2 2 -1.2 0.6 0 0Z" fill={`url(#${id}-pea)`} />
        {[4.4, 7.6, 10.8].map((cy) => <circle key={cy} cx={0.9} cy={cy} r={1.25} fill="#fff" opacity={0.28} />)}
        <path d="M-1.6 0.6 C-0.6 -0.8 0.8 -0.8 1.6 0.4" stroke="#2f7a3a" strokeWidth={1.2} strokeLinecap="round" fill="none" />
      </g>
    ),
  },
  pepper: {
    leaf: "lens",
    tone: TONES.deep,
    canopy: 1.1,
    flower: { petal: "#fbfbf1", center: "#d8cf45" },
    spots: [[-15, 26], [13, 24], [-3, 44]],
    fruit: (s, id) => (
      <g transform={`scale(${s})`} filter={`url(#${id}-drop)`}>
        <path d="M-6.5 5 C-7.5 1.5 -3.5 1 -2 3 C-1 1 1 1 2 3 C3.5 1 7.5 1.5 6.5 5 C8 10 6.5 17 4 19.5 C2.5 21 1 20.5 0 19.6 C-1 20.5 -2.5 21 -4 19.5 C-6.5 17 -8 10 -6.5 5Z" fill={`url(#${id}-pepper)`} />
        <path d="M-3.4 6 C-4.4 10 -4 14.5 -2.8 17" stroke="#fff" strokeWidth={1.5} opacity={0.32} strokeLinecap="round" fill="none" />
        {rim("M4.8 6 C6.2 10 5.6 15 3.8 18")}
        {cap("#2f7a3a", 3.6)}
        {stemlet("#2f7a3a", 3.4)}
      </g>
    ),
  },
  courgette: {
    leaf: "palmate",
    tone: TONES.deep,
    canopy: 1.25,
    tall: 0.55,
    flower: { petal: "#f7c948", center: "#dc8f12" },
    spots: [[-20, 30], [-12, 38], [22, 36]],
    fruit: (s, id) => (
      <g transform={`scale(${s * 1.15}) rotate(-75)`} filter={`url(#${id}-drop)`}>
        <path d="M-3.4 0 C-4.6 7 -4.8 15 -3.6 22 C-2 25 2 25 3.6 22 C4.8 15 4.6 7 3.4 0Z" fill={`url(#${id}-courg)`} />
        <path d="M-1.6 3 C-2.4 10 -2.4 16 -1.6 21" stroke="#cfe9b4" strokeWidth={0.9} strokeLinecap="round" opacity={0.6} />
        {rim("M2.8 2 C3.9 9 3.9 16 3 21")}
        <path d="M-3.2 0.4 L-1.6 -2.6 L0 0 L1.6 -2.6 L3.2 0.4Z" fill="#2f7a3a" />
        <circle cx={0} cy={24.2} r={1.5} fill="#f0c94d" />
      </g>
    ),
  },
  tomato: {
    leaf: "compound",
    tone: TONES.fresh,
    canopy: 1.15,
    flower: { petal: "#f8d84f", center: "#e0931a" },
    spots: [[-15, 30], [13, 24], [-4, 46], [16, 48]],
    fruit: (s, id) => (
      <g transform={`scale(${s})`} filter={`url(#${id}-drop)`}>
        <circle cx={0} cy={8} r={8} fill={`url(#${id}-tomato)`} />
        <circle cx={-3} cy={4.5} r={2.2} fill="#fff" opacity={0.42} />
        {rim("M5.5 2.8 A7 7 0 0 1 7.6 9")}
        <g transform="translate(0 1.4)">{cap("#2f7a3a", 4.4)}</g>
        {stemlet("#2f7a3a", 3)}
      </g>
    ),
  },
  cucumber: {
    leaf: "palmate",
    tone: TONES.deep,
    canopy: 1.0,
    flower: { petal: "#f7c948", center: "#dc8f12" },
    spots: [[-18, 22], [15, 30], [-2, 46]],
    fruit: (s, id) => (
      <g transform={`scale(${s})`} filter={`url(#${id}-drop)`}>
        <path d="M-4.6 0 C-6.4 9 -5.9 20 -3.4 29 C-1.7 32.5 1.7 32.5 3.4 29 C5.9 20 6.4 9 4.6 0Z" fill={`url(#${id}-cuke)`} />
        <path d="M-2.4 4 C-3.6 13 -3.3 20 -2.2 26" stroke="#d6f2bf" strokeWidth={1} strokeLinecap="round" opacity={0.75} />
        {[[-1.4, 8], [0.6, 14], [-0.8, 21], [1.4, 25]].map(([cx, cy], i) => <circle key={i} cx={cx} cy={cy} r={0.6} fill="#e7f7d6" opacity={0.8} />)}
        {rim("M3.8 3 C5.4 11 5.4 20 3.4 28")}
        <circle cx={0} cy={0.3} r={2.2} fill="#2f7a3a" />
      </g>
    ),
  },
  habanero: {
    leaf: "lens",
    tone: TONES.fresh,
    canopy: 1.05,
    flower: { petal: "#fbfbf1", center: "#d8cf45" },
    spots: [[-16, 26], [13, 24], [-5, 44], [17, 46]],
    fruit: (s, id) => (
      <g transform={`scale(${s})`} filter={`url(#${id}-drop)`}>
        <path d="M0 2 C7.5 2 9.5 8 7.5 13 C6.5 17.5 3 21 0 21 C-3 21 -6.5 17.5 -7.5 13 C-9.5 8 -7.5 2 0 2Z" fill={`url(#${id}-hab)`} />
        <path d="M-1.8 5 C-3 9 -2.8 14 -1.5 17" stroke="#fff" strokeWidth={1.4} opacity={0.3} strokeLinecap="round" fill="none" />
        {rim("M5 5 C7.5 9 7 14 4.5 18")}
        {cap("#2f7a3a", 4)}
        {stemlet("#2f7a3a", 3.2)}
      </g>
    ),
  },
  aubergine: {
    leaf: "wavy",
    tone: TONES.olive,
    canopy: 1.15,
    flower: { petal: "#b89ad9", center: "#f0c419" },
    spots: [[-16, 26], [14, 28], [-1, 46]],
    fruit: (s, id) => (
      <g transform={`scale(${s})`} filter={`url(#${id}-drop)`}>
        <path d="M0 2 C5.5 3 7 10 6.5 17 C6 24.5 -6 24.5 -6.5 17 C-7 10 -5.5 3 0 2Z" fill={`url(#${id}-aub)`} />
        <path d="M-2.8 6 C-4 10 -4 15 -2.8 19" stroke="#fff" strokeWidth={1.6} opacity={0.22} strokeLinecap="round" fill="none" />
        {rim("M4.2 5 C6.2 10 6.2 16 4.6 21")}
        {cap("#3d7332", 5)}
        {stemlet("#3d7332", 3.2)}
      </g>
    ),
  },
  "african-eggplant": {
    leaf: "broad",
    tone: TONES.olive,
    canopy: 1.1,
    flower: { petal: "#eadff8", center: "#e8c22a" },
    spots: [[-16, 26], [14, 28], [-1, 46]],
    fruit: (s, id) => (
      <g transform={`scale(${s})`} filter={`url(#${id}-drop)`}>
        <circle cx={0} cy={8.5} r={7.5} fill={`url(#${id}-afr)`} />
        <path d="M-3.5 2.6 C-4.2 7 -4.2 11 -3.4 14.8 M0 1.4 C-0.4 7 -0.4 11 0 15.8 M3.5 2.6 C4.2 7 4.2 11 3.4 14.8" stroke="#a8963f" strokeWidth={0.7} fill="none" opacity={0.45} />
        <circle cx={-2.8} cy={5.2} r={2} fill="#fff" opacity={0.45} />
        {rim("M5.2 3.6 A6.8 6.8 0 0 1 7 9.6")}
        {cap("#3d7332", 4.2)}
        {stemlet("#3d7332", 2.8)}
      </g>
    ),
  },
  okra: {
    leaf: "palmate",
    tone: TONES.deep,
    canopy: 0.9,
    flower: { petal: "#f7ef9b", center: "#8a2237" },
    spots: [[-14, 18], [13, 14], [0, 34]],
    fruit: (s, id) => (
      <g transform={`scale(${s})`} filter={`url(#${id}-drop)`}>
        <path d="M0 -21 C4.4 -14 5.6 -5 4.3 1 L-4.3 1 C-5.6 -5 -4.4 -14 0 -21Z" fill={`url(#${id}-okra)`} />
        <path d="M-1.9 -12 L-2.2 0.5 M1.9 -12 L2.2 0.5" stroke="#4e8f36" strokeWidth={0.6} opacity={0.55} />
        {rim("M1.2 -17 C3.6 -12 4.4 -6 3.8 0")}
        <path d="M-4.3 1 C-2.6 3.9 2.6 3.9 4.3 1 C2.5 2 -2.5 2 -4.3 1Z" fill="#2f7a3a" />
      </g>
    ),
  },
};

/* ---------- lettuce: a layered rosette ---------- */
function Lettuce({ stage, id, kind = "lettuce" }: { stage: number; id: string; kind?: RosetteKind }) {
  const R = [0, 9, 14, 19, 23, 26][stage]! * (kind === "kale" || kind === "chard" ? 1.08 : 1);
  const rings = stage < 2 ? 1 : stage < 4 ? 2 : 3;
  // Upright crops (kale, chard) hold long leaves up; heading crops close into a ball.
  const tall = kind === "kale" || kind === "chard" ? 1.5 : kind === "leafy" ? 1.2 : 1;
  const slim = kind === "kale" || kind === "chard" ? 0.62 : kind === "leafy" ? 0.8 : 1;
  return (
    <g transform="translate(50 99)">
      {Array.from({ length: rings }).map((_, ring) => {
        const rr = R * (1 - ring * 0.3);
        const n = 7 - ring;
        return Array.from({ length: n }).map((__, i) => {
          const a = -Math.PI * (0.08 + (0.84 * i) / (n - 1));
          const cx = Math.cos(a) * rr * 0.72;
          const cy = Math.sin(a) * rr * 0.62 * tall - rr * 0.1;
          const rot = (a * 180) / Math.PI + 90;
          const w = rr * slim;
          const d =
            kind === "kale"
              ? `M0 ${rr * 0.5} C${-w * 0.5} ${rr * 0.3} ${-w * 0.75} ${rr * 0.05} ${-w * 0.55} ${-rr * 0.1} C${-w * 0.8} ${-rr * 0.25} ${-w * 0.6} ${-rr * 0.45} ${-w * 0.35} ${-rr * 0.45} C${-w * 0.4} ${-rr * 0.65} ${w * 0.4} ${-rr * 0.65} ${w * 0.35} ${-rr * 0.45} C${w * 0.6} ${-rr * 0.45} ${w * 0.8} ${-rr * 0.25} ${w * 0.55} ${-rr * 0.1} C${w * 0.75} ${rr * 0.05} ${w * 0.5} ${rr * 0.3} 0 ${rr * 0.5}Z`
              : `M0 ${rr * 0.5} C${-w * 0.6} ${rr * 0.3} ${-w * 0.62} ${-rr * 0.3} ${-w * 0.3} ${-rr * 0.5} C${-w * 0.15} ${-rr * 0.62} ${w * 0.15} ${-rr * 0.62} ${w * 0.3} ${-rr * 0.5} C${w * 0.62} ${-rr * 0.3} ${w * 0.6} ${rr * 0.3} 0 ${rr * 0.5}Z`;
          return (
            <g key={`${ring}-${i}`} transform={`translate(${cx} ${cy}) rotate(${rot})`}>
              <path d={d} fill="#000" opacity={0.07} transform="translate(0.8 0.9)" />
              <path d={d} fill={`url(#${id}-lett${ring})`} />
              <path d={`M0 ${rr * 0.45} C${-rr * 0.05} ${rr * 0.1} ${-rr * 0.05} ${-rr * 0.2} 0 ${-rr * 0.45}`} stroke={kind === "chard" ? "#d6336c" : "#fff"} strokeWidth={rr * (kind === "chard" ? 0.07 : 0.045)} opacity={kind === "chard" ? 0.9 : 0.4} strokeLinecap="round" fill="none" />
            </g>
          );
        });
      })}
      {kind === "cabbage" && stage >= 3 && (
        <g>
          <circle cx={0} cy={-R * 0.42} r={R * (stage === 3 ? 0.3 : stage === 4 ? 0.42 : 0.52)} fill={`url(#${id}-head)`} />
          <path d={`M${-R * 0.3} ${-R * 0.5} C${-R * 0.1} ${-R * 0.75} ${R * 0.15} ${-R * 0.7} ${R * 0.32} ${-R * 0.42}`} stroke="#fff" strokeWidth={R * 0.035} opacity={0.5} fill="none" strokeLinecap="round" />
          <path d={`M${-R * 0.12} ${-R * 0.2} C${-R * 0.02} ${-R * 0.45} ${R * 0.05} ${-R * 0.6} ${R * 0.02} ${-R * 0.8}`} stroke="#fff" strokeWidth={R * 0.03} opacity={0.35} fill="none" strokeLinecap="round" />
        </g>
      )}
    </g>
  );
}

/* ---------- root crops: a tuft of leaves over a shoulder showing above the soil ---------- */
function Root({ stage, id, kind }: { stage: number; id: string; kind: RootKind }) {
  const grow = [0, 0.35, 0.55, 0.75, 0.9, 1][stage]!;
  const n = [0, 3, 4, 5, 6, 7][stage]!;
  const len = { carrot: 30, beetroot: 26, radish: 20, onion: 40 }[kind] * (0.45 + grow * 0.55);
  const shoulder = { carrot: 6.5, beetroot: 10, radish: 7.5, onion: 9.5 }[kind] * grow;
  const leaves = Array.from({ length: n }, (_, i) => {
    const t = n === 1 ? 0.5 : i / (n - 1);
    const spread = kind === "onion" ? 34 : kind === "carrot" ? 70 : 96;
    const angle = -90 + (t - 0.5) * spread;
    const l = len * (1 - Math.abs(t - 0.5) * 0.35);
    if (kind === "onion") {
      return <path key={i} d={`M0 0 C${-1.6} ${-l * 0.4} ${-1.2} ${-l * 0.8} 0 ${-l} C${1.2} ${-l * 0.8} ${1.6} ${-l * 0.4} 0 0Z`} fill={`url(#${id}-leaf)`} transform={`rotate(${angle + 90})`} />;
    }
    if (kind === "carrot") {
      // Feathery: a stalk with pairs of small leaflets.
      return (
        <g key={i} transform={`rotate(${angle + 90})`}>
          <path d={`M0 0 L0 ${-l}`} stroke={`url(#${id}-stem)`} strokeWidth={1} strokeLinecap="round" />
          {[0.35, 0.55, 0.75, 0.95].map((f) => (
            <g key={f} transform={`translate(0 ${-l * f})`}>
              <ellipse cx={-3.2} cy={-1} rx={3.4} ry={1.5} fill={`url(#${id}-leaf)`} transform="rotate(-28)" />
              <ellipse cx={3.2} cy={-1} rx={3.4} ry={1.5} fill={`url(#${id}-leaf)`} transform="rotate(28)" />
            </g>
          ))}
        </g>
      );
    }
    const w = l * (kind === "beetroot" ? 0.3 : 0.34);
    return (
      <g key={i} transform={`rotate(${angle + 90})`}>
        <path d={`M0 0 L0 ${-l * 0.45}`} stroke={kind === "beetroot" ? "#b0204f" : `url(#${id}-stem)`} strokeWidth={1.3} strokeLinecap="round" />
        <path d={`M0 ${-l * 0.32} C${-w} ${-l * 0.45} ${-w} ${-l * 0.9} 0 ${-l} C${w} ${-l * 0.9} ${w} ${-l * 0.45} 0 ${-l * 0.32}Z`} fill={`url(#${id}-leaf)`} />
        <path d={`M0 ${-l * 0.36} L0 ${-l * 0.92}`} stroke={kind === "beetroot" ? "#d6336c" : "#fff"} strokeWidth={0.7} opacity={kind === "beetroot" ? 0.85 : 0.4} strokeLinecap="round" />
      </g>
    );
  });
  return (
    <g transform="translate(50 99.5)">
      {leaves}
      {stage >= 2 && (
        <g filter={`url(#${id}-drop)`}>
          <ellipse cx={0} cy={kind === "onion" ? -shoulder * 0.45 : 0} rx={shoulder} ry={shoulder * (kind === "carrot" ? 0.55 : kind === "onion" ? 0.85 : 0.72)} fill={`url(#${id}-${kind})`} />
          <ellipse cx={-shoulder * 0.35} cy={(kind === "onion" ? -shoulder * 0.45 : 0) - shoulder * 0.28} rx={shoulder * 0.28} ry={shoulder * 0.14} fill="#fff" opacity={0.4} transform={`rotate(-20 ${-shoulder * 0.35} ${-shoulder * 0.28})`} />
        </g>
      )}
    </g>
  );
}

function Seedling({ id }: { id: string }) {
  return (
    <g>
      <path d="M50 100 C50 94 50 90 50 86" stroke={`url(#${id}-stem)`} strokeWidth={2} strokeLinecap="round" fill="none" />
      <Leaf x={50} y={87} angle={-158} size={0.5} shape="lens" id={id} stalk={false} />
      <Leaf x={50} y={87} angle={-22} size={0.5} shape="lens" id={id} stalk={false} />
    </g>
  );
}

export function CropArt({ kind, stage = 5, size = 96, title }: { kind: ArtKind | null; stage?: number; size?: number; title?: string }) {
  const id = `ca${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const st = Math.max(0, Math.min(5, Math.round(stage)));
  const fruitLook = kind && kind in LOOKS ? LOOKS[kind as FruitKind] : null;
  const tone = fruitLook ? fruitLook.tone : kind === "kale" ? (["#8fbf9a", "#3f7f5a", "#1f5540"] as Tone) : kind === "onion" ? (["#a9d6a0", "#5a9e63", "#2f7a48"] as Tone) : kind === "leafy" || kind === "chard" || kind === "beetroot" ? TONES.deep : TONES.fresh;
  const ROSETTE_TONES: Record<RosetteKind, [string, string][]> = {
    lettuce: [["#4e9a46", "#79c466"], ["#79c05f", "#a8dd8a"], ["#a3d684", "#d0efb0"]],
    kale: [["#27644a", "#4c9070"], ["#34795a", "#63a684"], ["#4c9070", "#86c0a0"]],
    cabbage: [["#3f8a5c", "#6fb58a"], ["#62a983", "#96cfae"], ["#8cc8a6", "#bfe6cf"]],
    leafy: [["#2f7a3a", "#559e4c"], ["#458f44", "#72b862"], ["#62aa58", "#93cf7e"]],
    chard: [["#2f7a3a", "#559e4c"], ["#458f44", "#72b862"], ["#62aa58", "#93cf7e"]],
  };
  const rosetteTones = ROSETTE_TONES[(kind && ROSETTES.includes(kind) ? kind : "lettuce") as RosetteKind];
  const defs = (
    <defs>
      <linearGradient id={`${id}-leaf`} x1="0" y1="-1" x2="0.3" y2="1">
        <stop offset="0" stopColor={tone[0]} />
        <stop offset="0.45" stopColor={tone[1]} />
        <stop offset="1" stopColor={tone[2]} />
      </linearGradient>
      <linearGradient id={`${id}-stem`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#6aa655" /><stop offset="1" stopColor="#3f8a42" /></linearGradient>
      <linearGradient id={`${id}-soil`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#b07e58" /><stop offset="1" stopColor="#6c4530" /></linearGradient>
      <radialGradient id={`${id}-soilhi`} cx="0.5" cy="0.3" r="0.6"><stop offset="0" stopColor="#c89a74" stopOpacity="0.9" /><stop offset="1" stopColor="#c89a74" stopOpacity="0" /></radialGradient>
      <radialGradient id={`${id}-ao`} cx="0.5" cy="0.5" r="0.5"><stop offset="0" stopColor="#2a1a10" stopOpacity="0.45" /><stop offset="1" stopColor="#2a1a10" stopOpacity="0" /></radialGradient>
      <radialGradient id={`${id}-tomato`} cx="0.35" cy="0.3" r="0.8"><stop offset="0" stopColor="#ff7a5c" /><stop offset="0.55" stopColor="#e2432f" /><stop offset="1" stopColor="#9c2419" /></radialGradient>
      <linearGradient id={`${id}-cuke`} x1="0" y1="0" x2="1" y2="0.3"><stop offset="0" stopColor="#5fae55" /><stop offset="0.5" stopColor="#3a8c43" /><stop offset="1" stopColor="#245f2f" /></linearGradient>
      <radialGradient id={`${id}-hab`} cx="0.35" cy="0.3" r="0.85"><stop offset="0" stopColor="#ffb547" /><stop offset="0.55" stopColor="#f2841c" /><stop offset="1" stopColor="#b7540b" /></radialGradient>
      <radialGradient id={`${id}-aub`} cx="0.35" cy="0.3" r="0.85"><stop offset="0" stopColor="#8a5aa8" /><stop offset="0.5" stopColor="#4d2266" /><stop offset="1" stopColor="#24103a" /></radialGradient>
      <radialGradient id={`${id}-afr`} cx="0.35" cy="0.3" r="0.85"><stop offset="0" stopColor="#f8f0c0" /><stop offset="0.55" stopColor="#e4d68e" /><stop offset="1" stopColor="#b9a24e" /></radialGradient>
      <linearGradient id={`${id}-okra`} x1="0" y1="0" x2="1" y2="0.2"><stop offset="0" stopColor="#d6efb0" /><stop offset="0.5" stopColor="#a9d77e" /><stop offset="1" stopColor="#6ea84f" /></linearGradient>
      <linearGradient id={`${id}-bean`} x1="0" y1="0" x2="1" y2="0.2"><stop offset="0" stopColor="#e3f3b8" /><stop offset="0.5" stopColor="#bfe08a" /><stop offset="1" stopColor="#8fbf5e" /></linearGradient>
      <linearGradient id={`${id}-pea`} x1="0" y1="0" x2="1" y2="0.3"><stop offset="0" stopColor="#bfe89a" /><stop offset="0.55" stopColor="#86c862" /><stop offset="1" stopColor="#55993f" /></linearGradient>
      <radialGradient id={`${id}-pepper`} cx="0.35" cy="0.3" r="0.85"><stop offset="0" stopColor="#ff6b5a" /><stop offset="0.55" stopColor="#d92f27" /><stop offset="1" stopColor="#8e1a16" /></radialGradient>
      <linearGradient id={`${id}-courg`} x1="0" y1="0" x2="1" y2="0.2"><stop offset="0" stopColor="#a8d98a" /><stop offset="0.5" stopColor="#6fb35a" /><stop offset="1" stopColor="#3f8a3c" /></linearGradient>
      <radialGradient id={`${id}-carrot`} cx="0.35" cy="0.3" r="0.9"><stop offset="0" stopColor="#ffb057" /><stop offset="0.6" stopColor="#f07f1c" /><stop offset="1" stopColor="#b9560c" /></radialGradient>
      <radialGradient id={`${id}-beetroot`} cx="0.35" cy="0.3" r="0.9"><stop offset="0" stopColor="#c2437a" /><stop offset="0.55" stopColor="#8a1c4c" /><stop offset="1" stopColor="#4d0d2b" /></radialGradient>
      <radialGradient id={`${id}-radish`} cx="0.35" cy="0.3" r="0.9"><stop offset="0" stopColor="#ff7f95" /><stop offset="0.55" stopColor="#e23a58" /><stop offset="1" stopColor="#a11b38" /></radialGradient>
      <radialGradient id={`${id}-onion`} cx="0.35" cy="0.3" r="0.9"><stop offset="0" stopColor="#f6dfa6" /><stop offset="0.55" stopColor="#dcae5a" /><stop offset="1" stopColor="#a8762c" /></radialGradient>
      <radialGradient id={`${id}-head`} cx="0.4" cy="0.35" r="0.8"><stop offset="0" stopColor="#d6f0dd" /><stop offset="0.6" stopColor="#a5d6b8" /><stop offset="1" stopColor="#6fb58a" /></radialGradient>
      {rosetteTones.map(([a, b], i) => (
        <linearGradient key={i} id={`${id}-lett${i}`} x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} /></linearGradient>
      ))}
      <filter id={`${id}-drop`} x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="0" dy="1.2" stdDeviation="1" floodColor="#17332b" floodOpacity="0.28" /></filter>
    </defs>
  );
  const ground = (
    <g>
      <ellipse cx={50} cy={108} rx={41} ry={3.4} fill="#17332b" opacity={0.09} />
      <ellipse cx={50} cy={103} rx={34} ry={6.5} fill={`url(#${id}-soil)`} />
      <ellipse cx={50} cy={102} rx={30} ry={4.6} fill={`url(#${id}-soilhi)`} />
      <ellipse cx={50} cy={100.5} rx={12} ry={2.6} fill={`url(#${id}-ao)`} />
    </g>
  );
  let plant: React.ReactNode;
  if (!kind || st === 0) {
    plant = <Seedling id={id} />;
  } else if (ROSETTES.includes(kind)) {
    plant = <Lettuce stage={st} id={id} kind={kind as RosetteKind} />;
  } else if (ROOTS.includes(kind)) {
    plant = <Root stage={st} id={id} kind={kind as RootKind} />;
  } else {
    const look = LOOKS[kind as FruitKind] ?? LOOKS.tomato;
    const h = [10, 26, 44, 58, 68, 76][st]! * (look.tall ?? 1);
    const pairs = [0, 2, 3, 3, 4, 4][st]!;
    const top = 100 - h;
    const stemPath = `M50 100 C50 ${100 - h * 0.4} 49.5 ${top + 8} 50 ${top}`;
    const leaves: React.ReactNode[] = [];
    for (let i = 0; i < pairs; i++) {
      const t = (i + 1) / (pairs + 1);
      const y = 100 - h * t;
      const sz = look.canopy * (0.62 + (st / 5) * 0.5) * (1 - t * 0.3);
      const droop = (1 - t) * 18;
      leaves.push(<Leaf key={`l${i}`} x={50} y={y} angle={-150 - droop} size={sz} shape={look.leaf} id={id} />);
      leaves.push(<Leaf key={`r${i}`} x={50} y={y - 4} angle={-30 + droop} size={sz} shape={look.leaf} id={id} />);
    }
    const flowers = st >= 3 && look.flower ? ([[39, top + 12], [62, top + 20], [48, top + 2]] as [number, number][]).slice(0, st === 3 ? 3 : 1) : [];
    const fruitScale = st === 4 ? 0.6 : 1;
    const fruits = st >= 4 ? look.spots.slice(0, st === 4 ? 2 : look.spots.length) : [];
    plant = (
      <g>
        <path d={stemPath} stroke={`url(#${id}-stem)`} strokeWidth={st < 2 ? 1.8 : 2.8} strokeLinecap="round" fill="none" />
        <path d={stemPath} stroke="#fff" strokeWidth={0.7} opacity={0.25} strokeLinecap="round" fill="none" transform="translate(-0.6 0)" />
        <Leaf x={50} y={top + 1} angle={-90} size={look.canopy * (0.4 + st * 0.07)} shape={look.leaf === "compound" ? "wavy" : look.leaf} id={id} stalk={false} />
        {leaves}
        {flowers.map(([x, y], i) => <Flower key={i} x={x} y={y} petal={look.flower!.petal} center={look.flower!.center} s={0.95} />)}
        {fruits.map(([dx, dy], i) => <g key={i} transform={`translate(${50 + dx} ${top + dy})`}>{look.fruit(fruitScale, id)}</g>)}
      </g>
    );
  }
  return (
    // title="" marks the picture as decoration (the crop is named in text beside it).
    <svg viewBox="0 0 100 114" width={size} height={(size * 114) / 100} {...(title === "" ? { "aria-hidden": true } : { role: "img", "aria-label": title ?? `${kind ?? "crop"} illustration` })}>
      {defs}
      {ground}
      {plant}
    </svg>
  );
}

/** Map a stage index within a list of n stages to an art stage 0–5. */
export function artStageFor(i: number, n: number) {
  if (n <= 1) return 5;
  return Math.round((i / (n - 1)) * 5);
}
