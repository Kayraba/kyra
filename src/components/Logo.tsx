import { useT } from "@/i18n/server";
import Link from "next/link";

/** Kyra mark: field rows converging toward a low sun. */
export function LogoMark({ size = 28, light = false }: { size?: number; light?: boolean }) {
  const bg = light ? "#ffffff" : "#1f4d3a";
  const row = light ? "#1f4d3a" : "#efe6cc";
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill={bg} />
      <circle cx="16" cy="10" r="3.2" fill="#e9c46a" />
      <path d="M5 26.5 L16 14.5 M11 26.5 L16 14.5 M21 26.5 L16 14.5 M27 26.5 L16 14.5" stroke={row} strokeWidth="1.7" strokeLinecap="round" />
      <path d="M4 26.5 H28" stroke={row} strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ href = "/", light = false }: { href?: string; light?: boolean }) {
  const tr = useT();
  return (
    <Link href={href} className={`inline-flex items-center gap-2.5 ${light ? "text-white" : "text-forest-900"}`} aria-label={tr("Kyra home")}>
      <LogoMark light={light} />
      <span className="font-display text-[1.35rem] font-semibold tracking-[0.02em]">{tr("Kyra")}</span>
    </Link>
  );
}
