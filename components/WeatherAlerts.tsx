import { useT } from "@/i18n/server";
import { CloudRain, Snowflake, ThermometerSun, Wind } from "lucide-react";
import type { WeatherAlert } from "@/domain/weather";

const ICON = { frost: Snowflake, heat: ThermometerSun, rain: CloudRain, wind: Wind } as const;
const TITLE = { frost: "Frost", heat: "Heat", rain: "Heavy rain", wind: "Strong wind" } as const;

export function WeatherAlerts({ alerts, compact = false }: { alerts: WeatherAlert[]; compact?: boolean }) {
  const tr = useT();
  if (!alerts.length) return <p className="text-sm text-muted">{tr("No alerts in the forecast for your thresholds.")}</p>;
  return (
    <ul className="space-y-2">
      {alerts.slice(0, compact ? 4 : 50).map((a) => (
        <li key={`${a.date}-${a.kind}`} className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          {(() => { const I = ICON[a.kind]; return <I aria-hidden="true" className="mt-0.5 h-4 w-4 flex-none" />; })()}
          <span><strong>{tr(TITLE[a.kind])} · {tr.date(a.date)}</strong> — {tr(a.message)}</span>
        </li>
      ))}
    </ul>
  );
}
