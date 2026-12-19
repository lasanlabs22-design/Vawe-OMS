"use client";

import { ErrorView } from "@/components/error-view";

export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="px-4">
      <ErrorView kind="error" error={error} retry={retry} href="/" linkLabel="Go to the start page" />
    </div>
  );
}
