"use client";

import "./globals.css";
import { ErrorView } from "@/components/error-view";

// Only when the app's outer frame itself fails: this replaces the whole document.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body className="min-h-dvh px-4 font-sans">
        <title>Something went wrong · Vawe OMS</title>
        <ErrorView kind="error" error={error} retry={retry} href="/" linkLabel="Go to the start page" />
      </body>
    </html>
  );
}
