"use client";

import { useState, type ComponentType, type ReactNode } from "react";
import { BellRing, CalendarRange, Clock3, Coins, Handshake, IndianRupee, PieChart, Plus, ShieldCheck, TrendingDown, Trophy, UserPlus, Users, Wallet, X } from "lucide-react";
import { PAYMENT_TERM_LABELS, PAYMENT_TERMS, VENDOR_WIDGETS, type Followup, type VendorListItem, type VendorWidget } from "@vawe/shared";
import { BarList, change, CountUp } from "../charts";
import { Alert, Badge, Button, Dialog } from "../ui";
import { Donut, RadialBars, Ring, SegmentedBar, SplitBars, VizCard, Waffle } from "../viz";
import { HealthBadge } from "./vendor-bits";
import { api, ApiFailure } from "@/lib/client-api";
import { cx } from "@/lib/cx";
import { dayLabel, todayIST } from "@/lib/dates";
import { money, moneyShort } from "@/lib/format";

// The Vendors overview. Five cards the client asked for are always shown; every other card is a widget
// that each person adds with "Add widget" (saved on their account). Health colours match the main Overview.

const HEALTH_COLOR = { good: "var(--good)", watch: "var(--warn)", at_risk: "var(--bad)", new: "var(--line)" } as const;
const HEALTH_LABEL = { good: "Paying on time", watch: "Watch", at_risk: "At risk", new: "Nothing due yet" } as const;
const HEALTH_ORDER = ["at_risk", "watch", "good", "new"] as const;
const NEW_VENDOR_DAYS = 90;
const LIST = 6;

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function VendorsOverview({ vendors, followups, widgets: saved }: { vendors: VendorListItem[]; followups: Followup[]; widgets: VendorWidget[] }) {
  const today = todayIST();
  // Health, terms and pricing describe real firms; the walk-in account is left out of those.
  const firms = vendors.filter((v) => v.isActive && !v.isWalkIn);
  const [widgets, setWidgets] = useState(saved);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(next: VendorWidget[]) {
    const before = widgets;
    setWidgets(next);
    setError(null);
    try {
      await api("PUT", "/auth/vendor-widgets", { widgets: next });
    } catch (e) {
      setWidgets(before);
      setError(e instanceof ApiFailure ? e.message : "Couldn't save your widgets. Try again.");
    }
  }
  const remaining = VENDOR_WIDGETS.filter((w) => !widgets.includes(w));

  return (
    <>
      <div className="grid gap-5 lg:grid-cols-6">
        <ActiveVendors firms={firms} all={vendors} className="lg:col-span-2" />
        <TopVendors firms={firms} className="lg:col-span-2" />
        <NewVendors firms={firms} className="lg:col-span-2" />
        <LowPerformance firms={firms} today={today} className="lg:col-span-3" />
        <MonthCompare firms={firms} today={today} className="lg:col-span-3" />
      </div>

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
        {widgets.length === 0 ? (
          <button
            type="button"
            onClick={() => setPicking(true)}
            className="flex w-full flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-line px-4 py-10 text-sm text-ink-3 transition-colors hover:border-ink-3 hover:text-ink-2"
          >
            <Plus size={18} />
            Add a widget: payment health, who owes the most, follow-ups and more
          </button>
        ) : (
          // Two to a row: a third of the page is too narrow for the terms and pricing legends.
          <div className="grid gap-5 md:grid-cols-2">
            {widgets.map((w) => (
              <Widget key={w} id={w} vendors={vendors} firms={firms} followups={followups} today={today} onRemove={() => save(widgets.filter((x) => x !== w))} />
            ))}
          </div>
        )}
      </section>

      <Dialog open={picking} onClose={() => setPicking(false)} title="Add a widget" description="Pick a card to show under Widgets. Remove it any time with its ✕.">
        <ul className="divide-y divide-line">
          {remaining.map((w) => {
            const m = WIDGETS[w];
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
    </>
  );
}

// ---------- The five cards the client asked for ----------

function ActiveVendors({ firms, all, className }: { firms: VendorListItem[]; all: VendorListItem[]; className: string }) {
  const ordered = firms.filter((v) => v.month.orders > 0).length;
  const inactive = all.filter((v) => !v.isActive && !v.isWalkIn).length;
  const joined = firms.filter((v) => v.createdAt.slice(0, 7) === todayIST().slice(0, 7)).length;
  return (
    <VizCard icon={Users} tone="var(--chart-1)" title="Active vendors" subtitle="Firms Vawe sells to" className={className}>
      <CountUp value={firms.length} className="block text-[34px] font-semibold tracking-tight" />
      <p className="mb-4 text-[13px] text-ink-3">
        {joined > 0 && `${joined} joined this month · `}
        {inactive} inactive
      </p>
      <p className="mb-2 text-[13px] text-ink-2">This month</p>
      <SegmentedBar
        parts={[
          { label: "Ordered", value: ordered, color: "var(--chart-1)" },
          { label: "Not yet", value: firms.length - ordered, color: "var(--line)" },
        ]}
      />
    </VizCard>
  );
}

function TopVendors({ firms, className }: { firms: VendorListItem[]; className: string }) {
  const top = firms
    .filter((v) => v.month.billed > 0)
    .sort((a, b) => b.month.billed - a.month.billed)
    .slice(0, LIST);
  return (
    <VizCard icon={Trophy} tone="var(--chart-3)" title="Top vendors" subtitle="Billed this month so far" className={className}>
      <BarList
        rows={top.map((v) => {
          const d = change(v.month.billed, v.month.lastToDate);
          return {
            label: v.firmName,
            value: v.month.billed,
            sub: `${plural(v.month.orders, "order")}${d === null ? " · ₹0 by now last month" : ` · ${d >= 0 ? "▲" : "▼"} ${Math.abs(Math.round(d))}% vs last month`}`,
          };
        })}
        format="moneyShort"
        empty="No orders yet this month."
      />
    </VizCard>
  );
}

function NewVendors({ firms, className }: { firms: VendorListItem[]; className: string }) {
  const since = Date.now() - NEW_VENDOR_DAYS * 86_400_000;
  const fresh = firms.filter((v) => Date.parse(v.createdAt) >= since).sort((a, b) => b.stats.billed - a.stats.billed);
  return (
    <VizCard icon={UserPlus} tone="var(--chart-2)" title="New vendor performance" subtitle={`Added in the last ${NEW_VENDOR_DAYS} days, most billed first`} className={className}>
      {fresh.length === 0 ? (
        <p className="py-4 text-center text-sm text-ink-3">No vendors added in the last {NEW_VENDOR_DAYS} days.</p>
      ) : (
        <ul className="space-y-3">
          {fresh.slice(0, LIST).map((v) => (
            <li key={v.id} className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <a href={`/vendors/${v.id}`} className="block truncate text-[13px] font-medium hover:text-brand">
                  {v.firmName}
                </a>
                <p className="text-[12px] text-ink-3 [&>span]:whitespace-nowrap">
                  <span>Joined {dayLabel(v.createdAt.slice(0, 10))}</span> · <span>{plural(v.stats.orders, "order")}</span>
                  {v.stats.orders > 0 && (
                    <>
                      {" · "}
                      <span>{moneyShort(v.stats.billed)}</span>
                    </>
                  )}
                </p>
              </div>
              {/* "New" here would read as "new vendor"; say what it means instead. */}
              {v.stats.health === "new" ? <Badge tone="neutral">Nothing due yet</Badge> : <HealthBadge health={v.stats.health} />}
            </li>
          ))}
          {fresh.length > LIST && <li className="text-[12px] text-ink-3">and {fresh.length - LIST} more</li>}
        </ul>
      )}
    </VizCard>
  );
}

function LowPerformance({ firms, today, className }: { firms: VendorListItem[]; today: string; className: string }) {
  const rows = firms
    .map((v) => {
      const drop = v.month.lastToDate > 0 && v.month.billed < v.month.lastToDate ? (v.month.lastToDate - v.month.billed) / v.month.lastToDate : 0;
      const late = v.stats.health === "watch" || v.stats.health === "at_risk";
      return { v, drop, late };
    })
    .filter((r) => r.drop > 0 || r.late)
    .sort((a, b) => Number(b.drop > 0) + Number(b.late) - (Number(a.drop > 0) + Number(a.late)) || b.v.stats.overdue - a.v.stats.overdue || b.drop - a.drop);
  return (
    <VizCard icon={TrendingDown} tone="var(--bad)" title="Low performance vendors" subtitle={`Buying less than the same days last month (to ${dayLabel(today)}), or paying late`} className={className}>
      {rows.length === 0 ? (
        <p className="py-4 text-center text-sm text-ink-3">Every vendor is buying steadily and paying on time.</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.slice(0, LIST).map(({ v, drop, late }) => (
            <li key={v.id} className="flex flex-col gap-1.5 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
              <a href={`/vendors/${v.id}`} className="min-w-0 truncate text-[13px] font-medium hover:text-brand">
                {v.firmName}
              </a>
              <div className="flex flex-wrap gap-1.5 sm:justify-end">
                {drop > 0 && (
                  <Reason tone="warn">
                    {v.month.billed === 0
                      ? `No orders yet, ${moneyShort(v.month.lastToDate)} by now last month`
                      : `Buying ${Math.round(drop * 100)}% less (${moneyShort(v.month.billed)} vs ${moneyShort(v.month.lastToDate)})`}
                  </Reason>
                )}
                {late && <Reason tone="bad">{v.stats.overdue > 0 ? `${moneyShort(v.stats.overdue)} overdue, ${days(v.stats.maxDaysOverdue)}` : "Paid late before"}</Reason>}
              </div>
            </li>
          ))}
          {rows.length > LIST && <li className="pt-2.5 text-[12px] text-ink-3">and {rows.length - LIST} more</li>}
        </ul>
      )}
    </VizCard>
  );
}

function Reason({ tone, children }: { tone: "warn" | "bad"; children: ReactNode }) {
  return <span className={cx("rounded-full px-2 py-0.5 text-[12px] font-medium", tone === "warn" ? "bg-warn-soft text-warn" : "bg-bad-soft text-bad")}>{children}</span>;
}

function MonthCompare({ firms, today, className }: { firms: VendorListItem[]; today: string; className: string }) {
  const [all, setAll] = useState(false);
  const rows = firms.filter((v) => v.month.billed > 0 || v.month.lastToDate > 0).sort((a, b) => b.month.billed - a.month.billed || b.month.lastToDate - a.month.lastToDate);
  const shown = all ? rows : rows.slice(0, 8);
  const max = Math.max(1, ...rows.map((v) => Math.max(v.month.billed, v.month.lastToDate)));
  const now = firms.reduce((s, v) => s + v.month.billed, 0);
  const before = firms.reduce((s, v) => s + v.month.lastToDate, 0);
  const total = change(now, before);
  // The same day last month, or its last day when it's shorter (31 Dec → 30 Nov).
  const [y, mo, d] = today.split("-").map(Number) as [number, number, number];
  const prevEnd = new Date(Date.UTC(y, mo - 1, 0));
  const lastDay = `${prevEnd.toISOString().slice(0, 8)}${String(Math.min(d, prevEnd.getUTCDate())).padStart(2, "0")}`;
  return (
    <VizCard
      icon={CalendarRange}
      tone="var(--chart-4)"
      title="Current month vs last month"
      subtitle={`Billed per vendor, ${dayLabel(`${today.slice(0, 8)}01`)} to ${dayLabel(today)} against the same days of last month`}
      className={className}
    >
      <p className="mb-4 text-[13px] text-ink-2">
        <span className="text-[20px] font-semibold tracking-tight text-ink">{money(now)}</span> so far
        {total !== null && (
          <span className={cx("ml-2 font-medium", total >= 0 ? "text-good" : "text-bad")}>
            {total >= 0 ? "▲" : "▼"} {Math.abs(Math.round(total))}%
          </span>
        )}{" "}
        <span className="text-ink-3">vs {money(before)} to {dayLabel(lastDay)}</span>
      </p>
      {rows.length === 0 ? (
        <p className="py-4 text-center text-sm text-ink-3">No orders this month or the same days last month.</p>
      ) : (
        <>
          <ul className="space-y-3">
            {shown.map((v) => {
              const d = change(v.month.billed, v.month.lastToDate);
              return (
                <li key={v.id}>
                  <div className="mb-1 flex items-baseline justify-between gap-2 text-[13px]">
                    <a href={`/vendors/${v.id}`} className="min-w-0 truncate font-medium hover:text-brand">
                      {v.firmName}
                    </a>
                    <span className="shrink-0 tabular-nums">
                      {moneyShort(v.month.billed)} <span className="text-ink-3">vs {moneyShort(v.month.lastToDate)}</span>
                      <span className={cx("ml-2 inline-block min-w-12 text-right font-medium", d === null || d >= 0 ? "text-good" : "text-bad")}>
                        {d === null ? "▲ from 0" : `${d >= 0 ? "▲" : "▼"}${Math.abs(Math.round(d))}%`}
                      </span>
                    </span>
                  </div>
                  <div className="space-y-0.5">
                    <div className="h-1.5 rounded-full bg-surface-2">
                      <div className="animate-grow-x h-full origin-left rounded-full bg-chart-4" style={{ width: `${(v.month.billed / max) * 100}%` }} />
                    </div>
                    <div className="h-1.5 rounded-full bg-surface-2">
                      <div className="animate-grow-x h-full origin-left rounded-full bg-ink-3/40" style={{ width: `${(v.month.lastToDate / max) * 100}%` }} />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-ink-2">
            <div className="flex gap-4">
              <span className="flex items-center gap-1.5">
                <span aria-hidden className="size-2.5 rounded-[3px] bg-chart-4" /> This month
              </span>
              <span className="flex items-center gap-1.5">
                <span aria-hidden className="size-2.5 rounded-[3px] bg-ink-3/40" /> Last month, same days
              </span>
            </div>
            {rows.length > 8 && (
              <button type="button" onClick={() => setAll(!all)} className="font-medium text-brand hover:underline">
                {all ? "Show fewer" : `Show all ${rows.length}`}
              </button>
            )}
          </div>
        </>
      )}
    </VizCard>
  );
}

// ---------- Widgets ----------

const WIDGETS: Record<VendorWidget, { title: string; subtitle: string; about: string; icon: ComponentType<{ size?: number }>; tone: string }> = {
  owed: { title: "Owed to Vawe", subtitle: "Across every vendor", about: "Outstanding, overdue and open follow-ups in one card.", icon: IndianRupee, tone: "var(--chart-1)" },
  "payment-health": { title: "Payment health", subtitle: "One square per vendor", about: "Every vendor as a square, coloured by how they pay.", icon: Handshake, tone: "var(--chart-3)" },
  "on-time": { title: "Paying on time", subtitle: "Vendors with something due", about: "Share of vendors paying on time, with watch and at-risk counts.", icon: ShieldCheck, tone: "var(--good)" },
  followups: { title: "Follow-ups", subtitle: "Open follow-ups", about: "Open follow-ups split into late, due today and coming up.", icon: BellRing, tone: "var(--warn)" },
  owing: { title: "Who owes the most", subtitle: "Outstanding, with the overdue part first", about: "The vendors with the biggest balances.", icon: Wallet, tone: "var(--bad)" },
  buyers: { title: "Biggest buyers", subtitle: "Total billed, all time", about: "All-time billing per vendor.", icon: Trophy, tone: "var(--chart-1)" },
  quiet: { title: "Gone quiet", subtitle: "Longest gap since their last order", about: "Vendors who haven't ordered in a while.", icon: Clock3, tone: "var(--chart-2)" },
  terms: { title: "Payment terms", subtitle: "Vendors on each term", about: "How many vendors are on each payment term.", icon: Coins, tone: "var(--chart-4)" },
  pricing: { title: "Pricing model", subtitle: "How each vendor is priced", about: "Vendors priced per square foot vs per running foot.", icon: PieChart, tone: "var(--chart-1)" },
};

function Widget({ id, vendors, firms, followups, today, onRemove }: { id: VendorWidget; vendors: VendorListItem[]; firms: VendorListItem[]; followups: Followup[]; today: string; onRemove: () => void }) {
  const m = WIDGETS[id];
  return (
    <VizCard
      icon={m.icon}
      tone={m.tone}
      title={m.title}
      subtitle={m.subtitle}
      action={
        <button type="button" onClick={onRemove} aria-label={`Remove ${m.title}`} title="Remove widget" className="-mr-1 -mt-1 rounded-lg p-1.5 text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink">
          <X size={16} />
        </button>
      }
    >
      <WidgetBody id={id} vendors={vendors} firms={firms} followups={followups} today={today} />
    </VizCard>
  );
}

function WidgetBody({ id, vendors, firms, followups, today }: { id: VendorWidget; vendors: VendorListItem[]; firms: VendorListItem[]; followups: Followup[]; today: string }) {
  const byHealth = (h: (typeof HEALTH_ORDER)[number]) => firms.filter((v) => v.stats.health === h).length;

  switch (id) {
    case "owed": {
      const outstanding = vendors.reduce((s, v) => s + v.stats.outstanding, 0);
      const overdue = vendors.reduce((s, v) => s + v.stats.overdue, 0);
      const attention = vendors.filter((v) => v.stats.health === "at_risk" || v.stats.health === "watch").length;
      return (
        <dl className="grid grid-cols-2 gap-4">
          <Figure label="Outstanding" hint="Owed to Vawe">
            <CountUp value={outstanding} format="moneyShort" />
          </Figure>
          <Figure label="Overdue" hint="Past the due date" className={overdue > 0 ? "text-bad" : undefined}>
            <CountUp value={overdue} format="moneyShort" />
          </Figure>
          <Figure label="Open follow-ups" hint={`${plural(attention, "vendor")} need attention`}>
            <CountUp value={followups.length} />
          </Figure>
        </dl>
      );
    }
    case "payment-health":
      return (
        <Waffle
          tiles={HEALTH_ORDER.flatMap((h) => firms.filter((v) => v.stats.health === h).map((v) => ({ label: `${v.firmName}: ${HEALTH_LABEL[h]}`, color: HEALTH_COLOR[h] })))}
          legend={HEALTH_ORDER.map((h) => ({ label: HEALTH_LABEL[h], color: HEALTH_COLOR[h], count: byHealth(h) }))}
        />
      );
    case "on-time": {
      const due = firms.length - byHealth("new");
      const onTime = due ? byHealth("good") / due : 1;
      return (
        <div className="flex items-center gap-4">
          <Ring ratio={onTime} value={`${Math.round(onTime * 100)}%`} label="on time" color={onTime >= 0.8 ? "var(--good)" : "var(--warn)"} />
          <ul className="space-y-1.5 text-[13px]">
            <li>
              <span className="font-semibold text-good">{byHealth("good")}</span> <span className="text-ink-2">on time</span>
            </li>
            <li>
              <span className="font-semibold text-warn">{byHealth("watch")}</span> <span className="text-ink-2">to watch</span>
            </li>
            <li>
              <span className="font-semibold text-bad">{byHealth("at_risk")}</span> <span className="text-ink-2">at risk</span>
            </li>
          </ul>
        </div>
      );
    }
    case "followups": {
      const late = followups.filter((f) => f.dueDate && f.dueDate < today).length;
      const dueToday = followups.filter((f) => f.dueDate === today).length;
      return followups.length === 0 ? (
        <p className="py-4 text-center text-sm text-ink-3">Nothing to chase.</p>
      ) : (
        <SegmentedBar
          parts={[
            { label: "Late", value: late, color: "var(--bad)" },
            { label: "Due today", value: dueToday, color: "var(--warn)" },
            { label: "Coming up", value: followups.length - late - dueToday, color: "var(--chart-1)" },
          ]}
        />
      );
    }
    case "owing": {
      const owing = vendors
        .filter((v) => v.stats.outstanding > 0)
        .sort((a, b) => b.stats.outstanding - a.stats.outstanding)
        .slice(0, LIST);
      return (
        <SplitBars
          rows={owing.map((v) => ({ label: v.firmName, href: `/vendors/${v.id}`, a: v.stats.overdue, b: v.stats.outstanding - v.stats.overdue }))}
          parts={[
            { label: "Overdue", color: "var(--bad)" },
            { label: "Not yet due", color: "var(--chart-1)" },
          ]}
          format={moneyShort}
          empty="No vendor owes anything."
        />
      );
    }
    case "buyers": {
      const buyers = vendors
        .filter((v) => v.stats.billed > 0)
        .sort((a, b) => b.stats.billed - a.stats.billed)
        .slice(0, LIST);
      return <BarList rows={buyers.map((v) => ({ label: v.firmName, value: v.stats.billed, sub: plural(v.stats.orders, "order") }))} format="moneyShort" empty="No orders yet" />;
    }
    case "quiet": {
      const quiet = firms
        .filter((v) => v.stats.lastOrderDate)
        .map((v) => ({ v, gap: daysBetween(v.stats.lastOrderDate!, today) }))
        .sort((a, b) => b.gap - a.gap)
        .slice(0, LIST);
      const longest = Math.max(1, quiet[0]?.gap ?? 0);
      return quiet.length === 0 ? (
        <p className="py-4 text-center text-sm text-ink-3">No orders yet.</p>
      ) : (
        <ul className="space-y-3">
          {quiet.map(({ v, gap }, i) => (
            <li key={v.id}>
              <div className="flex items-baseline justify-between gap-2 text-[13px]">
                <a href={`/vendors/${v.id}`} className="min-w-0 truncate font-medium hover:text-brand">
                  {v.firmName}
                </a>
                <span className="shrink-0 font-semibold">{gap === 0 ? "Ordered today" : `No order for ${days(gap)}`}</span>
              </div>
              <p className="text-[12px] text-ink-3">Last order on {dayLabel(v.stats.lastOrderDate!)}</p>
              <div className="mt-1 h-1.5 rounded-full bg-surface-2">
                <div className="animate-grow-x h-full origin-left rounded-full bg-chart-2" style={{ width: `${Math.max(4, (gap / longest) * 100)}%`, animationDelay: `${i * 80}ms` }} />
              </div>
            </li>
          ))}
        </ul>
      );
    }
    case "terms":
      return (
        <RadialBars
          rows={PAYMENT_TERMS.map((t) => ({ label: PAYMENT_TERM_LABELS[t], value: firms.filter((v) => v.paymentTerms === t).length })).filter((r) => r.value > 0)}
          color="var(--chart-4)"
          size={190}
        />
      );
    case "pricing": {
      const sqft = firms.filter((v) => v.pricingModel === "sqft").length;
      return (
        <Donut
          size={150}
          slices={[
            { label: "Per square foot (SQFT)", value: sqft, color: "var(--chart-1)" },
            { label: "Per running foot (RFT)", value: firms.length - sqft, color: "var(--chart-2)" },
          ]}
          center={{ value: String(firms.length), label: "vendors" }}
        />
      );
    }
  }
}

function Figure({ label, hint, className, children }: { label: string; hint: string; className?: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[13px] text-ink-2">{label}</dt>
      <dd className={cx("mt-0.5 text-[22px] font-semibold tracking-tight", className)}>{children}</dd>
      <dd className="text-[12px] text-ink-3">{hint}</dd>
    </div>
  );
}
