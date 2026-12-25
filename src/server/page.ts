import "server-only";
import { notFound } from "next/navigation";
import { cache } from "react";
import { requireUser } from "./auth";
import { getDb } from "./db";
import { getAccess } from "./farms";

/** For farm pages: signed-in user + their membership of this farm, or 404. */
export const loadFarm = cache(async (farmId: string) => {
  const user = await requireUser();
  const db = await getDb();
  const access = await getAccess(db, user.id, farmId);
  if (!access) notFound();
  return { user, db, ...access };
});
