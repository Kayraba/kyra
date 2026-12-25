// Posters and flyers: what kinds of file are accepted, and paper sizes for printing.
// Pure functions, no I/O.

export const POSTER_MAX_BYTES = 5 * 1024 * 1024; // Netlify functions accept about 6 MB per request
export const POSTER_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;
export type PosterMime = (typeof POSTER_TYPES)[number];

export const PAPERS = ["A5", "A4", "A3", "A2", "Letter"] as const;
export type Paper = (typeof PAPERS)[number];
/** Width × height in millimetres, portrait. */
export const PAPER_MM: Record<Paper, [number, number]> = {
  A5: [148, 210],
  A4: [210, 297],
  A3: [297, 420],
  A2: [420, 594],
  Letter: [216, 279],
};
export const isPaper = (v: unknown): v is Paper => typeof v === "string" && (PAPERS as readonly string[]).includes(v);

/** What the file really is, read from its first bytes. The name and the browser's type are not trusted. */
export function sniffPoster(bytes: Uint8Array): PosterMime | null {
  const b = (i: number) => bytes[i] ?? -1;
  const ascii = (from: number, s: string) => [...s].every((c, i) => b(from + i) === c.charCodeAt(0));
  if (ascii(0, "%PDF-")) return "application/pdf";
  if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return "image/jpeg";
  if (b(0) === 0x89 && ascii(1, "PNG") && b(4) === 0x0d && b(5) === 0x0a) return "image/png";
  if (ascii(0, "RIFF") && ascii(8, "WEBP")) return "image/webp";
  return null;
}

/** A title from the file name when none is typed: "Ferme_Tourela-Poster.pdf" → "Ferme Tourela Poster". */
export function titleFromFileName(name: string): string {
  const base = name.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/^[0-9a-f]{6,}[-_]/i, "");
  return base.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
}

/** A safe download name, keeping the right extension for the type. */
export function downloadName(title: string, mime: PosterMime): string {
  const ext = mime === "application/pdf" ? "pdf" : mime === "image/jpeg" ? "jpg" : mime === "image/png" ? "png" : "webp";
  const base = title.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "poster";
  return `${base}.${ext}`;
}
