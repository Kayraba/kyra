"use client";
import { useT } from "@/i18n/client";
import { LocateFixed } from "lucide-react";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Map as MLMap, GeoJSONSource, Marker } from "maplibre-gl";
import { importGeoJsonAction, saveBoundaryAction } from "@/app/farms/[farmId]/more-actions";
import { bounds, centroid, closeRing, convertArea, parseLatLonLines, polygonArea, type AreaUnit, type PolygonGeometry, type Position } from "@/domain/geo";
import type { MapBlock } from "@/server/planning";

const UNIT_LABEL: Record<AreaUnit, string> = { m2: "m²", ha: "ha", acre: "acres" };
const fmtArea = (m2: number, unit: AreaUnit, intl = "en-GB") => `${(Math.round(convertArea(m2, unit) * (unit === "m2" ? 1 : 1000)) / (unit === "m2" ? 1 : 1000)).toLocaleString(intl)} ${UNIT_LABEL[unit]}`;

export function MapEditor({
  farmId,
  blocks,
  canEdit,
  center,
  tiles,
}: {
  farmId: string;
  blocks: MapBlock[];
  canEdit: boolean;
  center: Position | null;
  tiles: { url: string; attribution: string; maxZoom: number };
}) {
  const tr = useT();
  const router = useRouter();
  const mapEl = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const ml = useRef<typeof import("maplibre-gl") | null>(null);
  const labels = useRef<Marker[]>([]);
  const [ready, setReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>((blocks.find((b) => b.boundary) ?? blocks[0])?.id ?? null);
  const [drawing, setDrawing] = useState(false);
  const [points, setPoints] = useState<Position[]>([]);
  const [typed, setTyped] = useState("");
  const [useArea, setUseArea] = useState(true);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const drawingRef = useRef(drawing);
  useEffect(() => {
    drawingRef.current = drawing;
  }, [drawing]);

  const block = blocks.find((b) => b.id === selected) ?? null;
  const draft: PolygonGeometry | null = points.length >= 3 ? { type: "Polygon", coordinates: [closeRing(points)] } : null;
  const draftArea = draft ? polygonArea(draft) : null;

  const collection = useMemo(
    () => ({
      type: "FeatureCollection" as const,
      features: blocks
        .filter((b) => b.boundary)
        .map((b) => ({ type: "Feature" as const, geometry: b.boundary!, properties: { id: b.id, name: b.name, selected: b.id === selected ? 1 : 0, color: b.color } })),
    }),
    [blocks, selected],
  );

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const lib = await import("maplibre-gl");
        ml.current = lib;
        lib.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs"); // copied by scripts/copy-map-worker.mjs
        if (cancelled || !mapEl.current) return;
        const all = blocks.filter((b) => b.boundary).map((b) => b.boundary!);
        const bb = bounds(all);
        const m = new lib.Map({
          container: mapEl.current,
          style: {
            version: 8,
            sources: { base: { type: "raster", tiles: [tiles.url], tileSize: 256, attribution: tiles.attribution, maxzoom: tiles.maxZoom } },
            layers: [{ id: "base", type: "raster", source: "base" }],
          },
          center: center ?? [30, 39],
          zoom: center ? 15 : 4,
          attributionControl: { compact: false },
        });
        m.addControl(new lib.NavigationControl({ showCompass: false }), "top-right");
        m.addControl(new lib.ScaleControl({ unit: "metric" }), "bottom-left");
        // Only warn about map pictures if none load at all (single failed tiles are normal).
        let tileLoaded = false;
        let tileFailed = false;
        m.on("data", (e) => {
          if ((e as { sourceId?: string; tile?: unknown }).sourceId === "base" && (e as { tile?: unknown }).tile) tileLoaded = true;
        });
        m.on("error", (e) => {
          if ((e as { sourceId?: string }).sourceId === "base") tileFailed = true;
          else console.warn("[kyra map]", e?.error?.message);
        });
        m.on("idle", () => {
          if (tileFailed && !tileLoaded) setMapError("Map pictures could not be loaded (no internet?). Your blocks are still shown, and you can type corner points below.");
          else setMapError(null);
        });
        m.on("load", () => {
          m.addSource("blocks", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
          m.addLayer({ id: "blocks-fill", type: "fill", source: "blocks", paint: { "fill-color": ["get", "color"], "fill-opacity": ["case", ["==", ["get", "selected"], 1], 0.55, 0.38] } });
          m.addLayer({ id: "blocks-line", type: "line", source: "blocks", paint: { "line-color": ["case", ["==", ["get", "selected"], 1], "#10291f", ["get", "color"]], "line-width": ["case", ["==", ["get", "selected"], 1], 3, 2] } });
          m.addSource("draft", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
          m.addLayer({ id: "draft-fill", type: "fill", source: "draft", filter: ["==", "$type", "Polygon"], paint: { "fill-color": "#b4643c", "fill-opacity": 0.25 } });
          m.addLayer({ id: "draft-line", type: "line", source: "draft", paint: { "line-color": "#b4643c", "line-width": 2, "line-dasharray": [2, 1] } });
          m.addLayer({ id: "draft-pts", type: "circle", source: "draft", filter: ["==", "$type", "Point"], paint: { "circle-radius": 5, "circle-color": "#fff", "circle-stroke-color": "#b4643c", "circle-stroke-width": 2 } });
          if (bb) m.fitBounds(bb as [[number, number], [number, number]], { padding: 60, maxZoom: 17, duration: 0 });
          setReady(true);
        });
        m.on("click", (e) => {
          if (drawingRef.current) {
            setPoints((p) => [...p, [Math.round(e.lngLat.lng * 1e7) / 1e7, Math.round(e.lngLat.lat * 1e7) / 1e7]]);
            return;
          }
          const f = m.queryRenderedFeatures(e.point, { layers: ["blocks-fill"] })[0];
          if (f?.properties?.id) setSelected(String(f.properties.id));
        });
        map.current = m;
      } catch {
        setMapError("The map could not start in this browser. You can still type corner points below.");
      }
    })();
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- create once
  }, []);

  useEffect(() => {
    if (!ready || !map.current || !ml.current) return;
    (map.current.getSource("blocks") as GeoJSONSource | undefined)?.setData(collection);
    // Block names as small HTML labels (no font server needed).
    for (const mk of labels.current) mk.remove();
    labels.current = blocks
      .filter((b) => b.boundary)
      .map((b) => {
        const el = document.createElement("div");
        el.textContent = b.crop ? `${b.name} · ${tr(b.crop)}` : b.name;
        el.className = "rounded-md bg-white/90 px-1.5 py-0.5 text-xs font-semibold text-forest-900 shadow-sm pointer-events-none";
        return new ml.current!.Marker({ element: el }).setLngLat(centroid(b.boundary!)).addTo(map.current!);
      });
  }, [ready, collection, blocks, tr]);

  useEffect(() => {
    if (!ready || !map.current) return;
    const ring = points.length >= 3 ? closeRing(points) : points;
    (map.current.getSource("draft") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: [
        ...points.map((p) => ({ type: "Feature" as const, geometry: { type: "Point" as const, coordinates: p }, properties: {} })),
        ...(ring.length >= 2 ? [{ type: "Feature" as const, geometry: points.length >= 3 ? { type: "Polygon" as const, coordinates: [ring] } : { type: "LineString" as const, coordinates: ring }, properties: {} }] : []),
      ],
    });
    map.current.getCanvas().style.cursor = drawing ? "crosshair" : "";
  }, [ready, points, drawing]);

  const zoomTo = (b: MapBlock) => {
    if (b.boundary && map.current) {
      const bb = bounds([b.boundary]);
      if (bb) map.current.fitBounds(bb as [[number, number], [number, number]], { padding: 80, maxZoom: 18 });
    }
  };

  const save = (geometry: PolygonGeometry | null) => {
    if (!block) return;
    start(async () => {
      const r = await saveBoundaryAction(farmId, block.id, geometry, useArea);
      setMsg(r ?? null);
      if (r?.ok) {
        setDrawing(false);
        setPoints([]);
        setTyped("");
        router.refresh();
      }
    });
  };

  const addGps = () => {
    if (!navigator.geolocation) return setMsg({ error: "This device can't share its location." });
    setMsg({ ok: "Getting GPS position…" });
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setPoints((pts) => [...pts, [Math.round(p.coords.longitude * 1e7) / 1e7, Math.round(p.coords.latitude * 1e7) / 1e7]]);
        setMsg({ ok: `Corner added (accuracy about ${Math.round(p.coords.accuracy)} m). Walk to the next corner and add again.` });
        map.current?.easeTo({ center: [p.coords.longitude, p.coords.latitude], zoom: Math.max(map.current.getZoom(), 17) });
      },
      () => setMsg({ error: "Couldn't get a GPS position. Allow location access and try outdoors." }),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  };

  const typedResult = typed.trim() ? parseLatLonLines(typed) : null;

  const onImport = async (file: File) => {
    if (file.size > 5 * 1024 * 1024) return setMsg({ error: "File is larger than 5 MB." });
    const r = await importGeoJsonAction(farmId, await file.text());
    if (r?.error) return setMsg({ error: r.error });
    const d = r?.data as { matched: string[]; skipped: string[] };
    setMsg({ ok: `${tr("Imported {0} boundar{1}", [d.matched.length, d.matched.length === 1 ? "y" : "ies"])}${d.matched.length ? `${tr.locale === "fr" ? " : " : ": "}${d.matched.join(", ")}` : ""}.${d.skipped.length ? ` ${tr("Skipped: {0}", [d.skipped.join("; ")])}` : ""}` });
    router.refresh();
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[320px_1fr]">
      <aside className="space-y-4">
        <div className="card divide-y divide-line">
          {blocks.length === 0 && <p className="p-4 text-sm text-muted">{tr("No blocks yet. Add them on the Workbook's Blocks sheet, then draw them here.")}</p>}
          {blocks.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => {
                setSelected(b.id);
                setDrawing(false);
                setPoints([]);
                setMsg(null);
                zoomTo(b);
              }}
              aria-pressed={b.id === selected}
              className={`block w-full p-3 text-left text-sm ${b.id === selected ? "bg-forest-50" : "hover:bg-paper"}`}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="font-semibold">{tr(b.name)}</span>
                {b.boundary ? <span className="chip">{tr("on map")}</span> : <span className="chip chip-muted">{tr("not drawn")}</span>}
              </span>
              <span className="mt-0.5 block text-xs text-muted">
                {b.measured_m2 !== null ? tr("Measured {0}", [fmtArea(b.measured_m2, b.area_unit, tr.intl)]) : tr("No boundary")}
                {b.area !== null ? tr(" · recorded {0} {1}", [b.area, UNIT_LABEL[b.area_unit]]) : ""}
              </span>
              {b.current.length > 0 && <span className="mt-0.5 block truncate text-xs text-forest-700">{b.current.map((c) => tr(c)).join(", ")}</span>}
            </button>
          ))}
        </div>
        <div className="card space-y-2 p-4 text-sm">
          <a className="btn btn-secondary btn-sm w-full" href={`/farms/${farmId}/map/export`} download>{tr("Download GeoJSON")}</a>
          {canEdit && (
            <label className="btn btn-secondary btn-sm w-full cursor-pointer">{tr("Import GeoJSON")}<input type="file" accept=".geojson,.json,application/geo+json,application/json" className="sr-only" onChange={(e) => e.target.files?.[0] && onImport(e.target.files[0])} />
            </label>
          )}
          <p className="hint">{tr("GeoJSON works with Google Earth (via conversion), QGIS and most GPS apps. Shapes are matched to blocks by name.")}</p>
        </div>
      </aside>

      <section className="min-w-0 space-y-4">
        <div className="card overflow-hidden">
          <div ref={mapEl} className="h-[460px] w-full bg-[#e8efe9]" role="region" aria-label={tr("Farm map")} />
        </div>
        {mapError && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">{tr(mapError)}</p>}
        {msg && <p role={msg.error ? "alert" : "status"} className={`text-sm ${msg.error ? "text-red-700" : "text-forest-800"}`}>{tr(msg.error ?? msg.ok)}</p>}

        {block && canEdit && (
          <div className="card space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl font-semibold text-forest-900">{tr("Boundary of")}{" "}{tr(block.name)}</h2>
              {block.boundary && !drawing && (
                <button type="button" className="btn btn-danger btn-sm" disabled={pending} onClick={() => confirm(tr("Remove the boundary of {0}?", [block.name])) && save(null)}>{tr("Remove boundary")}</button>
              )}
            </div>
            {!drawing ? (
              <button type="button" className="btn btn-primary" onClick={() => { setDrawing(true); setPoints([]); setMsg(null); }}>
                {block.boundary ? tr("Redraw on the map") : tr("Draw on the map")}
              </button>
            ) : (
              <div className="space-y-3">
                <p className="text-sm">{tr("Click each corner of")}{" "}{tr(block.name)}{" "}{tr("on the map, in order — or stand at each corner and press")}{" "}<strong>{tr("Add my GPS position")}</strong>. {points.length}{" "}{tr("corner")}{points.length === 1 ? "" : "s"}{" "}{tr("so far.")}</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={addGps}><LocateFixed className="h-4 w-4" aria-hidden="true" />{" "}{tr("Add my GPS position")}</button>
                  <button type="button" className="btn btn-secondary btn-sm" disabled={!points.length} onClick={() => setPoints((p) => p.slice(0, -1))}>{tr("Undo last corner")}</button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setDrawing(false); setPoints([]); }}>{tr("Cancel")}</button>
                </div>
                {draftArea !== null && <p className="text-sm">{tr("Measured area:")}{" "}<strong>{fmtArea(draftArea, block.area_unit, tr.intl)}</strong></p>}
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={useArea} onChange={(e) => setUseArea(e.target.checked)} />{" "}{tr("Use the measured area as")}{" "}{tr(block.name)}{tr("'s area")}</label>
                <button type="button" className="btn btn-primary" disabled={!draft || pending} onClick={() => draft && save(draft)}>{pending ? tr("Saving…") : tr("Save boundary")}</button>
              </div>
            )}
            <details className="rounded-xl bg-paper p-3">
              <summary className="cursor-pointer text-sm font-semibold">{tr("Type the corner points instead")}</summary>
              <label className="label mt-3" htmlFor="typed">{tr("Corner points — one per line, \"latitude, longitude\"")}</label>
              <textarea id="typed" className="textarea font-mono text-xs" rows={5} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={"40.98765, 38.12345\n40.98801, 38.12410\n40.98712, 38.12466"} />
              {typedResult && "error" in typedResult && <p role="alert" className="text-sm text-red-700">{tr(typedResult.error)}</p>}
              {typedResult && "points" in typedResult && typedResult.points.length >= 3 && (
                <div className="mt-2 space-y-2">
                  <p className="text-sm">{tr("Measured area:")}{" "}<strong>{fmtArea(polygonArea({ type: "Polygon", coordinates: [closeRing(typedResult.points)] }), block.area_unit, tr.intl)}</strong></p>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={useArea} onChange={(e) => setUseArea(e.target.checked)} />{" "}{tr("Use the measured area as the block's area")}</label>
                  <button type="button" className="btn btn-primary btn-sm" disabled={pending} onClick={() => save({ type: "Polygon", coordinates: [closeRing(typedResult.points)] })}>{tr("Save typed boundary")}</button>
                </div>
              )}
            </details>
          </div>
        )}
        {blocks.some((b) => b.boundary) && (
          <ul className="flex flex-wrap gap-3 text-xs" aria-label={tr("Map colours")}>
            {[...new Map(blocks.filter((b) => b.boundary).map((b) => [b.crop ?? "Nothing growing", b.color])).entries()].map(([label, color]) => (
              <li key={label} className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm" style={{ background: color }} />{tr(label)}</li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted">{tr("Areas are measured on the map's shape (curvature of the earth included) and can differ a little from deeds or surveys. GPS on phones is usually accurate to 3–10 m.")}</p>
      </section>
    </div>
  );
}
