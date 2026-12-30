"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Rates, VendorDraft } from "@vawe/shared";
import { api, ApiFailure, newTicket } from "@/lib/client-api";
import { draftsKept } from "../kept-draft";
import { Alert, Card } from "../ui";
import { VendorForm } from "./vendor-form";

/**
 * The add-vendor form, empty or carrying on with the draft in ?draft=. The draft is loaded here rather
 * than with the page: the browser's Back button can bring back an older copy of the page, and typing
 * in that would replace the newer draft.
 */
export function NewVendor({ isAdmin, defaultRates }: { isAdmin: boolean; defaultRates: Rates }) {
  const wanted = useSearchParams().get("draft");
  const [draft, setDraft] = useState<{ id: string; draft?: VendorDraft["draft"] } | null>(() => (wanted ? null : { id: newTicket() }));
  const [message, setMessage] = useState<{ text: string; tone: "bad" | "warn" } | null>(null);

  useEffect(() => {
    if (!wanted || wanted === draft?.id) return;
    let left = false;
    draftsKept()
      .then(() => api<VendorDraft>("GET", `/v1/vendor-drafts/${encodeURIComponent(wanted)}`))
      .then(
        (found) => !left && setDraft(found),
        (err) => {
          if (left) return;
          if (err instanceof ApiFailure && err.status === 404) {
            setMessage({ text: "That draft isn't there any more: it was saved as a vendor or deleted. This is a new form.", tone: "warn" });
            setDraft({ id: newTicket() });
          } else setMessage({ text: err instanceof ApiFailure ? err.message : "Couldn't open the draft", tone: "bad" });
        },
      );
    return () => {
      left = true;
    };
  }, [wanted]);

  return (
    <div className="space-y-5">
      {message && <Alert tone={message.tone}>{message.text}</Alert>}
      {draft ? (
        <VendorForm key={draft.id} draft={draft} isAdmin={isAdmin} defaultRates={defaultRates} />
      ) : (
        !message && <Card className="p-8 text-center text-sm text-ink-3">Opening your draft…</Card>
      )}
    </div>
  );
}
