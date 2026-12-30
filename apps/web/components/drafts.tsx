"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { api, ApiFailure } from "@/lib/client-api";
import { relativeTime } from "@/lib/format";
import { DRAFTS, forgetBefore, type Leave } from "./kept-draft";
import { Alert, Button, Card, Dialog } from "./ui";

/** The signed-in person's unfinished orders or vendors. `name` is null until one is typed. */
export function DraftList({ kind, drafts }: { kind: keyof typeof DRAFTS; drafts: { id: string; name: string | null; about: string; updatedAt: string }[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const { path, page } = DRAFTS[kind];
  const unnamed = kind === "order" ? "No customer name yet" : "No firm name yet";

  async function remove(id: string, name: string | null) {
    if (!window.confirm(`Delete the draft ${name ? `for ${name}` : "with no name yet"}? This can't be undone.`)) return;
    setDeleting(id);
    setError(null);
    try {
      await api("DELETE", `${path}/${id}`);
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
          <h3 className="font-semibold">{kind === "order" ? "Orders not created yet" : "Vendors not added yet"}</h3>
          <p className="text-[13px] text-ink-3">Forms you left before saving. Only you see them.</p>
        </div>
        {drafts.length === 0 && <p className="p-6 text-center text-sm text-ink-3">No drafts. {kind === "order" ? "An order" : "A vendor"} you start and don't finish is kept here.</p>}
        {drafts.map(({ id, name, about, updatedAt }) => (
          <div key={id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:px-5">
            <div className="min-w-0 flex-1">
              <p className="font-semibold break-words">{name ?? unnamed}</p>
              <p className="mt-0.5 text-[13px] break-words text-ink-2">
                {about && `${about} · `}
                <span suppressHydrationWarning>Changed {relativeTime(updatedAt).toLowerCase()}</span>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link href={`${page}?draft=${id}`} onClick={() => forgetBefore(id)} className="inline-flex h-9 items-center rounded-lg border border-line bg-surface px-3.5 text-sm font-medium hover:bg-surface-2">
                Continue
              </Link>
              <button type="button" onClick={() => remove(id, name)} disabled={deleting === id} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-ink-2 hover:bg-bad-soft hover:text-bad disabled:opacity-50">
                <Trash2 size={15} /> Delete
              </button>
            </div>
          </div>
        ))}
      </Card>
    </div>
  );
}

/** Shown on a new order or vendor, in view wherever the page is scrolled, while its draft can't be kept. */
export function NotKept() {
  return (
    <div className="sticky top-20 z-20 rounded-lg bg-surface shadow-md">
      <Alert tone="warn">Your latest changes aren't kept in Drafts yet. Check your internet and leave this page open: we'll keep trying.</Alert>
    </div>
  );
}

/** Asks whether to save the draft when a new order or vendor is left on purpose. Closing it stays on the form. */
export function LeaveDialog({ kind, leave }: { kind: keyof typeof DRAFTS; leave: Leave }) {
  const { isNew, working } = leave;
  return (
    <Dialog
      open={leave.open}
      onClose={leave.stay}
      title={isNew ? `Save this ${kind} in Drafts?` : "Save your changes to this draft?"}
      description={isNew ? "You can finish it later. If you don't save, what you entered is removed." : "If you don't save, the draft goes back to how it was when you opened it."}
    >
      {leave.error && <Alert>{leave.error}</Alert>}
      <div className="mt-4 flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={leave.discard} loading={working === "discard"} disabled={!!working}>
          Don't save
        </Button>
        <Button type="button" onClick={leave.save} loading={working === "save"} disabled={!!working}>
          {isNew ? "Save in Drafts" : "Save changes"}
        </Button>
      </div>
    </Dialog>
  );
}
