// Excel (.xlsx) export and .xlsx/.csv import for the workbook.
// Import only *parses* a file into rows; nothing is saved until the person reviews
// the rows in the grid and presses Save.
import ExcelJS from "exceljs";
import { SHEETS, type SheetKey } from "@/domain/workbook";
import { normalizeDateInput } from "@/domain/dates";
import { parseCsv } from "@/domain/csv";
import type { WorkbookData } from "./workbook";
import { invalid } from "./errors";

const ID_HEADER = "Kyra ID (leave as is)";
const ORDER: SheetKey[] = ["crops", "plantings", "blocks"];

export async function exportWorkbook(data: WorkbookData, farmName: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Kyra";
  wb.created = new Date();
  for (const key of ORDER) {
    const def = SHEETS[key];
    const ws = wb.addWorksheet(def.title, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = [
      ...def.columns.map((c) => ({ header: c.label, key: c.key, width: Math.max(12, Math.round(c.width / 7)) })),
      { header: ID_HEADER, key: "__id", width: 38 },
    ];
    ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F4D3A" } };
    for (const r of data[key]) {
      const values: Record<string, unknown> = { __id: r.id };
      for (const c of def.columns) {
        const v = r.values[c.key] ?? "";
        values[c.key] = (c.type === "number" || c.type === "integer") && v !== "" ? Number(v) : v;
      }
      ws.addRow(values);
    }
    ws.getColumn("__id").font = { color: { argb: "FF888888" } };
  }
  const info = wb.addWorksheet("About");
  info.addRows([
    [`Kyra export — ${farmName}`],
    [`Exported ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`],
    [],
    ["You can edit this file in Excel and import it back on the Workbook page."],
    ["Rows with a Kyra ID update that record. Rows without one are added as new."],
    ["Nothing is saved until you review the imported rows and press Save."],
  ]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export interface ImportedRow {
  id?: string;
  values: Record<string, string>;
}
export type ImportResult = Partial<Record<SheetKey, ImportedRow[]>> & { warnings: string[] };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

function headerMap(sheet: SheetKey, headers: string[]): { map: (string | null)[]; score: number } {
  const cols = SHEETS[sheet].columns;
  let score = 0;
  const map = headers.map((h) => {
    const n = norm(h);
    if (!n) return null;
    if (n === norm(ID_HEADER) || n === "kyraid" || n === "id") return "__id";
    const c = cols.find((c) => norm(c.label) === n || norm(c.key) === n);
    if (c) score++;
    return c?.key ?? null;
  });
  return { map, score };
}

function cellText(v: ExcelJS.CellValue, colType: string | undefined): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "number") return colType === "date" ? (normalizeDateInput(v) ?? String(v)) : String(v);
  if (typeof v === "string" || typeof v === "boolean") return String(v).trim();
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((t) => t.text).join("").trim();
    if ("result" in v) return cellText(v.result as ExcelJS.CellValue, colType);
    if ("text" in v) return String(v.text).trim();
  }
  return "";
}

function guessSheet(name: string, headers: string[]): SheetKey | null {
  const n = norm(name);
  for (const k of ORDER) if (n === norm(SHEETS[k].title) || n === k || n === norm(SHEETS[k].singular)) return k;
  if (n.includes("batch") || n.includes("planting")) return "plantings";
  if (n.includes("block") || n.includes("field")) return "blocks";
  if (n.includes("crop")) return "crops";
  // Fall back to whichever sheet's headers match best.
  let best: SheetKey | null = null;
  let bestScore = 1;
  for (const k of ORDER) {
    const { score } = headerMap(k, headers);
    if (score > bestScore) {
      best = k;
      bestScore = score;
    }
  }
  return best;
}

function addRows(result: ImportResult, sheet: SheetKey, headers: string[], body: string[][], label: string) {
  const { map, score } = headerMap(sheet, headers);
  if (!score) {
    result.warnings.push(`"${label}": no recognised column headings — skipped.`);
    return;
  }
  const unknown = headers.filter((h, i) => h.trim() && !map[i]);
  if (unknown.length) result.warnings.push(`"${label}": ignored columns ${unknown.map((u) => `"${u}"`).join(", ")}.`);
  const rows: ImportedRow[] = [];
  for (const cells of body) {
    const values: Record<string, string> = {};
    let id: string | undefined;
    map.forEach((key, i) => {
      if (!key) return;
      const v = (cells[i] ?? "").trim();
      if (key === "__id") id = v || undefined;
      else values[key] = v;
    });
    if (Object.values(values).every((v) => !v)) continue;
    rows.push({ id, values });
  }
  if (rows.length > 5000) throw invalid(`"${label}" has more than 5000 rows. Split the file and import in parts.`);
  result[sheet] = [...(result[sheet] ?? []), ...rows];
}

export async function parseImport(file: { name: string; bytes: ArrayBuffer }): Promise<ImportResult> {
  const result: ImportResult = { warnings: [] };
  const lower = file.name.toLowerCase();
  if (file.bytes.byteLength > 5 * 1024 * 1024) throw invalid("File is larger than 5 MB.");
  if (lower.endsWith(".csv") || lower.endsWith(".txt") || lower.endsWith(".tsv")) {
    const text = new TextDecoder("utf-8").decode(file.bytes).replace(/^﻿/, "");
    const rows = parseCsv(text);
    if (rows.length < 2) throw invalid("The file has no data rows under the heading row.");
    const headers = rows[0]!;
    const sheet = guessSheet(file.name.replace(/\.[^.]+$/, ""), headers);
    if (!sheet) throw invalid("Couldn't tell whether this file is crops, planting batches or blocks. Use the same column headings as the Kyra export.");
    addRows(result, sheet, headers, rows.slice(1), file.name);
    return result;
  }
  if (!lower.endsWith(".xlsx")) throw invalid("Please upload an Excel .xlsx file or a .csv file. (For old .xls files, open them in Excel and 'Save As' .xlsx.)");
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(file.bytes);
  } catch {
    throw invalid("This file could not be read as an Excel workbook.");
  }
  let used = 0;
  wb.eachSheet((ws) => {
    if (norm(ws.name) === "about") return;
    const headerRow = ws.getRow(1);
    const headers: string[] = [];
    headerRow.eachCell({ includeEmpty: true }, (cell, col) => (headers[col - 1] = cellText(cell.value, undefined)));
    const sheet = guessSheet(ws.name, headers);
    if (!sheet) {
      result.warnings.push(`Sheet "${ws.name}" was not recognised — skipped.`);
      return;
    }
    const { map } = headerMap(sheet, headers);
    const types = map.map((k) => SHEETS[sheet].columns.find((c) => c.key === k)?.type);
    const body: string[][] = [];
    ws.eachRow({ includeEmpty: false }, (r, n) => {
      if (n === 1) return;
      const cells: string[] = [];
      for (let i = 0; i < headers.length; i++) cells.push(cellText(r.getCell(i + 1).value, types[i]));
      body.push(cells);
    });
    addRows(result, sheet, headers, body, ws.name);
    used++;
  });
  if (!used) throw invalid("No Crops, Planting batches or Blocks sheet was found in this workbook.");
  return result;
}
