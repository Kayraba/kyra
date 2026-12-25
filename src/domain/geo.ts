// Map geometry: GeoJSON polygons in WGS84 (longitude, latitude). Area on the sphere,
// using the same method and radius as common GIS tools (spherical excess, R = 6378137 m).
export type Position = [number, number]; // [lon, lat]
export interface PolygonGeometry {
  type: "Polygon";
  coordinates: Position[][];
}

const R = 6378137;
const rad = (d: number) => (d * Math.PI) / 180;

function ringArea(ring: Position[]): number {
  let total = 0;
  const n = ring.length;
  if (n < 3) return 0;
  for (let i = 0; i < n; i++) {
    const [lo1, la1] = ring[i]!;
    const [lo2, la2] = ring[(i + 1) % n]!;
    total += rad(lo2 - lo1) * (2 + Math.sin(rad(la1)) + Math.sin(rad(la2)));
  }
  return Math.abs((total * R * R) / 2);
}

/** Area in square metres. Holes (inner rings) are subtracted. */
export function polygonArea(g: PolygonGeometry): number {
  const [outer, ...holes] = g.coordinates;
  if (!outer) return 0;
  return Math.max(0, ringArea(open(outer)) - holes.reduce((s, h) => s + ringArea(open(h)), 0));
}

function open(ring: Position[]): Position[] {
  const a = ring[0];
  const b = ring[ring.length - 1];
  return a && b && a[0] === b[0] && a[1] === b[1] ? ring.slice(0, -1) : ring;
}

export function closeRing(points: Position[]): Position[] {
  const o = open(points);
  return o.length ? [...o, o[0]!] : [];
}

export type AreaUnit = "m2" | "ha" | "acre";
export const AREA_PER_M2: Record<AreaUnit, number> = { m2: 1, ha: 1 / 10_000, acre: 1 / 4046.8564224 };
export const convertArea = (m2: number, unit: AreaUnit) => m2 * AREA_PER_M2[unit];
export const toSquareMetres = (value: number, unit: AreaUnit) => value / AREA_PER_M2[unit];

/** Validates a polygon from untrusted input. Returns a cleaned, closed polygon or an error message. */
export function validatePolygon(input: unknown): { geometry: PolygonGeometry } | { error: string } {
  const g = input as { type?: unknown; coordinates?: unknown };
  if (!g || g.type !== "Polygon" || !Array.isArray(g.coordinates) || !g.coordinates.length) return { error: "Expected a GeoJSON Polygon." };
  if (g.coordinates.length > 20) return { error: "Too many holes in the shape." };
  const rings: Position[][] = [];
  for (const ring of g.coordinates as unknown[]) {
    if (!Array.isArray(ring)) return { error: "Invalid ring." };
    const pts: Position[] = [];
    for (const p of ring as unknown[]) {
      if (!Array.isArray(p) || p.length < 2) return { error: "Each point needs longitude and latitude." };
      const lon = Number(p[0]);
      const lat = Number(p[1]);
      if (!Number.isFinite(lon) || !Number.isFinite(lat) || lon < -180 || lon > 180 || lat < -90 || lat > 90) return { error: "A point is outside valid latitude/longitude ranges." };
      pts.push([Math.round(lon * 1e7) / 1e7, Math.round(lat * 1e7) / 1e7]);
    }
    const closed = closeRing(pts);
    if (closed.length < 4) return { error: "A shape needs at least 3 corners." };
    if (closed.length > 2001) return { error: "Too many corners (max 2000)." };
    rings.push(closed);
  }
  const geometry: PolygonGeometry = { type: "Polygon", coordinates: rings };
  if (polygonArea(geometry) < 1) return { error: "The shape has no area — check the corner points." };
  if (polygonArea(geometry) > 1e9) return { error: "The shape is larger than 1000 km² — check the corner points." };
  return { geometry };
}

/** "lat, lon" per line (as phones/Google Maps show them) → [lon, lat] points. */
export function parseLatLonLines(text: string): { points: Position[] } | { error: string; line: number } {
  const points: Position[] = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!.trim();
    if (!l) continue;
    const m = l.match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/);
    if (!m) return { error: `Line ${i + 1}: write "latitude, longitude", e.g. 40.9876, 38.1234`, line: i + 1 };
    const lat = Number(m[1]);
    const lon = Number(m[2]);
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return { error: `Line ${i + 1}: out of range`, line: i + 1 };
    points.push([lon, lat]);
  }
  return { points };
}

export function centroid(g: PolygonGeometry): Position {
  const ring = open(g.coordinates[0] ?? []);
  const n = ring.length || 1;
  return [ring.reduce((s, p) => s + p[0], 0) / n, ring.reduce((s, p) => s + p[1], 0) / n];
}

export function bounds(geoms: PolygonGeometry[]): [Position, Position] | null {
  const pts = geoms.flatMap((g) => g.coordinates.flat());
  if (!pts.length) return null;
  return [
    [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1]))],
    [Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))],
  ];
}
