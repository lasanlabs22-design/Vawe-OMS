"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { DataSummary } from "@vawe/shared";
import { api, ApiFailure } from "@/lib/client-api";
import { Alert, Badge, Button, Card, cx, Dialog, Field, Input } from "../ui";

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;

function sampleLine(s: DataSummary["sample"]): string {
  return [
    plural(s.vendors, "vendor"),
    plural(s.orders, "order"),
    plural(s.expenses, "expense"),
    plural(s.purchases, "purchase"),
    plural(s.suppliers, "supplier"),
    plural(s.stockLines, "stock line"),
  ].join(" · ");
}

function allLine(a: DataSummary["all"]): string {
  return [
    plural(a.orders, "order"),
    plural(a.vendors, "vendor"),
    plural(a.payments, "payment"),
    plural(a.expenses, "expense"),
    plural(a.purchases, "purchase"),
    plural(a.suppliers, "supplier"),
    plural(a.stockMovements, "stock movement"),
  ].join(" · ");
}

export function DataControls({ summary: initial }: { summary: DataSummary }) {
  const router = useRouter();
  const [summary, setSummary] = useState(initial);
  const [working, setWorking] = useState<"load" | "remove" | "wipe" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [wipeOpen, setWipeOpen] = useState(false);
  const [typed, setTyped] = useState("");

  const loaded = Object.values(summary.sample).some((n) => n > 0);
  const empty = Object.values(summary.all).every((n) => n === 0);

  async function run(kind: "load" | "remove" | "wipe") {
    setWorking(kind);
    setError(null);
    try {
      const next =
        kind === "load"
          ? await api<DataSummary>("POST", "/ops/data/sample")
          : kind === "remove"
            ? await api<DataSummary>("DELETE", "/ops/data/sample")
            : await api<DataSummary>("POST", "/ops/data/wipe", { confirm: typed.trim() });
      setSummary(next);
      setConfirmRemove(false);
      setWipeOpen(false);
      setTyped("");
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.message : "Couldn't do that");
      // A load that stopped part way still created some sample data: show what's there now.
      if (kind === "load") setSummary(await api<DataSummary>("GET", "/ops/data").catch(() => summary));
    } finally {
      setWorking(null);
    }
  }

  return (
    <div className="space-y-6">
      <Card className="p-5 sm:p-6">
        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="sample-label" className="text-base font-semibold">
                Show sample data
              </h2>
              {loaded && <Badge tone="brand">On</Badge>}
            </div>
            <p className="mt-1 text-sm text-ink-2">
              Fills the dashboard with fictional vendors, orders, payments, expenses, purchases and stock, so every page has something to show. Your own entries are never changed. Turning
              it off removes the sample again.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={loaded}
            aria-labelledby="sample-label"
            disabled={working !== null || summary.busy}
            onClick={() => (loaded ? setConfirmRemove(true) : run("load"))}
            className={cx(
              "relative mt-0.5 inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-60",
              loaded ? "bg-solid" : "bg-line",
            )}
          >
            <span className={cx("inline-block size-5 rounded-full bg-surface shadow transition-transform", loaded ? "translate-x-6" : "translate-x-1")} />
          </button>
        </div>
        {summary.busy && working === null && (
          <div className="mt-4">
            <Alert tone="warn">Sample data is being changed in another window. Reload this page in a minute.</Alert>
          </div>
        )}
        {working === "load" && (
          <div className="mt-4">
            <Alert tone="warn">Creating the sample data. This takes about a minute: keep this page open.</Alert>
          </div>
        )}
        {working === "remove" && (
          <div className="mt-4">
            <Alert tone="warn">Removing the sample data…</Alert>
          </div>
        )}
        {loaded && working === null && <p className="mt-4 text-[13px] text-ink-3">Sample data now: {sampleLine(summary.sample)}</p>}
        {error && !wipeOpen && !confirmRemove && (
          <div className="mt-4">
            <Alert>{error}</Alert>
          </div>
        )}
      </Card>

      <Card className="border-bad/30 p-5 sm:p-6">
        <h2 className="text-base font-semibold text-bad">Remove all data</h2>
        <p className="mt-1 text-sm text-ink-2">
          Deletes every order, vendor (except Walk-in), payment, expense, return, purchase, supplier and stock movement, sample or not, so you can start fresh. Stock goes back to zero. People and
          their access, the catalogue, the stock list and its colours, the price list and the activity log stay.
        </p>
        <p className="mt-3 text-[13px] text-ink-3">{empty ? "There's no data to remove." : `Now: ${allLine(summary.all)}`}</p>
        <div className="mt-4">
          <Button variant="danger" disabled={empty || working !== null} onClick={() => (setError(null), setTyped(""), setWipeOpen(true))}>
            Remove all data…
          </Button>
        </div>
      </Card>

      <Dialog open={confirmRemove} onClose={() => (setConfirmRemove(false), setError(null))} title="Remove the sample data?">
        <p className="text-sm text-ink-2">
          Removes the sample vendors, orders, expenses, purchases, suppliers and stock lines. Anything added to a sample vendor or order since, like an order, a payment or a follow-up, goes with it.
          Everything else stays.
        </p>
        {error && (
          <div className="mt-4">
            <Alert>{error}</Alert>
          </div>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmRemove(false)}>
            Cancel
          </Button>
          <Button loading={working === "remove"} onClick={() => run("remove")}>
            Remove sample data
          </Button>
        </div>
      </Dialog>

      <Dialog open={wipeOpen} onClose={() => (setWipeOpen(false), setError(null))} title="Remove all data?">
        <p className="text-sm text-ink-2">This deletes {allLine(summary.all)}. It can't be undone.</p>
        <form
          className="mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (typed.trim() === "DELETE") void run("wipe");
          }}
        >
          <Field label="Type DELETE to confirm" htmlFor="wipe-confirm">
            <Input id="wipe-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
          </Field>
          {error && (
            <div className="mt-4">
              <Alert>{error}</Alert>
            </div>
          )}
          <div className="mt-6 flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setWipeOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" disabled={typed.trim() !== "DELETE"} loading={working === "wipe"}>
              Remove all data
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
