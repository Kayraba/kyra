// Posters: members see and print them, only the owner and managers add or remove them,
// other farms can't reach them, and they travel with a farm backup.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openEmbedded, type Database } from "@/server/db-core";
import { createUser } from "@/server/auth-core";
import { acceptInvite, createFarm, createInvite } from "@/server/farms";
import { addPoster, getPoster, getPosterFile, listPosters, removePoster, updatePoster } from "@/server/posters";
import { exportFarm, restoreFarm } from "@/server/backup";

let db: Database;
let owner: string, worker: string, stranger: string, farm: string, otherFarm: string;
const pdf = new Uint8Array([...new TextEncoder().encode("%PDF-1.4\n"), ...new Uint8Array(2000).fill(65)]);

beforeAll(async () => {
  db = await openEmbedded();
  owner = (await createUser(db, { name: "Owner", email: "owner@example.com", password: "owner password 1" })).id;
  worker = (await createUser(db, { name: "Worker", email: "worker@example.com", password: "worker password 1" })).id;
  stranger = (await createUser(db, { name: "Other", email: "other@example.com", password: "other password 1" })).id;
  farm = (await createFarm(db, owner, { name: "Tourela", timezone: "UTC", currency: "GNF" })).id;
  otherFarm = (await createFarm(db, stranger, { name: "Elsewhere", timezone: "UTC", currency: "EUR" })).id;
  await acceptInvite(db, worker, (await createInvite(db, owner, farm, "worker")).token);
});
afterAll(async () => db.close());

describe("posters", () => {
  let id: string;
  it("the owner adds a PDF; its title comes from the file name", async () => {
    id = await addPoster(db, owner, farm, { bytes: pdf, fileName: "139f107f-Ferme_Tourela_Poster.pdf", paper: "A3" });
    const p = await getPoster(db, owner, farm, id);
    expect(p).toMatchObject({ title: "Ferme Tourela Poster", paper: "A3", mime: "application/pdf", size: pdf.byteLength, by: "Owner" });
  });

  it("a worker sees, opens and prints it, but can't add, change or remove posters", async () => {
    expect((await listPosters(db, worker, farm)).map((p) => p.id)).toEqual([id]);
    const f = await getPosterFile(db, worker, farm, id);
    expect(f.mime).toBe("application/pdf");
    expect(Buffer.from(f.bytes).equals(Buffer.from(pdf))).toBe(true);
    await expect(addPoster(db, worker, farm, { bytes: pdf })).rejects.toThrow();
    await expect(updatePoster(db, worker, farm, id, { title: "x", paper: "A4" })).rejects.toThrow();
    await expect(removePoster(db, worker, farm, id)).rejects.toThrow();
  });

  it("people from another farm can't reach it, even with its id", async () => {
    await expect(getPosterFile(db, stranger, farm, id)).rejects.toThrow();
    await expect(getPosterFile(db, stranger, otherFarm, id)).rejects.toThrow();
  });

  it("refuses files that aren't a PDF or a picture, whatever their name", async () => {
    await expect(addPoster(db, owner, farm, { bytes: new TextEncoder().encode("<html><script>alert(1)</script>".repeat(10)), fileName: "x.pdf" })).rejects.toThrow(/PDF, JPEG, PNG or WebP/);
    await expect(addPoster(db, owner, farm, { bytes: new Uint8Array(6 * 1024 * 1024) })).rejects.toThrow(/5 MB/);
  });

  it("renames, goes into a backup and comes back on restore, then is removed", async () => {
    await updatePoster(db, owner, farm, id, { title: "Légumes frais", paper: "A4" });
    const backup = await exportFarm(db, owner, farm);
    expect(backup.tables.posters).toHaveLength(1);
    const restored = await restoreFarm(db, owner, JSON.parse(JSON.stringify(backup)));
    const copy = (await listPosters(db, owner, restored.farmId))[0]!;
    expect(copy).toMatchObject({ title: "Légumes frais", paper: "A4", size: pdf.byteLength });
    const bytes = (await getPosterFile(db, owner, restored.farmId, copy.id)).bytes;
    expect(Buffer.from(bytes).equals(Buffer.from(pdf))).toBe(true);
    await removePoster(db, owner, farm, id);
    expect(await listPosters(db, owner, farm)).toEqual([]);
  });
});
