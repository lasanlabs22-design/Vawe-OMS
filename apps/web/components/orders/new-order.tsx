"use client";

import { useEffect, useState, type ComponentProps } from "react";
import type { OrderDraft } from "@vawe/shared";
import { api, ApiFailure } from "@/lib/client-api";
import { draftsKept } from "../kept-draft";
import { Alert, Card } from "../ui";
import { OrderForm } from "./order-form";

/**
 * The new-order form, carrying on with the person's unsaved order. That is loaded here rather than with
 * the page: the browser's Back button can bring back an older copy of the page, and typing in that
 * would replace the newer draft.
 */
export function NewOrder(props: Pick<ComponentProps<typeof OrderForm>, "catalog" | "vendors" | "staff">) {
  const [kept, setKept] = useState<{ draft: OrderDraft | null } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let left = false;
    draftsKept()
      .then(() => api<{ draft: OrderDraft | null }>("GET", "/v1/order-draft"))
      .then(
        (found) => !left && setKept(found),
        (err) => !left && setError(err instanceof ApiFailure ? err.message : "Couldn't open the order form"),
      );
    return () => {
      left = true;
    };
  }, []);

  if (error) return <Alert>{error}</Alert>;
  if (!kept) return <Card className="p-8 text-center text-sm text-ink-3">Opening the order form…</Card>;
  return <OrderForm {...props} draft={kept.draft ?? undefined} />;
}
