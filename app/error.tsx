"use client";
import { ErrorView } from "@/components/ErrorView";

export default function RootError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main" className="px-5">
      <ErrorView reset={reset} digest={error.digest} home="/" />
    </main>
  );
}
