"use client";
import { useT } from "@/i18n/client";
import { ChevronDown, ChevronUp, Copy, RotateCcw, Undo2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { SHEETS, cropLabel, isBlankRow, validateRow, type GridRow, type Refs, type SheetKey } from "@/domain/workbook";
import { parseClipboard } from "@/domain/paste";
import { saveWorkbookAction } from "@/app/farms/[farmId]/ops-actions";
import { ReschedulePreviewDialog } from "./ReschedulePreviewDialog";
import type { RescheduleDecisions, ReschedulePreview } from "@/server/reschedule";

type Sheets = Record<SheetKey, GridRow[]>;
const ORDER: SheetKey[] = ["crops", "plantings", "blocks"];
let counter = 0;
// Message to show after a successful save; survives the remount triggered by refresh.
let savedMessage: string | null = null;
const newKey = () => `new-${Date.now().toString(36)}-${counter++}`;
const blankRow = (): GridRow => ({ key: newKey(), values: {} });

function same(a: Record<string, string>, b: Record<string, string>) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) if ((a[k] ?? "").trim() !== (b[k] ?? "").trim()) return false;
  return true;
}

interface Props {
  farmId: string;
  initial: Sheets;
  refs: Refs;
  canEdit: boolean;
  initialSheet: SheetKey;
}

export function Workbook({ farmId, initial, refs, canEdit, initialSheet }: Props) {
  const tr = useT();
  const router = useRouter();
  const [sheet, setSheet] = useState<SheetKey>(initialSheet);
  const [data, setData] = useState<Sheets>(() => ({
    crops: [...initial.crops, ...(canEdit ? [blankRow()] : [])],
    plantings: [...initial.plantings, ...(canEdit ? [blankRow()] : [])],
    blocks: [...initial.blocks, ...(canEdit ? [blankRow()] : [])],
  }));
  const original = useMemo(() => {
    const m = new Map<string, GridRow>();
    for (const k of ORDER) for (const r of initial[k]) m.set(`${k}:${r.key}`, r);
    return m;
  }, [initial]);
  const [history, setHistory] = useState<Sheets[]>([]);
  const [serverErrors, setServerErrors] = useState<Record<string, Record<string, string>>>({});
  const [preview, setPreview] = useState<ReschedulePreview | null>(null);
  const [banner, setBanner] = useState<{ tone: "ok" | "error" | "info"; text: string; details?: string[] } | null>(() => {
    const m = savedMessage;
    savedMessage = null;
    return m ? { tone: "ok", text: m } : null;
  });
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ col: string; dir: 1 | -1 } | null>(null);
  const [focus, setFocus] = useState<{ row: string; col: string } | null>(null);
  const [saving, startSave] = useTransition();
  const [importing, setImporting] = useState(false);
  const tableRef = useRef<HTMLTableElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const columns = SHEETS[sheet].columns;

  // --- change tracking ---
  const status = useCallback(
    (k: SheetKey, r: GridRow): "clean" | "new" | "dirty" | "removed" => {
      if (r.archived) return "removed";
      if (!r.id) return isBlankRow(r.values) ? "clean" : "new";
      const o = original.get(`${k}:${r.key}`);
      return o && same(o.values, r.values) ? "clean" : "dirty";
    },
    [original],
  );
  const changes = useMemo(() => {
    const out: Record<SheetKey, GridRow[]> = { crops: [], plantings: [], blocks: [] };
    for (const k of ORDER) out[k] = data[k].filter((r) => status(k, r) !== "clean");
    return out;
  }, [data, status]);
  const changeCount = ORDER.reduce((n, k) => n + changes[k].length, 0);

  // Live references include crops/blocks typed in this session but not saved yet.
  const liveRefs: Refs = useMemo(() => {
    const crops = new Map(refs.crops.map((c) => [c.id, c]));
    const blocks = new Map(refs.blocks.map((b) => [b.id, b]));
    for (const r of data.crops) {
      if (r.archived) {
        if (r.id) crops.delete(r.id);
        continue;
      }
      if (r.values.name?.trim()) crops.set(r.id ?? r.key, { id: r.id ?? r.key, label: cropLabel({ name: r.values.name.trim(), variety: r.values.variety?.trim() }) });
    }
    for (const r of data.blocks) {
      if (r.archived) {
        if (r.id) blocks.delete(r.id);
        continue;
      }
      if (r.values.name?.trim()) blocks.set(r.id ?? r.key, { id: r.id ?? r.key, label: r.values.name.trim() });
    }
    return { crops: [...crops.values()], blocks: [...blocks.values()] };
  }, [data.crops, data.blocks, refs]);

  const errorsFor = useCallback(
    (k: SheetKey, r: GridRow): Record<string, string> => {
      const st = status(k, r);
      if (st === "clean" || st === "removed") return serverErrors[`${k}:${r.key}`] ?? {};
      return { ...validateRow(k, r.values, liveRefs).errors, ...(serverErrors[`${k}:${r.key}`] ?? {}) };
    },
    [status, liveRefs, serverErrors],
  );
  const errorCount = useMemo(() => {
    let n = 0;
    for (const k of ORDER) for (const r of changes[k]) if (Object.keys(errorsFor(k, r)).length) n++;
    return n;
  }, [changes, errorsFor]);

  // Warn before leaving with unsaved edits.
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (changeCount) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [changeCount]);

  // --- mutations ---
  const update = (fn: (d: Sheets) => Sheets, snapshot = true) => {
    if (snapshot) setHistory((h) => [...h.slice(-49), data]);
    setData((d) => {
      const next = fn(d);
      // Always keep one empty row at the bottom for typing.
      for (const k of ORDER) {
        const last = next[k][next[k].length - 1];
        if (!last || last.id || !isBlankRow(last.values)) next[k] = [...next[k], blankRow()];
      }
      return next;
    });
  };

  const setCell = (rowKey: string, col: string, value: string) =>
    update(
      (d) => ({ ...d, [sheet]: d[sheet].map((r) => (r.key === rowKey ? { ...r, values: { ...r.values, [col]: value } } : r)) }),
      false,
    );

  const undo = () => {
    setHistory((h) => {
      const prev = h[h.length - 1];
      if (prev) setData(prev);
      return h.slice(0, -1);
    });
  };

  const addRows = (n: number) => update((d) => ({ ...d, [sheet]: [...d[sheet].filter((r) => r.id || !isBlankRow(r.values)), ...Array.from({ length: n }, blankRow)] }));

  const toggleRemove = (rowKey: string) =>
    update((d) => ({
      ...d,
      [sheet]: d[sheet].flatMap((r) => (r.key !== rowKey ? [r] : r.id ? [{ ...r, archived: !r.archived }] : [])),
    }));

  const duplicateRow = (rowKey: string) =>
    update((d) => {
      const i = d[sheet].findIndex((r) => r.key === rowKey);
      const src = d[sheet][i];
      if (!src) return d;
      const values = { ...src.values };
      if (sheet === "plantings") values.batch_code = values.batch_code ? `${values.batch_code}-copy` : "";
      else values.name = values.name ? `${values.name} (copy)` : "";
      const rows = [...d[sheet]];
      rows.splice(i + 1, 0, { key: newKey(), values });
      return { ...d, [sheet]: rows };
    });

  // Paste a block of cells from Excel starting at the focused cell.
  const onPaste = (e: React.ClipboardEvent, rowKey: string, colKey: string) => {
    const text = e.clipboardData.getData("text/plain");
    if (!text.includes("\t") && !text.includes("\n")) return; // single value: normal paste
    e.preventDefault();
    const grid = parseClipboard(text);
    if (!grid.length) return;
    const colIdx = columns.findIndex((c) => c.key === colKey);
    // If the first pasted row looks like our headings, skip it.
    const first = grid[0]!.map((s) => s.trim().toLowerCase());
    const isHeader = first.filter((s) => columns.some((c) => c.label.toLowerCase() === s)).length >= Math.min(2, first.length);
    const body = isHeader ? grid.slice(1) : grid;
    // With a heading row, match columns by heading (any order, unknown headings ignored);
    // without one, fill left to right from the clicked cell like Excel does.
    const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9%]/g, "");
    const byHeading = isHeader ? first.map((h) => columns.find((c) => norm(c.label) === norm(h) || norm(c.key) === norm(h)) ?? null) : null;
    const ignored = isHeader ? grid[0]!.filter((_, j) => !byHeading![j] && grid[0]![j]!.trim()) : [];
    update((d) => {
      const rows = [...d[sheet]];
      let start = rows.findIndex((r) => r.key === rowKey);
      if (start < 0) start = rows.length;
      body.forEach((cells, i) => {
        const at = start + i;
        while (rows.length <= at) rows.push(blankRow());
        const r = rows[at]!;
        const values = { ...r.values };
        cells.forEach((v, j) => {
          const col = byHeading ? byHeading[j] : columns[colIdx + j];
          if (col) values[col.key] = v.trim();
        });
        rows[at] = { ...r, values };
      });
      return { ...d, [sheet]: rows };
    });
    setBanner({
      tone: "info",
      text: tr("Pasted {0} row{1}{2}. Check the highlighted rows, then press Save.", [body.length, body.length === 1 ? "" : "s", isHeader ? tr(" (columns matched by heading)") : ""]),
      details: ignored.length ? [tr("Columns not recognised and skipped: {0}", [ignored.map((x) => `“${x}”`).join(", ")])] : undefined,
    });
  };

  // Arrow / Enter navigation between cells.
  const onKeyDown = (e: React.KeyboardEvent<HTMLElement>, rowIdx: number, colIdx: number) => {
    const move = (dr: number, dc: number) => {
      const el = tableRef.current?.querySelector<HTMLElement>(`[data-cell="${rowIdx + dr}:${colIdx + dc}"]`);
      if (el) {
        e.preventDefault();
        el.focus();
        if (el instanceof HTMLInputElement) el.select();
      }
    };
    const t = e.currentTarget as HTMLInputElement;
    const atStart = !(t instanceof HTMLInputElement) || (t.selectionStart === 0 && t.selectionEnd === 0);
    const atEnd = !(t instanceof HTMLInputElement) || t.selectionStart === t.value.length;
    if (e.key === "Enter" && !e.shiftKey) move(1, 0);
    else if (e.key === "Enter" && e.shiftKey) move(-1, 0);
    else if (e.key === "ArrowDown" && !(t instanceof HTMLSelectElement)) move(1, 0);
    else if (e.key === "ArrowUp" && !(t instanceof HTMLSelectElement)) move(-1, 0);
    else if (e.key === "ArrowRight" && atEnd) move(0, 1);
    else if (e.key === "ArrowLeft" && atStart) move(0, -1);
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && history.length) {
      e.preventDefault();
      undo();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      save();
    }
  };

  // --- save ---
  const save = (confirm?: RescheduleDecisions) => {
    if (!changeCount || saving) return;
    if (errorCount) {
      const firstSheet = ORDER.find((k) => changes[k].some((r) => Object.keys(errorsFor(k, r)).length));
      if (firstSheet) setSheet(firstSheet);
      setBanner({ tone: "error", text: tr("{0} row{1} a problem (red cells). Fix them, then save. Nothing has been saved yet.", [errorCount, errorCount === 1 ? tr(" has") : tr("s have")]) });
      return;
    }
    const payload = Object.fromEntries(
      ORDER.map((k) => [k, changes[k].map((r) => ({ key: r.key, id: r.id, revision: r.revision, values: r.values, archived: r.archived }))]),
    );
    startSave(async () => {
      const parts0: string[] = [];
      const res = await saveWorkbookAction(farmId, payload, confirm);
      if (!res.ok && res.preview) {
        setPreview(res.preview); // crew tasks are affected: show it before anything is saved
        return;
      }
      setPreview(null);
      if (res.ok) {
        const c = res.counts;
        const moved = res.rescheduled?.batches.reduce((n, b) => n + b.move.length, 0) ?? 0;
        if (moved) parts0.push(tr("{0} task{1} moved with their batch", [moved, moved === 1 ? "" : "s"]));
        const parts = ORDER.flatMap((k) => {
          const x = c[k];
          const bits = [x.created && tr("{0} added", [x.created]), x.updated && tr("{0} updated", [x.updated]), x.removed && tr("{0} removed", [x.removed])].filter(Boolean);
          return bits.length ? [tr("{0}: {1}", [tr(SHEETS[k].title), bits.join(", ")])] : [];
        });
        setServerErrors({});
        setHistory([]);
        savedMessage = tr("Saved. {0}", [[...parts, ...parts0].join(" · ")]);
        setBanner({ tone: "ok", text: savedMessage }); // shown now, and again if the sheet is rebuilt by the refresh
        router.refresh();
      } else {
        setServerErrors(res.errors ?? {});
        const firstSheet = ORDER.find((k) => Object.keys(res.errors ?? {}).some((e) => e.startsWith(`${k}:`)));
        if (firstSheet) setSheet(firstSheet);
        setBanner({ tone: "error", text: res.message });
      }
    });
  };

  const discard = () => {
    if (!confirm(tr("Throw away all unsaved changes on every sheet?"))) return;
    setData({
      crops: [...initial.crops, blankRow()],
      plantings: [...initial.plantings, blankRow()],
      blocks: [...initial.blocks, blankRow()],
    });
    setServerErrors({});
    setHistory([]);
    setBanner(null);
  };

  // --- import ---
  const onImport = async (file: File) => {
    setImporting(true);
    setBanner(null);
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch(`/farms/${farmId}/workbook/import`, { method: "POST", body });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Import failed");
      const summary: string[] = [];
      let firstSheet: SheetKey | null = null;
      const next: Sheets = { ...data };
      for (const k of ORDER) {
        const incoming: { id?: string; values: Record<string, string> }[] = json[k] ?? [];
        if (!incoming.length) continue;
        firstSheet ??= k;
        let added = 0,
          changed = 0,
          unchanged = 0;
        const rows = [...next[k].filter((r) => r.id || !isBlankRow(r.values))];
        const nk = (v: Record<string, string>) =>
          k === "crops" ? `${(v.name ?? "").trim().toLowerCase()}|${(v.variety ?? "").trim().toLowerCase()}` : k === "blocks" ? (v.name ?? "").trim().toLowerCase() : (v.batch_code ?? "").trim().toLowerCase();
        for (const inc of incoming) {
          const key = nk(inc.values);
          const idx = rows.findIndex((r) => (inc.id && r.id === inc.id) || (!r.archived && key !== "|" && key !== "" && nk(r.values) === key));
          if (idx >= 0) {
            // Columns present in the file overwrite the row (empty cells too — they may be intentional).
            const merged = { ...rows[idx]!.values, ...inc.values };
            if (same(merged, rows[idx]!.values)) unchanged++;
            else changed++;
            rows[idx] = { ...rows[idx]!, values: merged };
          } else {
            rows.push({ key: newKey(), values: inc.values });
            added++;
          }
        }
        next[k] = rows;
        summary.push(tr("{0}: {1} new, {2} changed, {3} unchanged", [tr(SHEETS[k].title), added, changed, unchanged]));
      }
      update(() => next);
      if (firstSheet) setSheet(firstSheet);
      setBanner({
        tone: "info",
        text: tr("Imported “{0}” for review — nothing is saved yet. New rows are green, changed rows are yellow. Check them, then press Save.", [file.name]),
        details: [...summary, ...(json.warnings ?? [])],
      });
    } catch (e) {
      setBanner({ tone: "error", text: e instanceof Error ? e.message : tr("Import failed.") });
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  // --- view ---
  const visible = useMemo(() => {
    let rows = data[sheet];
    const q = query.trim().toLowerCase();
    if (q) rows = rows.filter((r) => Object.values(r.values).some((v) => v?.toLowerCase().includes(q)));
    if (sort) {
      const blankLast = (r: GridRow) => (!r.id && isBlankRow(r.values) ? 1 : 0);
      const col = columns.find((c) => c.key === sort.col);
      const num = col?.type === "number" || col?.type === "integer";
      rows = [...rows].sort((a, b) => {
        const bl = blankLast(a) - blankLast(b);
        if (bl) return bl;
        const av = a.values[sort.col] ?? "";
        const bv = b.values[sort.col] ?? "";
        if (num) return ((av === "" ? Infinity : Number(av)) - (bv === "" ? Infinity : Number(bv))) * sort.dir;
        return av.localeCompare(bv, undefined, { numeric: true, sensitivity: "base" }) * sort.dir;
      });
    }
    return rows;
  }, [data, sheet, query, sort, columns]);

  const focusCol = focus ? columns.find((c) => c.key === focus.col) : null;
  const focusRow = focus ? data[sheet].find((r) => r.key === focus.row) : null;
  const focusErr = focusRow && focus ? errorsFor(sheet, focusRow)[focus.col] : undefined;
  const cropDefaults = (label: string) => {
    const r = data.crops.find((c) => c.values.name && cropLabel({ name: c.values.name.trim(), variety: c.values.variety?.trim() }).toLowerCase() === label.trim().toLowerCase());
    return r?.values;
  };

  return (
    <div>
      {preview && <ReschedulePreviewDialog preview={preview} pending={saving} onCancel={() => setPreview(null)} onConfirm={(d) => save(d)} />}
      {/* Sheet tabs */}
      <div role="tablist" aria-label={tr("Workbook sheets")} className="wb-tabs mb-4 flex flex-wrap gap-2">
        {ORDER.map((k) => {
          const n = data[k].filter((r) => !r.archived && !(!r.id && isBlankRow(r.values))).length;
          const c = changes[k].length;
          return (
            <button
              key={k}
              role="tab"
              aria-selected={sheet === k}
              type="button"
              onClick={() => {
                setSheet(k);
                setSort(null);
                const u = new URL(window.location.href);
                u.searchParams.set("sheet", k);
                window.history.replaceState(null, "", u);
              }}
              className={`btn ${sheet === k ? "btn-primary" : "btn-secondary"}`}
            >
              {tr(SHEETS[k].title)}
              <span className={`rounded-full px-2 py-0.5 text-xs ${sheet === k ? "bg-white/20" : "bg-paper"}`}>{n}</span>
              {c > 0 && <span className="chip chip-warn" title={tr("Unsaved changes")}>{c}{" "}{tr("unsaved")}</span>}
            </button>
          );
        })}
      </div>

      <p className="mb-3 max-w-3xl text-sm text-muted">{tr(SHEETS[sheet].help)}</p>

      {/* Toolbar */}
      <div className="wb-toolbar mb-3 flex flex-wrap items-center gap-2 no-print">
        <div className="wb-search-box relative">
          <label htmlFor="wb-search" className="sr-only">{tr("Search this sheet")}</label>
          <input id="wb-search" className="input wb-search w-56" placeholder={tr("Search this sheet…")} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        {canEdit && (
          <>
            <button type="button" className="btn btn-secondary" onClick={() => addRows(1)}>{tr("+ Row")}</button>
            <button type="button" className="btn btn-secondary" onClick={() => addRows(10)}>{tr("+ 10 rows")}</button>
            <button type="button" className="btn btn-secondary" onClick={undo} disabled={!history.length} title={tr("Undo (Ctrl+Z)")}><Undo2 className="h-4 w-4" aria-hidden="true" />{" "}{tr("Undo")}</button>
            <button type="button" className="btn btn-secondary" onClick={() => fileRef.current?.click()} disabled={importing}>
              {importing ? tr("Reading file…") : tr("Import Excel / CSV")}
            </button>
            <input ref={fileRef} type="file" accept=".xlsx,.csv,.tsv,.txt" className="hidden" aria-label={tr("Choose a file to import")} onChange={(e) => e.target.files?.[0] && onImport(e.target.files[0])} />
          </>
        )}
        <a className="btn btn-secondary" href={`/farms/${farmId}/workbook/export`} download>{tr("Download Excel")}</a>
        <div className="flex-1" />
        {canEdit && (
          <>
            <span className="text-sm text-muted" aria-live="polite">
              {changeCount ? tr("{0} unsaved change{1}", [changeCount, changeCount === 1 ? "" : "s"]) : tr("All changes saved")}
              {errorCount ? tr(" · {0} need fixing", [errorCount]) : ""}
            </span>
            {changeCount > 0 && <button type="button" className="btn btn-ghost" onClick={discard}>{tr("Discard")}</button>}
            <button type="button" className="btn btn-primary" onClick={() => save()} disabled={!changeCount || saving} title={tr("Save (Ctrl+S)")}>
              {saving ? tr("Saving…") : tr("Save changes")}
            </button>
          </>
        )}
      </div>

      {banner && (
        <div role={banner.tone === "error" ? "alert" : "status"} className={`mb-3 rounded-xl border px-4 py-3 text-sm ${banner.tone === "error" ? "border-red-200 bg-red-50 text-red-800" : banner.tone === "ok" ? "border-forest-200 bg-forest-50 text-forest-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
          <div className="flex items-start justify-between gap-3">
            <p>{tr(banner.text)}</p>
            <button type="button" className="text-xs underline" onClick={() => setBanner(null)}>{tr("Dismiss")}</button>
          </div>
          {banner.details && banner.details.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-xs">
              {banner.details.map((d) => <li key={d}>{tr(d)}</li>)}
            </ul>
          )}
        </div>
      )}

      {!canEdit && <p className="mb-3 rounded-xl border border-line bg-white px-4 py-2 text-sm text-muted">{tr("You can view this workbook. Only owners and managers can change it.")}</p>}

      {/* Help bar for the focused cell */}
      <div className="mb-2 min-h-[1.75rem] text-sm" aria-live="polite">
        {focusCol ? (
          <p className={focusErr ? "text-red-700" : "text-muted"}>
            <strong className="text-ink">{tr(focusCol.label)}{focusCol.required ? tr(" (required)") : ""}:</strong> {focusErr ? tr("Problem: {0}", [focusErr]) : tr(focusCol.help)}
          </p>
        ) : (
          <p className="text-muted">{tr("Click a cell to type. Paste a block of cells straight from Excel. Enter or arrow keys move between cells; Ctrl+S saves.")}</p>
        )}
      </div>

      <p className="mb-2 text-xs text-muted sm:hidden">{tr("Swipe sideways to see every column.")}</p>
      <div className="grid-wrap" role="region" aria-label={tr("{0} grid", [tr(SHEETS[sheet].title)])} tabIndex={0}>
        <table
          ref={tableRef}
          className="sheet"
          aria-label={tr(SHEETS[sheet].title)}
          style={{ width: 48 + columns.reduce((n, c) => n + c.width, 0) + (sheet !== "blocks" ? 70 : 0) + (canEdit ? 92 : 0) }}
        >
          <colgroup>
            <col style={{ width: 48 }} />
            {columns.map((c) => <col key={c.key} style={{ width: c.width }} />)}
            {sheet !== "blocks" && <col style={{ width: 70 }} />}
            {canEdit && <col style={{ width: 92 }} />}
          </colgroup>
          <thead>
            <tr>
              <th className="rownum" scope="col">#</th>
              {columns.map((c) => (
                <th key={c.key} scope="col" title={tr(c.help)} aria-sort={sort?.col === c.key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
                  <button type="button" className="w-full text-left hover:underline" onClick={() => setSort((s) => (s?.col === c.key ? (s.dir === 1 ? { col: c.key, dir: -1 } : null) : { col: c.key, dir: 1 }))}>
                    {tr(c.label)}
                    {c.required && <span className="text-clay"> *</span>}
                    {sort?.col === c.key ? (sort.dir === 1 ? <ChevronUp className="ml-0.5 inline h-3.5 w-3.5" aria-hidden="true" /> : <ChevronDown className="ml-0.5 inline h-3.5 w-3.5" aria-hidden="true" />) : null}
                  </button>
                </th>
              ))}
              {sheet !== "blocks" && <th scope="col">{tr("Open")}</th>}
              {canEdit && <th scope="col"><span className="sr-only">{tr("Row actions")}</span></th>}
            </tr>
          </thead>
          <tbody>
            {visible.map((r, ri) => {
              const st = status(sheet, r);
              const errs = errorsFor(sheet, r);
              const defaults = sheet === "plantings" && !r.id && r.values.crop ? cropDefaults(r.values.crop) : undefined;
              return (
                <tr key={r.key} className={st === "clean" ? "" : st} data-row={r.values[sheet === "plantings" ? "batch_code" : "name"] || undefined}>
                  <td className="rownum">{st === "new" ? tr("new") : ri + 1}</td>
                  {columns.map((c, ci) => {
                    const v = r.values[c.key] ?? "";
                    const err = errs[c.key];
                    const label = tr("{0} row {1}, {2}", [tr(SHEETS[sheet].singular), ri + 1, tr(c.label)]);
                    const placeholder =
                      defaults && (c.key === "spacing_cm" || c.key === "row_spacing_cm" || c.key === "watering") && defaults[c.key]
                        ? tr("crop default: {0}", [defaults[c.key]])
                        : c.key === "expected_harvest_on"
                          ? "auto"
                          : undefined;
                    const common = {
                      "data-cell": `${ri}:${ci}`,
                      "aria-label": label,
                      "aria-invalid": err ? true : undefined,
                      title: err ?? undefined,
                      disabled: !canEdit || r.archived,
                      onFocus: () => {
                        setFocus({ row: r.key, col: c.key });
                        setHistory((h) => [...h.slice(-49), data]);
                      },
                      onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => onKeyDown(e, ri, ci),
                    };
                    return (
                      <td key={c.key} className={err ? "err" : focus?.row === r.key && focus.col === c.key ? "selected" : ""}>
                        {c.type === "select" ? (
                          <select {...common} value={v} onChange={(e) => setCell(r.key, c.key, e.target.value)}>
                            <option value="">{c.key === "status" ? tr("planned") : "—"}</option>
                            {c.options?.map((o) => <option key={o} value={o}>{tr(o)}</option>)}
                          </select>
                        ) : (
                          <input
                            {...common}
                            type="text"
                            inputMode={c.type === "number" || c.type === "integer" ? "decimal" : undefined}
                            list={c.type === "crop" ? "wb-crops" : c.type === "block" ? "wb-blocks" : undefined}
                            value={v}
                            placeholder={tr(placeholder)}
                            onChange={(e) => setCell(r.key, c.key, e.target.value)}
                            onPaste={(e) => onPaste(e, r.key, c.key)}
                            autoComplete="off"
                          />
                        )}
                      </td>
                    );
                  })}
                  {sheet !== "blocks" && (
                    <td className="text-center">
                      {r.id && !r.archived ? (
                        <a className="text-xs font-semibold text-forest-700 underline" href={`/farms/${farmId}/${sheet === "crops" ? "crops" : "batches"}/${r.id}`}>
                          {sheet === "crops" ? tr("Guide") : tr("Open")}
                        </a>
                      ) : null}
                    </td>
                  )}
                  {canEdit && (
                    <td className="whitespace-nowrap px-1 text-center">
                      {!(st === "clean" && !r.id) && (
                        <>
                          <button type="button" className="btn btn-ghost btn-sm px-1.5" onClick={() => duplicateRow(r.key)} title={tr("Duplicate row")} aria-label={tr("Duplicate row {0}", [ri + 1])}><Copy className="h-4 w-4" /></button>
                          <button type="button" className="btn btn-ghost btn-sm px-1.5" onClick={() => toggleRemove(r.key)} title={r.archived ? tr("Keep row") : tr("Remove row")} aria-label={r.archived ? tr("Keep row {0}", [ri + 1]) : tr("Remove row {0}", [ri + 1])}>
                            {r.archived ? <RotateCcw className="h-4 w-4" /> : <X className="h-4 w-4" />}
                          </button>
                        </>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <datalist id="wb-crops">{liveRefs.crops.map((c) => <option key={c.id} value={c.label} />)}</datalist>
      <datalist id="wb-blocks">{liveRefs.blocks.map((b) => <option key={b.id} value={b.label} />)}</datalist>
      <p className="mt-3 text-xs text-muted">{tr("Yellow = changed, green = new, red outline = needs fixing, struck-through = will be removed when you save. Removing a crop or block is blocked while batches still use it.")}</p>
    </div>
  );
}
