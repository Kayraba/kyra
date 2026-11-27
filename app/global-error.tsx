"use client";
import { useT } from "@/i18n/client";
// Last-resort error page (replaces the root layout), kept dependency-free.
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  const tr = useT();
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", background: "#f7f5ef", color: "#1c2321", textAlign: "center", padding: "4rem 1rem" }}>
        <h1>{tr("Kyra had a problem")}</h1>
        <p>{tr("Your records are safe. Please try again, or restart Kyra.")}</p>
        <button onClick={reset} style={{ marginTop: 16, padding: "10px 18px", borderRadius: 10, background: "#1f4d3a", color: "#fff", border: 0 }}>{tr("Try again")}</button>
      </body>
    </html>
  );
}
