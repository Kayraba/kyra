"use client";
import { useT } from "@/i18n/client";
import { Download, ExternalLink, Printer, Share2, Trash2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { PAPERS, PAPER_MM, POSTER_MAX_BYTES, downloadName, type Paper, type PosterMime } from "@/domain/posters";
import { removePosterAction, updatePosterAction } from "@/app/farms/[farmId]/poster-actions";
import { toast } from "./Toaster";

const PAPER_LABEL: Record<Paper, string> = { A5: "A5 (flyer)", A4: "A4", A3: "A3 (poster)", A2: "A2 (large poster)", Letter: "Letter (US)" };

/** A large picture that doesn't fit the upload limit is saved again as a high-quality JPEG. */
async function fitImage(file: File): Promise<File> {
  if (file.size <= POSTER_MAX_BYTES || !file.type.startsWith("image/")) return file;
  const bmp = await createImageBitmap(file);
  for (const [max, q] of [[5000, 0.92], [4000, 0.88], [3200, 0.85], [2400, 0.82]] as const) {
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", q));
    if (blob && blob.size <= POSTER_MAX_BYTES) return new File([blob], file.name.replace(/\.[a-z0-9]+$/i, "") + ".jpg", { type: "image/jpeg" });
  }
  return file;
}

export function PosterUpload({ farmId }: { farmId: string }) {
  const tr = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = new FormData(form);
        const picked = data.get("file");
        if (!(picked instanceof File) || !picked.size) return setError(tr("Choose a file first."));
        setBusy(true);
        setError(null);
        try {
          const file = await fitImage(picked);
          if (file.size > POSTER_MAX_BYTES) throw new Error(tr("The file is larger than 5 MB. Export the poster at a smaller size, or as a JPEG, and try again."));
          data.set("file", file, file.name);
          const res = await fetch(`/farms/${farmId}/posters/upload`, { method: "POST", body: data });
          const json = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
          if (!res.ok || !json.id) throw new Error(tr(json.error ?? "The poster could not be saved. Try again."));
          toast({ message: tr("Poster added.") });
          form.reset();
          setNote(null);
          router.push(`/farms/${farmId}/posters/${json.id}`);
          router.refresh();
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <div>
        <label className="label" htmlFor="p-file">{tr("Poster or flyer file")}</label>
        <input
          id="p-file"
          name="file"
          type="file"
          required
          accept="application/pdf,image/jpeg,image/png,image/webp"
          className="block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-forest-700 file:px-4 file:py-2 file:font-semibold file:text-white"
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            const title = e.currentTarget.form?.elements.namedItem("title") as HTMLInputElement | null;
            if (f && title && !title.value) title.value = f.name.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/^[0-9a-f]{6,}[-_]/i, "").replace(/[_-]+/g, " ").trim();
            setNote(f ? `${(f.size / 1024 / 1024).toFixed(1)} MB${f.size > POSTER_MAX_BYTES && f.type.startsWith("image/") ? tr(" — will be made smaller to fit 5 MB") : ""}` : null);
          }}
        />
        <p className="hint">{note ?? tr("PDF, JPEG, PNG or WebP, up to 5 MB.")}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-[1fr_11rem]">
        <div>
          <label className="label" htmlFor="p-title">{tr("Name")}</label>
          <input id="p-title" name="title" className="input" maxLength={120} placeholder={tr("e.g. Fresh vegetables poster")} />
        </div>
        <div>
          <label className="label" htmlFor="p-paper">{tr("Paper size")}</label>
          <select id="p-paper" name="paper" className="select" defaultValue="A4">
            {PAPERS.map((p) => <option key={p} value={p}>{tr(PAPER_LABEL[p])}</option>)}
          </select>
        </div>
      </div>
      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        <Upload aria-hidden="true" className="h-4 w-4" />{" "}{busy ? tr("Uploading…") : tr("Add poster")}
      </button>
    </form>
  );
}

export function PosterEdit({ farmId, posterId, title, paper }: { farmId: string; posterId: string; title: string; paper: Paper }) {
  const tr = useT();
  const [state, action, pending] = useActionState(updatePosterAction.bind(null, farmId, posterId), undefined);
  const [removing, setRemoving] = useState(false);
  useEffect(() => {
    if (state?.ok) toast({ message: tr(state.ok) });
  }, [state, tr]);
  return (
    <div className="space-y-4">
      <form action={action} className="space-y-3">
        <div>
          <label className="label" htmlFor="pe-title">{tr("Name")}</label>
          <input id="pe-title" name="title" className="input" maxLength={120} defaultValue={title} required />
        </div>
        <div>
          <label className="label" htmlFor="pe-paper">{tr("Designed for")}</label>
          <select id="pe-paper" name="paper" className="select" defaultValue={paper}>
            {PAPERS.map((p) => <option key={p} value={p}>{tr(PAPER_LABEL[p])}</option>)}
          </select>
        </div>
        {state?.error && <p role="alert" className="text-sm font-medium text-red-700">{tr(state.error)}</p>}
        <button type="submit" className="btn btn-secondary btn-sm" disabled={pending}>{pending ? tr("Saving…") : tr("Save")}</button>
      </form>
      <button
        type="button"
        className="btn btn-ghost btn-sm text-red-700"
        disabled={removing}
        onClick={async () => {
          if (!window.confirm(tr("Remove this poster for everyone on the farm?"))) return;
          setRemoving(true);
          const r = await removePosterAction(farmId, posterId);
          if (r?.error) {
            setRemoving(false);
            toast({ message: tr(r.error), tone: "error" });
          }
        }}
      >
        <Trash2 aria-hidden="true" className="h-4 w-4" />{" "}{tr("Remove poster")}
      </button>
    </div>
  );
}

type Fit = "contain" | "cover";
const noSubscribe = () => () => {};
const canShareFiles = (mime: string) => typeof navigator.canShare === "function" && navigator.canShare({ files: [new File(["x"], "x", { type: mime })] });
type Orientation = "portrait" | "landscape";

/**
 * The print page: choose paper, orientation and how the picture fills it, see it on a sheet,
 * then print. Pictures are printed by Kyra itself (one page, no margins); PDFs go through the
 * browser's own PDF printing, which keeps them sharp.
 */
export function PosterPrint({ farmId, posterId, title, mime, paper: designed }: { farmId: string; posterId: string; title: string; mime: PosterMime; paper: Paper }) {
  const tr = useT();
  const fileUrl = `/farms/${farmId}/posters/${posterId}/file`;
  const isPdf = mime === "application/pdf";
  const [paper, setPaper] = useState<Paper>(designed);
  const [orientation, setOrientation] = useState<Orientation>("portrait");
  const [fit, setFit] = useState<Fit>("contain");
  const [margin, setMargin] = useState(0);
  const [copies, setCopies] = useState(1);
  const frame = useRef<HTMLIFrameElement>(null);
  // In the browser only (false while the server renders the page).
  const mounted = useSyncExternalStore(noSubscribe, () => true, () => false);
  const canShare = useSyncExternalStore(noSubscribe, () => canShareFiles(mime), () => false);

  const [w, h] = PAPER_MM[paper];
  const [pw, ph] = orientation === "portrait" ? [w, h] : [h, w];

  const printNow = () => {
    if (!isPdf) return window.print();
    // Print the PDF from a frame on this page; if the browser won't, open it so it can be printed from its viewer.
    try {
      const win = frame.current?.contentWindow;
      if (!win) throw new Error("no frame");
      win.focus();
      win.print();
    } catch {
      window.open(fileUrl, "_blank", "noopener");
    }
  };

  const share = async () => {
    try {
      const blob = await (await fetch(fileUrl)).blob();
      await navigator.share({ files: [new File([blob], downloadName(title, mime), { type: mime })], title });
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") toast({ message: tr("This device could not share the file. Download it instead."), tone: "error" });
    }
  };

  const sheetImg = (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={fileUrl} alt={title} style={{ width: "100%", height: "100%", objectFit: fit, display: "block" }} />
  );

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
      <section aria-label={tr("Preview")} className="no-print">
        {isPdf ? (
          <div className="card overflow-hidden p-0">
            <iframe ref={frame} src={`${fileUrl}#view=Fit&toolbar=0`} title={title} className="block h-[78vh] w-full bg-[#525659]" />
            <p className="hint border-t border-line px-4 py-2">{tr("If the preview stays empty (some phones), use Open or Download, then print from there.")}</p>
          </div>
        ) : (
          <div className="flex justify-center rounded-2xl bg-[#e9ece6] p-4 sm:p-8">
            <div
              className="bg-white shadow-[0_8px_30px_rgba(20,40,20,0.18)]"
              style={{ aspectRatio: `${pw} / ${ph}`, width: "100%", maxWidth: orientation === "portrait" ? "560px" : "820px", padding: `${(margin / pw) * 100}%` }}
            >
              {sheetImg}
            </div>
          </div>
        )}
      </section>

      <aside className="no-print space-y-5">
        <div className="card space-y-4 p-5">
          <h2 className="section-title">{tr("Print")}</h2>
          {!isPdf && (
            <>
              <div>
                <label className="label" htmlFor="pp-paper">{tr("Paper size")}</label>
                <select id="pp-paper" className="select" value={paper} onChange={(e) => setPaper(e.target.value as Paper)}>
                  {PAPERS.map((p) => <option key={p} value={p}>{tr(PAPER_LABEL[p])} · {PAPER_MM[p][0]}×{PAPER_MM[p][1]} mm</option>)}
                </select>
              </div>
              <fieldset>
                <legend className="label">{tr("Orientation")}</legend>
                <div className="flex gap-2">
                  {(["portrait", "landscape"] as const).map((o) => (
                    <button key={o} type="button" aria-pressed={orientation === o} onClick={() => setOrientation(o)} className={`btn btn-sm ${orientation === o ? "btn-primary" : "btn-secondary"}`}>{tr(o === "portrait" ? "Portrait" : "Landscape")}</button>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend className="label">{tr("Fill the page")}</legend>
                <div className="flex flex-wrap gap-2">
                  <button type="button" aria-pressed={fit === "contain"} onClick={() => setFit("contain")} className={`btn btn-sm ${fit === "contain" ? "btn-primary" : "btn-secondary"}`}>{tr("Whole poster")}</button>
                  <button type="button" aria-pressed={fit === "cover"} onClick={() => setFit("cover")} className={`btn btn-sm ${fit === "cover" ? "btn-primary" : "btn-secondary"}`}>{tr("Fill, trim edges")}</button>
                </div>
              </fieldset>
              <div>
                <label className="label" htmlFor="pp-margin">{tr("White border")}: {margin} mm</label>
                <input id="pp-margin" type="range" min={0} max={20} step={1} value={margin} onChange={(e) => setMargin(Number(e.target.value))} className="w-full accent-[#2f6b3a]" />
              </div>
              <div>
                <label className="label" htmlFor="pp-copies">{tr("Copies")}</label>
                <input id="pp-copies" type="number" min={1} max={50} value={copies} onChange={(e) => setCopies(Math.max(1, Math.min(50, Number(e.target.value) || 1)))} className="input w-24" />
              </div>
            </>
          )}
          {isPdf && <p className="text-sm text-muted">{tr("In the print window, choose the paper size ({0}) and “Fit to page”.", [designed])}</p>}
          <button type="button" className="btn btn-primary w-full" onClick={printNow}>
            <Printer aria-hidden="true" className="h-4 w-4" />{" "}{tr("Print")}
          </button>
          <div className="grid grid-cols-2 gap-2">
            <a href={`${fileUrl}?download=1`} className="btn btn-secondary btn-sm"><Download aria-hidden="true" className="h-4 w-4" />{" "}{tr("Download")}</a>
            <a href={fileUrl} target="_blank" rel="noopener" className="btn btn-secondary btn-sm"><ExternalLink aria-hidden="true" className="h-4 w-4" />{" "}{tr("Open")}</a>
          </div>
          {canShare && (
            <button type="button" className="btn btn-secondary btn-sm w-full" onClick={share}>
              <Share2 aria-hidden="true" className="h-4 w-4" />{" "}{tr("Share (WhatsApp, email…)")}
            </button>
          )}
          <p className="hint">{tr("To print at a print shop, download the file and send it to them, or share it straight from your phone.")}</p>
        </div>
      </aside>

      {/* What the printer gets for a picture: only the sheet(s), edge to edge, nothing else from the page. */}
      {mounted && !isPdf &&
        createPortal(
          <div className="poster-print-root" aria-hidden="true">
            <style>{`@page { size: ${paper === "Letter" ? "letter" : paper} ${orientation}; margin: 0; }
@media print {
  body > *:not(.poster-print-root) { display: none !important; }
  .poster-print-root { display: block !important; }
  html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
}`}</style>
            {Array.from({ length: copies }, (_, i) => (
              <div key={i} className="poster-print-sheet" style={{ width: `${pw}mm`, height: `${ph}mm`, padding: `${margin}mm` }}>
                {sheetImg}
              </div>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
