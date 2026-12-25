import { describe, expect, it } from "vitest";
import { downloadName, isPaper, sniffPoster, titleFromFileName } from "./posters";

const bytes = (...xs: (number | string)[]) => new Uint8Array(xs.flatMap((x) => (typeof x === "string" ? [...x].map((c) => c.charCodeAt(0)) : [x])));

describe("posters", () => {
  it("knows a file by its first bytes, not its name", () => {
    expect(sniffPoster(bytes("%PDF-1.7\n"))).toBe("application/pdf");
    expect(sniffPoster(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffPoster(bytes(0x89, "PNG", 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
    expect(sniffPoster(bytes("RIFF", 0, 0, 0, 0, "WEBP"))).toBe("image/webp");
    expect(sniffPoster(bytes("<html>"))).toBeNull();
    expect(sniffPoster(new Uint8Array())).toBeNull();
  });

  it("makes a title from a file name", () => {
    expect(titleFromFileName("139f107f-Ferme_Tourela_Agrobusiness_Poster.pdf")).toBe("Ferme Tourela Agrobusiness Poster");
    expect(titleFromFileName("flyer.jpeg")).toBe("flyer");
  });

  it("makes safe download names with the right extension", () => {
    expect(downloadName("Légumes frais — Maferinyah", "application/pdf")).toBe("Legumes-frais-Maferinyah.pdf");
    expect(downloadName("???", "image/jpeg")).toBe("poster.jpg");
  });

  it("only accepts known paper sizes", () => {
    expect(isPaper("A3")).toBe(true);
    expect(isPaper("B5")).toBe(false);
  });
});
