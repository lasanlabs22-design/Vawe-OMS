"use client";

import type { ComponentProps } from "react";
import type { OrderDraft } from "@vawe/shared";
import { useOpenDraft } from "../kept-draft";
import { Alert, Card } from "../ui";
import { OrderForm } from "./order-form";

/** The new-order form, empty or carrying on with a draft. */
export function NewOrder(props: Pick<ComponentProps<typeof OrderForm>, "catalog" | "vendors" | "staff">) {
  const { draft, message } = useOpenDraft<OrderDraft>("order");
  return (
    <div className="space-y-5">
      {message && <Alert tone={message.tone}>{message.text}</Alert>}
      {draft && <OrderForm key={draft.id} {...props} kept={draft} />}
      {!draft && !message && <Card className="p-8 text-center text-sm text-ink-3">Opening your draft…</Card>}
    </div>
  );
}
