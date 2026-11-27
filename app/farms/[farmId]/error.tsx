"use client";
import { ErrorView } from "@/components/ErrorView";

export default function FarmError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorView reset={reset} digest={error.digest} />;
}
