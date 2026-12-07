"use client";

import { useState, type ComponentType, type ReactNode } from "react";
import { Plus, X } from "lucide-react";
import type { WidgetPage } from "@vawe/shared";
import { Alert, Button, Dialog } from "./ui";
import { VizCard } from "./viz";
import { api, ApiFailure } from "@/lib/client-api";

// The "Widgets" part of a dashboard page: extra cards each person adds with "Add widget" and removes
// with ✕. The choice is saved on their account, per page.

export type WidgetMeta = { title: string; subtitle: string; about: string; icon: ComponentType<{ size?: number }>; tone: string };

export function WidgetSection<W extends string>({
  page,
  all,
  saved,
  meta,
  render,
  emptyHint,
  toolbar,
}: {
  page: WidgetPage;
  /** Every widget the page offers, in the order the picker lists them. */
  all: readonly W[];
  saved: W[];
  meta: Record<W, WidgetMeta>;
  render: (id: W) => ReactNode;
  emptyHint: string;
  /** Controls for the widgets only (e.g. their date range), shown once there is a widget to control. */
  toolbar?: ReactNode;
}) {
  const [widgets, setWidgets] = useState(saved);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remaining = all.filter((w) => !widgets.includes(w));

  async function save(next: W[]) {
    const before = widgets;
    setWidgets(next);
    setError(null);
    try {
      await api("PUT", `/auth/widgets/${page}`, { widgets: next });
    } catch (e) {
      setWidgets(before);
      setError(e instanceof ApiFailure ? e.message : "Couldn't save your widgets. Try again.");
    }
  }

  return (
    <section className="mt-10">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-semibold tracking-tight">Widgets</h2>
          <p className="text-[13px] text-ink-3">More cards for this page. What you add here only changes your own view.</p>
        </div>
        {remaining.length > 0 && (
          <Button size="sm" variant="secondary" onClick={() => setPicking(true)}>
            <Plus size={15} /> Add widget
          </Button>
        )}
      </div>
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      {toolbar && widgets.length > 0 && <div className="mb-4">{toolbar}</div>}
      {widgets.length === 0 ? (
        <button
          type="button"
          onClick={() => setPicking(true)}
          className="flex w-full flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-line px-4 py-10 text-sm text-ink-3 transition-colors hover:border-ink-3 hover:text-ink-2"
        >
          <Plus size={18} />
          Add a widget: {emptyHint}
        </button>
      ) : (
        // Two to a row: a third of the page is too narrow for some charts' legends.
        <div className="grid gap-5 md:grid-cols-2">
          {widgets.map((w) => (
            <VizCard
              key={w}
              icon={meta[w].icon}
              tone={meta[w].tone}
              title={meta[w].title}
              subtitle={meta[w].subtitle}
              action={
                <button
                  type="button"
                  onClick={() => save(widgets.filter((x) => x !== w))}
                  aria-label={`Remove ${meta[w].title}`}
                  title="Remove widget"
                  className="-mr-1 -mt-1 rounded-lg p-1.5 text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
                >
                  <X size={16} />
                </button>
              }
            >
              {render(w)}
            </VizCard>
          ))}
        </div>
      )}

      <Dialog open={picking} onClose={() => setPicking(false)} title="Add a widget" description="Pick a card to show under Widgets. Remove it any time with its ✕.">
        <ul className="divide-y divide-line">
          {remaining.map((w) => {
            const m = meta[w];
            return (
              <li key={w}>
                <button
                  type="button"
                  onClick={() => {
                    setPicking(false);
                    save([...widgets, w]);
                  }}
                  className="flex w-full items-start gap-3 rounded-lg px-2 py-3 text-left transition-colors hover:bg-surface-2"
                >
                  <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg" style={{ background: `color-mix(in oklab, ${m.tone} 14%, var(--surface))`, color: m.tone }}>
                    <m.icon size={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{m.title}</span>
                    <span className="block text-[13px] text-ink-3">{m.about}</span>
                  </span>
                  <Plus size={16} className="mt-1 shrink-0 text-ink-3" />
                </button>
              </li>
            );
          })}
        </ul>
      </Dialog>
    </section>
  );
}
