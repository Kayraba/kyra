// Shared definition of the Excel-style workbook: used by the grid UI, the server
// validation, and Excel import/export, so all three always agree.
import { normalizeDateInput } from "./dates";
import { PLANTING_STATUSES, cropLabel } from "./crops";

export type SheetKey = "crops" | "plantings" | "blocks";
export type ColType = "text" | "longtext" | "number" | "integer" | "date" | "select" | "crop" | "block";

export interface ColumnDef {
  key: string;
  label: string;
  type: ColType;
  required?: boolean;
  options?: readonly string[];
  help: string;
  width: number; // px
  max?: number;
}

export const SHEETS: Record<SheetKey, { title: string; singular: string; help: string; columns: ColumnDef[] }> = {
  crops: {
    title: "Crops",
    singular: "crop",
    help: "Reusable information about each crop you grow — one row per crop or variety. Planting batches use these as their defaults.",
    columns: [
      { key: "name", label: "Crop", type: "text", required: true, help: "e.g. Tomato, Olive, Hazelnut", width: 170, max: 120 },
      { key: "variety", label: "Variety", type: "text", help: "Optional. Two rows can share a crop name with different varieties.", width: 150, max: 120 },
      { key: "family", label: "Family", type: "text", help: "Optional plant family, useful for rotation (e.g. Solanaceae).", width: 140, max: 120 },
      { key: "days_to_harvest", label: "Days to harvest", type: "integer", help: "Your usual days from sowing to first harvest. Used to estimate harvest dates.", width: 120 },
      { key: "nursery_days", label: "Nursery days", type: "integer", help: "Days seedlings spend in the nursery before transplanting. 0 or blank = sown directly in the field.", width: 110 },
      { key: "germination_pct", label: "Germination %", type: "integer", help: "Share of seeds that come up (from the seed packet or your experience). Used for the seed order list.", width: 110 },
      { key: "harvest_weeks", label: "Harvest weeks", type: "integer", help: "How many weeks you usually keep harvesting. Used for the season plan.", width: 110 },
      { key: "spacing_cm", label: "Plant spacing (cm)", type: "number", help: "Default distance between plants. Copied to new batches.", width: 130 },
      { key: "row_spacing_cm", label: "Row spacing (cm)", type: "number", help: "Default distance between rows. Copied to new batches.", width: 130 },
      { key: "watering", label: "Default watering", type: "longtext", help: "Your usual watering routine. Copied to new batches, which can then differ.", width: 220, max: 2000 },
      { key: "yield_per_plant", label: "Expected yield per plant", type: "number", help: "Your own expectation per plant/tree, for planning revenue. Leave blank if unsure.", width: 150 },
      { key: "yield_unit", label: "Yield unit", type: "text", help: "e.g. kg, pieces, heads", width: 100, max: 30 },
      { key: "planned_price", label: "Planned price per unit", type: "number", help: "Price you expect per yield unit, in the farm currency. For planning only.", width: 150 },
      { key: "notes", label: "Notes", type: "longtext", help: "Anything else about this crop.", width: 240, max: 4000 },
    ],
  },
  plantings: {
    title: "Planting batches",
    singular: "batch",
    help: "One row per batch you plant. Each batch keeps its own date, block, spacing, watering and notes — editing one never changes another.",
    columns: [
      { key: "batch_code", label: "Batch", type: "text", required: true, help: "Short unique name, e.g. TOM-2026-01.", width: 130, max: 60 },
      { key: "crop", label: "Crop", type: "crop", required: true, help: "Pick a crop from your Crops sheet (or paste its exact name).", width: 190 },
      { key: "block", label: "Block / field", type: "block", help: "Where it is planted. Pick from your Blocks sheet.", width: 150 },
      { key: "sown_on", label: "Sown in nursery", type: "date", help: "Nursery sowing date, if raised as seedlings. Leave blank for direct sowing.", width: 130 },
      { key: "planted_on", label: "Planted on", type: "date", help: "Date transplanted, or sown directly in the field (YYYY-MM-DD or DD/MM/YYYY).", width: 130 },
      { key: "quantity", label: "Quantity", type: "number", help: "How many plants, trees, seeds, rows…", width: 100 },
      { key: "quantity_unit", label: "Unit", type: "text", help: "e.g. plants, trees, kg seed, rows", width: 100, max: 30 },
      { key: "spacing_cm", label: "Plant spacing (cm)", type: "number", help: "Blank = copy the crop's default when saved.", width: 130 },
      { key: "row_spacing_cm", label: "Row spacing (cm)", type: "number", help: "Blank = copy the crop's default when saved.", width: 130 },
      { key: "watering", label: "Watering for this batch", type: "longtext", help: "Blank = copy the crop's default when saved.", width: 220, max: 2000 },
      { key: "expected_harvest_on", label: "Expected harvest", type: "date", help: "Blank = planted date + crop's days to harvest.", width: 140 },
      { key: "ends_on", label: "Block free from", type: "date", help: "When the block is cleared and free again. Leave blank for trees/perennials or if not known yet.", width: 140 },
      { key: "status", label: "Status", type: "select", options: PLANTING_STATUSES, help: "planned, growing, harvesting, finished or failed", width: 120 },
      { key: "notes", label: "Notes", type: "longtext", help: "Anything specific to this batch.", width: 240, max: 4000 },
    ],
  },
  blocks: {
    title: "Blocks & fields",
    singular: "block",
    help: "The places you grow: fields, blocks, greenhouses, orchard rows.",
    columns: [
      { key: "name", label: "Name", type: "text", required: true, help: "e.g. North field, Greenhouse 2, Block A", width: 180, max: 120 },
      { key: "kind", label: "Type", type: "text", help: "e.g. field, greenhouse, orchard, nursery", width: 140, max: 60 },
      { key: "area", label: "Area", type: "number", help: "Size of the block.", width: 110 },
      { key: "area_unit", label: "Area unit", type: "select", options: ["m2", "ha", "acre"], help: "m2, ha or acre", width: 100 },
      { key: "notes", label: "Notes", type: "longtext", help: "Soil, irrigation, access…", width: 280, max: 4000 },
    ],
  },
};

export type RowValues = Record<string, string>;
export interface GridRow {
  key: string; // client-side key
  id?: string; // database id once saved
  revision?: number;
  values: RowValues;
  archived?: boolean; // marked for removal
}

export interface RefOption { id: string; label: string }
export interface Refs { crops: RefOption[]; blocks: RefOption[] }

function norm(s: string) {
  return s.trim().toLowerCase().replace(/\s+/g, " ").replace(/[–—]/g, "-");
}

/** Resolve typed/pasted text to a crop/block id. Accepts "Name — Variety", "Name - Variety", "Name (Variety)" or a unique "Name". */
export function resolveRef(text: string, options: RefOption[]): { id: string } | { error: string } {
  const t = norm(text);
  if (!t) return { error: "Required" };
  const exact = options.filter((o) => norm(o.label) === t);
  if (exact.length === 1) return { id: exact[0]!.id };
  const paren = t.match(/^(.*)\((.*)\)$/);
  if (paren) {
    const alt = `${paren[1]!.trim()} - ${paren[2]!.trim()}`;
    const m = options.filter((o) => norm(o.label) === alt);
    if (m.length === 1) return { id: m[0]!.id };
  }
  const prefix = options.filter((o) => norm(o.label).split(" - ")[0] === t);
  if (prefix.length === 1) return { id: prefix[0]!.id };
  if (prefix.length > 1) return { error: `"${text}" matches ${prefix.length} varieties — pick one` };
  return { error: `"${text}" is not on the list` };
}

export type CellValue = string | number | null;
export interface ValidatedRow { data: Record<string, CellValue>; errors: Record<string, string> }

export function validateRow(sheet: SheetKey, values: RowValues, refs: Refs): ValidatedRow {
  const data: Record<string, CellValue> = {};
  const errors: Record<string, string> = {};
  for (const col of SHEETS[sheet].columns) {
    const raw = (values[col.key] ?? "").trim();
    if (!raw) {
      if (col.required) errors[col.key] = "Required";
      data[col.key] = null;
      continue;
    }
    switch (col.type) {
      case "text":
      case "longtext":
        if (col.max && raw.length > col.max) errors[col.key] = `Max ${col.max} characters`;
        data[col.key] = raw;
        break;
      case "number":
      case "integer": {
        const n = Number(raw.replace(/\s/g, "").replace(/,(?=\d{1,2}$)/, ".").replace(/,/g, ""));
        if (!Number.isFinite(n)) errors[col.key] = "Must be a number";
        else if (n < 0) errors[col.key] = "Cannot be negative";
        else if (col.type === "integer" && !Number.isInteger(n)) errors[col.key] = "Whole number";
        else if ((col.key.endsWith("spacing_cm") || col.key === "days_to_harvest" || col.key === "harvest_weeks") && n === 0) errors[col.key] = "Must be more than 0";
        else if (col.key === "nursery_days" && n > 365) errors[col.key] = "At most 365";
        else if (col.key === "germination_pct" && (n < 1 || n > 100)) errors[col.key] = "Between 1 and 100";
        else if (col.key === "harvest_weeks" && n > 520) errors[col.key] = "At most 520";
        else if (col.key === "days_to_harvest" && n > 3650) errors[col.key] = "At most 3650";
        data[col.key] = n;
        break;
      }
      case "date": {
        const d = normalizeDateInput(raw);
        if (!d) errors[col.key] = "Use YYYY-MM-DD or DD/MM/YYYY";
        data[col.key] = d;
        break;
      }
      case "select": {
        const opt = col.options?.find((o) => o.toLowerCase() === raw.toLowerCase());
        if (!opt) errors[col.key] = `One of: ${col.options?.join(", ")}`;
        data[col.key] = opt ?? null;
        break;
      }
      case "crop":
      case "block": {
        const r = resolveRef(raw, col.type === "crop" ? refs.crops : refs.blocks);
        if ("error" in r) errors[col.key] = r.error;
        data[col.key] = "id" in r ? r.id : null;
        break;
      }
    }
  }
  if (sheet === "plantings" && typeof data.planted_on === "string" && typeof data.ends_on === "string" && data.ends_on < data.planted_on && !errors.ends_on)
    errors.ends_on = "Can't be before the planting date";
  if (sheet === "plantings" && typeof data.planted_on === "string" && typeof data.sown_on === "string" && data.sown_on > data.planted_on && !errors.sown_on)
    errors.sown_on = "Nursery sowing must be on or before planting";
  return { data, errors };
}

export function isBlankRow(values: RowValues): boolean {
  return Object.values(values).every((v) => !v || !v.trim());
}

export { cropLabel };
