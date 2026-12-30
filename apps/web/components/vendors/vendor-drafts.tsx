"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import type { VendorDraft } from "@vawe/shared";
import { api, ApiFailure } from "@/lib/client-api";
import { phone, relativeTime } from "@/lib/format";
import { Alert, Card } from "../ui";

export function VendorDrafts({ drafts }: { drafts: VendorDraft[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  async function remove(id: string, name: string) {
    if (!window.confirm(`Delete the draft for ${name}? This can't be undone.`)) return;
    setDeleting(id);
    setError(null);
    try {
      await api("DELETE", `/v1/vendor-drafts/${id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.message : "Couldn't delete the draft");
      setDeleting(null);
    }
  }

  return (
    <div className="space-y-4">
      {error && <Alert>{error}</Alert>}
      <Card className="divide-y divide-line">
        <div className="px-4 py-3 sm:px-5">
          <h3 className="font-semibold">Vendors not added yet</h3>
          <p className="text-[13px] text-ink-3">Forms you left before saving. Only you see them.</p>
        </div>
        {drafts.length === 0 && <p className="p-6 text-center text-sm text-ink-3">No drafts. A vendor you start and don't finish is kept here.</p>}
        {drafts.map(({ id, draft: { details: d }, updatedAt }) => {
          const name = d.firmName?.trim() || "a vendor with no name yet";
          const about = [d.gstin, d.contact1Name, d.contact1Phone && phone(d.contact1Phone)].filter(Boolean).join(" · ");
          return (
            <div key={id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:px-5">
              <div className="min-w-0 flex-1">
                <p className="font-semibold break-words">{d.firmName?.trim() || "No firm name yet"}</p>
                <p className="mt-0.5 text-[13px] break-words text-ink-2">
                  {about && `${about} · `}
                  <span suppressHydrationWarning>Changed {relativeTime(updatedAt).toLowerCase()}</span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Link href={`/vendors/new?draft=${id}`} className="inline-flex h-9 items-center rounded-lg border border-line bg-surface px-3.5 text-sm font-medium hover:bg-surface-2">
                  Continue
                </Link>
                <button type="button" onClick={() => remove(id, name)} disabled={deleting === id} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-ink-2 hover:bg-bad-soft hover:text-bad disabled:opacity-50">
                  <Trash2 size={15} /> Delete
                </button>
              </div>
            </div>
          );
        })}
      </Card>
    </div>
  );
}
