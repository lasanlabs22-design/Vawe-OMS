"use client";

import { ErrorView } from "@/components/error-view";

export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorView kind="error" error={error} retry={retry} href="/dashboard" linkLabel="Go to Overview" />;
}
