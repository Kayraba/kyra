// Translation for Kyra. The English text is the key: t("Tasks") → "Tâches" in French.
//   • Placeholders: t("{0} plantings", [n]) — numbered, filled in after translating.
//   • A text with no entry is shown in English (never an error), and reported when
//     KYRA_I18N_REPORT is set, so missing entries can be found.
//   • Texts made elsewhere with numbers or codes in them (server messages, task titles
//     saved in the database) are matched against entries that contain placeholders, and
//     the parts that fill the placeholders are translated in turn.
// Data people type themselves (crop names, notes) goes through t() too and is shown as
// typed, unless it is exactly one of Kyra's own texts.
import { formatDate } from "@/domain/dates";
import { formatMoney } from "@/domain/money";
import { FR } from "./fr";

export type Locale = "fr" | "en";
export const LOCALES: Locale[] = ["fr", "en"];
export const DEFAULT_LOCALE: Locale = "fr";
export const LOCALE_COOKIE = "kyra_lang";
export const LOCALE_NAMES: Record<Locale, string> = { fr: "Français", en: "English" };
/** The BCP 47 tag used for dates, numbers and money. */
export const INTL: Record<Locale, string> = { fr: "fr-FR", en: "en-GB" };

export const isLocale = (v: unknown): v is Locale => v === "fr" || v === "en";

const DICTS: Record<Locale, Record<string, string>> = { fr: FR, en: {} };

const fill = (s: string, vars?: readonly unknown[]) => (vars && vars.length ? s.replace(/\{(\d+)\}/g, (m, i) => (Number(i) < vars.length ? String(vars[Number(i)] ?? "") : m)) : s);

// English plural endings passed in as placeholders ("batch{1}" with "es", "boundar{1}" with "ies")
// become the plain French plural "s" (or nothing for the singular "y").
const FR_PLURAL: Record<string, string> = { es: "s", ies: "s", y: "", s: "s", "": "" };
function suffixPlaceholders(en: string): Set<number> {
  const suffix = new Set<number>();
  for (const m of en.matchAll(/[A-Za-z]\{(\d+)\}/g)) suffix.add(Number(m[1]));
  return suffix;
}

// Values filled into a translated text are translated too when they are Kyra's own words
// (a task title, a crop name from the library); anything else is shown as it is.
function localVars(locale: Locale, en: string, vars: readonly unknown[], depth: number): readonly unknown[] {
  const suffix = suffixPlaceholders(en);
  return vars.map((v, i) => {
    if (typeof v !== "string") return v;
    if (suffix.has(i)) return v in FR_PLURAL ? FR_PLURAL[v] : v;
    return depth < 4 && /[A-Za-z]{2}/.test(v) ? translate(locale, v, undefined, depth + 1) : v;
  });
}

// Entries with placeholders, compiled once per locale into whole-text patterns.
type Pattern = { re: RegExp; to: string; order: number[]; en: string; spaceBefore: boolean[]; spaceAfter: boolean[] };
const PATTERNS = new Map<Locale, Pattern[]>();
function patterns(locale: Locale): Pattern[] {
  let list = PATTERNS.get(locale);
  if (list) return list;
  list = [];
  for (const [en, to] of Object.entries(DICTS[locale])) {
    if (!/\{\d+\}/.test(en)) continue;
    const order: number[] = [];
    const src = en
      .split(/(\{\d+\})/)
      .map((part) => {
        const m = /^\{(\d+)\}$/.exec(part);
        if (m) {
          order.push(Number(m[1]));
          // Inside brackets a placeholder can't contain brackets, so "{0} of {1} ({2})" splits at the last "(".
          return "\u0000";
        }
        return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      })
      .join("")
      .replace(/\\\(\u0000\\\)/g, "\\(([^()]*)\\)")
      .replace(/\u0000/g, "(.*?)");
    const bits = en.split(/(\{\d+\})/);
    const spaceBefore: boolean[] = [];
    const spaceAfter: boolean[] = [];
    bits.forEach((b, i) => {
      if (!/^\{\d+\}$/.test(b)) return;
      // A part may only start (end) with a space where it is glued to a word, as in "at the same time{2}".
      spaceBefore.push(!/[\p{L}\p{N}]$/u.test(bits[i - 1] ?? ""));
      spaceAfter.push(!/^[\p{L}\p{N}]/u.test(bits[i + 1] ?? ""));
    });
    list.push({ re: new RegExp(`^${src}$`, "s"), to, order, en, spaceBefore, spaceAfter });
  }
  // Longer fixed text first, so "{0} plantings in {1}" wins over "{0} {1}".
  list.sort((a, b) => b.en.replace(/\{\d+\}/g, "").length - a.en.replace(/\{\d+\}/g, "").length);
  PATTERNS.set(locale, list);
  return list;
}

const MISSES = new Set<string>();

function report(text: string) {
  if (typeof process === "undefined" || !process.env?.KYRA_I18N_REPORT || MISSES.has(text)) return;
  MISSES.add(text);
  if (typeof window === "undefined") {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("node:fs").appendFileSync(process.env.KYRA_I18N_REPORT, JSON.stringify(text) + "\n");
  }
}

export function translate(locale: Locale, text: string, vars?: readonly unknown[], depth = 0): string {
  if (locale === "en" || !text) return fill(text, vars);
  const hit = DICTS[locale][text];
  if (hit !== undefined) return fill(hit, vars && localVars(locale, text, vars, depth));
  if (vars && vars.length) {
    report(text);
    return fill(text, vars);
  }
  const r = loose(locale, text, depth);
  if (depth === 0 && r.miss === letters(text) && /[A-Za-z]{3}/.test(text)) report(text);
  return r.out;
}

const letters = (s: string) => (s.match(/[A-Za-z]/g) ?? []).length;

// A text with no entry of its own: split it with the entries that have placeholders and translate the
// parts. Of the ways a text can be split, the one that leaves the least English wins, so
// "CUC-01: Feed: Balanced fertiliser (e.g. NPK 10-10-10)" is read as "{code}: Feed: {library text}".
// `miss` counts the letters left untranslated.
type Loose = { out: string; miss: number };
const CACHE = new Map<string, Loose>();
// Texts that are already translations (a translated title passed through t() again) stay as they are.
const TRANSLATED = new Map<Locale, Set<string>>();
function isTranslation(locale: Locale, text: string) {
  let set = TRANSLATED.get(locale);
  if (!set) TRANSLATED.set(locale, (set = new Set(Object.values(DICTS[locale]).filter((v) => !/\{\d+\}/.test(v)))));
  return set.has(text);
}

function loose(locale: Locale, text: string, depth: number): Loose {
  const hit = DICTS[locale][text];
  if (hit !== undefined) return { out: hit, miss: 0 };
  if (isTranslation(locale, text)) return { out: text, miss: 0 };
  const key = `${locale}\u0000${text}`;
  const cached = CACHE.get(key);
  if (cached) return cached;
  let best: Loose = { out: text, miss: letters(text) };
  if (depth < 8 && text.includes("\n")) {
    // Multi-line texts made by Kyra (task details) are translated line by line.
    const lines = text.split("\n").map((line) => loose(locale, line, depth + 1));
    best = { out: lines.map((l) => l.out).join("\n"), miss: lines.reduce((n, l) => n + l.miss, 0) };
  } else if (depth < 8 && text.length <= 400 && best.miss > 0) {
    let tried = 0;
    for (const p of patterns(locale)) {
      const m = p.re.exec(text);
      if (!m) continue;
      const parts = p.order.map((_, i) => m[i + 1]!);
      // A part with a stray space at its edge means the split fell in the wrong place
      // (or the text is already translated, e.g. "Bonjour : x").
      if (parts.some((x, i) => (/^\s/.test(x) && p.spaceBefore[i]) || (/\s$/.test(x) && p.spaceAfter[i]))) continue;
      const suffix = suffixPlaceholders(p.en);
      const byIndex: string[] = [];
      let miss = 0;
      p.order.forEach((n, i) => {
        const part = parts[i]!;
        if (suffix.has(n) && part in FR_PLURAL) byIndex[n] = FR_PLURAL[part]!;
        else {
          const r = loose(locale, part, depth + 1);
          byIndex[n] = r.out;
          miss += r.miss;
        }
      });
      if (miss < best.miss) best = { out: fill(p.to, byIndex), miss };
      if (miss === 0 || ++tried >= 6) break;
    }
  }
  if (CACHE.size < 20000) CACHE.set(key, best);
  return best;
}

export interface T {
  (text: string | null | undefined, vars?: readonly unknown[]): string;
  locale: Locale;
  /** BCP 47 tag for Intl ("fr-FR"). */
  intl: string;
  date: (iso: string | null | undefined) => string;
  money: (minor: number, currency: string) => string;
  num: (n: number, opts?: Intl.NumberFormatOptions) => string;
}

export function makeT(locale: Locale): T {
  const t = ((text: string | null | undefined, vars?: readonly unknown[]) => (text == null ? "" : translate(locale, text, vars))) as T;
  t.locale = locale;
  t.intl = INTL[locale];
  t.date = (iso) => formatDate(iso, INTL[locale]);
  t.money = (minor, currency) => formatMoney(minor, currency, INTL[locale]);
  t.num = (n, opts) => n.toLocaleString(INTL[locale], opts);
  return t;
}
