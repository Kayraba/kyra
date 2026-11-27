import { useT } from "@/i18n/server";
import Link from "next/link";
import { BookOpenText, Home } from "lucide-react";
import { CropArt } from "@/components/CropArt";

export default function NotFound() {
  const tr = useT();
  return (
    <main id="main" className="mx-auto max-w-xl px-5 py-20 text-center">
      <div className="mx-auto flex w-fit items-end gap-1 opacity-90" aria-hidden="true">
        <CropArt kind={null} stage={0} size={72} />
        <CropArt kind="lettuce" stage={1} size={72} />
        <CropArt kind={null} stage={0} size={72} />
      </div>
      <h1 className="mt-4 font-display text-4xl font-semibold text-ink">{tr("Not found")}</h1>
      <p className="mt-2 font-display text-xl text-forest-600">{tr("This bed is empty.")}</p>
      <p className="mx-auto mt-3 max-w-md text-muted">{tr("This page doesn't exist, or you're not a member of this farm. Your season is still where you left it.")}</p>
      <div className="mt-7 flex flex-wrap justify-center gap-2">
        <Link href="/farms" className="btn btn-primary"><Home className="h-4 w-4" aria-hidden="true" />{" "}{tr("Go to your farms")}</Link>
        <Link href="/guide" className="btn btn-secondary"><BookOpenText className="h-4 w-4" aria-hidden="true" />{" "}{tr("Read the guide")}</Link>
      </div>
    </main>
  );
}
