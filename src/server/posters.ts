// Posters and flyers kept by the farm. Every member can see, print and download them;
// the owner and managers add and remove them.
import type { Queryable } from "./db-core";
import { assertCan, audit, isUuid } from "./farms";
import { invalid, notFound } from "./errors";
import { POSTER_MAX_BYTES, isPaper, sniffPoster, titleFromFileName, type Paper, type PosterMime } from "@/domain/posters";

export interface Poster {
  id: string;
  title: string;
  paper: Paper;
  mime: PosterMime;
  size: number;
  file_name: string | null;
  created_at: string;
  by: string | null;
}

const MAX_POSTERS = 100;

export async function listPosters(db: Queryable, userId: string, farmId: string): Promise<Poster[]> {
  await assertCan(db, userId, farmId, "farm.view");
  const r = await db.query<Poster>(
    `SELECT p.id, p.title, p.paper, p.mime, octet_length(p.file) AS size, p.file_name, p.created_at::text AS created_at, u.name AS by
       FROM posters p LEFT JOIN users u ON u.id=p.created_by
      WHERE p.farm_id=$1 AND p.archived_at IS NULL ORDER BY p.created_at DESC LIMIT ${MAX_POSTERS}`,
    [farmId],
  );
  return r.rows.map((p) => ({ ...p, size: Number(p.size) }));
}

export async function getPoster(db: Queryable, userId: string, farmId: string, posterId: string): Promise<Poster> {
  await assertCan(db, userId, farmId, "farm.view");
  if (!isUuid(posterId)) throw notFound("Poster not found.");
  const r = await db.query<Poster>(
    `SELECT p.id, p.title, p.paper, p.mime, octet_length(p.file) AS size, p.file_name, p.created_at::text AS created_at, u.name AS by
       FROM posters p LEFT JOIN users u ON u.id=p.created_by
      WHERE p.id=$1 AND p.farm_id=$2 AND p.archived_at IS NULL`,
    [posterId, farmId],
  );
  const p = r.rows[0];
  if (!p) throw notFound("Poster not found.");
  return { ...p, size: Number(p.size) };
}

export async function getPosterFile(db: Queryable, userId: string, farmId: string, posterId: string): Promise<{ bytes: Uint8Array; mime: PosterMime; title: string }> {
  await assertCan(db, userId, farmId, "farm.view");
  if (!isUuid(posterId)) throw notFound("Poster not found.");
  const r = await db.query<{ file: Uint8Array; mime: PosterMime; title: string }>(
    `SELECT file, mime, title FROM posters WHERE id=$1 AND farm_id=$2 AND archived_at IS NULL`,
    [posterId, farmId],
  );
  const row = r.rows[0];
  if (!row) throw notFound("Poster not found.");
  return { bytes: row.file, mime: row.mime, title: row.title };
}

export async function addPoster(
  db: Queryable,
  userId: string,
  farmId: string,
  input: { bytes: Uint8Array; title?: string; fileName?: string; paper?: string },
): Promise<string> {
  await assertCan(db, userId, farmId, "records.edit");
  if (input.bytes.byteLength > POSTER_MAX_BYTES) throw invalid("The file is larger than 5 MB. Export the poster at a smaller size, or as a JPEG, and try again.");
  if (input.bytes.byteLength < 100) throw invalid("That file looks empty.");
  const mime = sniffPoster(input.bytes);
  if (!mime) throw invalid("Please use a PDF, JPEG, PNG or WebP file.");
  const fileName = (input.fileName ?? "").trim().slice(0, 200) || null;
  const title = (input.title ?? "").trim().slice(0, 120) || (fileName ? titleFromFileName(fileName) : "") || "Poster";
  const paper = isPaper(input.paper) ? input.paper : "A4";
  const count = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM posters WHERE farm_id=$1 AND archived_at IS NULL`, [farmId]);
  if ((count.rows[0]?.n ?? 0) >= MAX_POSTERS) throw invalid(`A farm can keep up to ${MAX_POSTERS} posters. Remove an old one first.`);
  const r = await db.query<{ id: string }>(
    `INSERT INTO posters (farm_id, title, paper, file, mime, file_name, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [farmId, title, paper, input.bytes, mime, fileName, userId],
  );
  const id = r.rows[0]!.id;
  await audit(db, farmId, userId, "add", "poster", id, { title, mime, bytes: input.bytes.byteLength });
  return id;
}

export async function updatePoster(db: Queryable, userId: string, farmId: string, posterId: string, input: { title?: string; paper?: string }): Promise<void> {
  await assertCan(db, userId, farmId, "records.edit");
  if (!isUuid(posterId)) throw notFound("Poster not found.");
  const title = (input.title ?? "").trim().slice(0, 120);
  if (!title) throw invalid("Give the poster a name.");
  if (!isPaper(input.paper)) throw invalid("Choose a paper size.");
  const r = await db.query(`UPDATE posters SET title=$3, paper=$4 WHERE id=$1 AND farm_id=$2 AND archived_at IS NULL RETURNING id`, [posterId, farmId, title, input.paper]);
  if (!r.rows.length) throw notFound("Poster not found.");
}

export async function removePoster(db: Queryable, userId: string, farmId: string, posterId: string): Promise<void> {
  await assertCan(db, userId, farmId, "records.edit");
  if (!isUuid(posterId)) throw notFound("Poster not found.");
  // Deleted for real: posters can be large and nothing else refers to them.
  const r = await db.query(`DELETE FROM posters WHERE id=$1 AND farm_id=$2 RETURNING id`, [posterId, farmId]);
  if (!r.rows.length) throw notFound("Poster not found.");
  await audit(db, farmId, userId, "remove", "poster", posterId);
}
