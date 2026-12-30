"use client";

import type { Rates, VendorDraft } from "@vawe/shared";
import { useOpenDraft } from "../kept-draft";
import { Alert, Card } from "../ui";
import { VendorForm } from "./vendor-form";

/** The add-vendor form, empty or carrying on with a draft. */
export function NewVendor({ isAdmin, defaultRates }: { isAdmin: boolean; defaultRates: Rates }) {
  const { draft, message } = useOpenDraft<VendorDraft["draft"]>("vendor");
  return (
    <div className="space-y-5">
      {message && <Alert tone={message.tone}>{message.text}</Alert>}
      {draft && <VendorForm key={draft.id} draft={draft} isAdmin={isAdmin} defaultRates={defaultRates} />}
      {!draft && !message && <Card className="p-8 text-center text-sm text-ink-3">Opening your draft…</Card>}
    </div>
  );
}
