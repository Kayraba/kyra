import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import { loadFarm } from "@/server/page";
import { mapData } from "@/server/planning";
import { can } from "@/domain/permissions";
import { centroid, bounds } from "@/domain/geo";
import { PageHeader } from "@/components/ui";
import { MapEditor } from "@/components/MapEditor";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Farm map") };
}

export default async function MapPage({ params }: { params: Promise<{ farmId: string }> }) {
  const tr = await getT();
  const { farmId } = await params;
  const { user, db, role } = await loadFarm(farmId);
  const { farm, blocks } = await mapData(db, user.id, farmId);
  const drawn = blocks.filter((b) => b.boundary).map((b) => b.boundary!);
  const bb = bounds(drawn);
  const center = farm.latitude !== null && farm.longitude !== null ? ([farm.longitude, farm.latitude] as [number, number]) : bb ? centroid({ type: "Polygon", coordinates: [[bb[0], [bb[1][0], bb[0][1]], bb[1], [bb[0][0], bb[1][1]]]] }) : null;
  const tiles = {
    url: process.env.KYRA_MAP_TILES?.trim() || "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: process.env.KYRA_MAP_ATTRIBUTION?.trim() || '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> ' + tr("contributors"),
    maxZoom: Number(process.env.KYRA_MAP_MAX_ZOOM) || 19,
  };
  return (
    <div>
      <PageHeader title={tr("Farm map")} guide="map" description={tr("Draw your blocks and measure their area.")} />
      <MapEditor farmId={farmId} blocks={blocks} canEdit={can(role, "records.edit")} center={center} tiles={tiles} />
    </div>
  );
}
