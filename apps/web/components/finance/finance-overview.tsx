"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeftRight, Banknote, ChevronRight, Clock3, Factory, HandCoins, ListTree, PackageX, PieChart, ReceiptText, ShoppingCart, TrendingUp, Truck, Wallet } from "lucide-react";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_LABELS,
  PAYMENT_METHOD_LABELS,
  WIDGETS,
  type ExpenseView,
  type FinanceSpending,
  type FinanceSummary,
  type FinanceWidget,
  type PurchaseView,
} from "@vawe/shared";
import { change, CountUp } from "../charts";
import { cx } from "../ui";
import { CalendarHeatmap, CapsuleColumns, Donut, MirrorColumns, RadialBars, Ring, SegmentedBar, VizCard } from "../viz";
import { WidgetSection, type WidgetMeta } from "../widgets";
import { PaySupplier } from "./finance-forms";
import { addDays, dayLabel, dayLong, monthLabel, monthLong, todayIST } from "@/lib/dates";
import { money, moneyShort } from "@/lib/format";

// The Finance overview. Five cards the client asked for are always shown, all about the current
// month. Every earlier card is a widget, and the range picker above the widgets drives only those.

const AGING_COLORS = ["var(--good)", "var(--warn)", "color-mix(in oklab, var(--bad) 70%, var(--surface))", "var(--bad)"];
const LIST = 5;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const sum = (list: { amount: number }[]) => list.reduce((s, x) => s + x.amount, 0);

export function FinanceOverview({
  s,
  production,
  spending,
  expenses,
  purchases,
  payables,
  widgets,
  rangePicker,
  editable,
  canDelete,
}: {
  /** For the picked range (widgets). */
  s: FinanceSummary;
  production: { date: string; value: number }[];
  spending: FinanceSpending | null;
  /** This month so far. */
  expenses: ExpenseView[] | null;
  purchases: PurchaseView[] | null;
  /** Every purchase not fully paid, earliest due first. */
  payables: PurchaseView[] | null;
  widgets: FinanceWidget[];
  rangePicker: ReactNode;
  editable: boolean;
  canDelete: boolean;
}) {
  return (
    <>
      <div className="grid gap-5 lg:grid-cols-6">
        <OverallExpenses spending={spending} />
        <CompareMonths spending={spending} />
        <ExpenseItems expenses={expenses} />
        <StockPurchases purchases={purchases} spending={spending} />
        <VendorPayments payables={payables} editable={editable} canDelete={canDelete} />
      </div>
      <WidgetSection
        page="finance"
        all={WIDGETS.finance}
        saved={widgets}
        meta={FINANCE_WIDGET_META}
        emptyHint="money collected and owed, cash flow, production cost and more"
        toolbar={rangePicker}
        render={(id) => <FinanceWidgetBody id={id} s={s} production={production} />}
      />
    </>
  );
}

const Empty = ({ children }: { children: ReactNode }) => <p className="py-4 text-center text-sm text-ink-3">{children}</p>;

const SeeAll = ({ href }: { href: string }) => (
  <Link href={href} className="shrink-0 text-[13px] font-medium text-brand hover:underline">
    See all
  </Link>
);

// ---------- The client's five cards ----------

function OverallExpenses({ spending }: { spending: FinanceSpending | null }) {
  const now = spending?.months.at(-1);
  const total = now ? now.expenses + now.purchases : 0;
  return (
    <VizCard icon={ReceiptText} tone="var(--chart-2)" title="Current month overall expenses" subtitle={now ? `${monthLong(now.month)} so far, stock purchases included` : undefined} className="lg:col-span-2">
      {!now ? (
        <Empty>Couldn't load this month's spending.</Empty>
      ) : (
        <Donut
          size={160}
          stacked
          slices={[
            { label: "Expenses", value: now.expenses, color: "var(--chart-2)" },
            { label: "Stock purchases", value: now.purchases, color: "var(--chart-3)" },
          ]}
          format={moneyShort}
          center={{ value: moneyShort(total), label: "spent this month" }}
        />
      )}
    </VizCard>
  );
}

function CompareMonths({ spending }: { spending: FinanceSpending | null }) {
  const day = Number(todayIST().slice(8));
  const months = (spending?.months ?? []).map((m) => ({ ...m, total: m.expenses + m.purchases }));
  const now = months.at(-1);
  const average = months.slice(0, -1).reduce((t, m) => t + m.total, 0) / 3;
  const vsAverage = now ? change(now.total, average) : null;
  const span = day === 1 ? "the 1st" : `1 to ${day}`;
  return (
    <VizCard icon={TrendingUp} tone="var(--chart-1)" title="Compare last 3 months expenses" subtitle={`Expenses and stock purchases, ${span} of each month`} className="lg:col-span-4">
      {!now ? (
        <Empty>Couldn't load the last 3 months.</Empty>
      ) : (
        <>
          <div className="mb-5 flex flex-wrap items-end gap-x-8 gap-y-3">
            <div>
              <CountUp value={now.total} format="moneyShort" className="block text-[30px] font-semibold tracking-tight" />
              <p className="text-[13px] text-ink-3">spent so far</p>
            </div>
            <div className="text-[13px]">
              {/* Spending more is the bad direction here. */}
              {vsAverage !== null && (
                <p className={cx("text-[15px] font-semibold", Math.round(vsAverage) > 0 ? "text-bad" : "text-good")}>
                  {Math.round(vsAverage) === 0 ? "Same as" : `${vsAverage > 0 ? "▲" : "▼"} ${Math.abs(Math.round(vsAverage))}% vs`} the 3-month average
                </p>
              )}
              <p className="text-ink-3">Average {moneyShort(average)} over the same days</p>
            </div>
          </div>
          <CapsuleColumns cols={months.map((m) => ({ label: monthLabel(m.month), value: m.total, sub: `${moneyShort(m.purchases)} stock`, highlight: m === now }))} format={moneyShort} height={170} />
        </>
      )}
    </VizCard>
  );
}

function ExpenseItems({ expenses }: { expenses: ExpenseView[] | null }) {
  const groups = EXPENSE_CATEGORIES.map((category) => {
    const items = (expenses ?? []).filter((e) => e.category === category);
    return { category, items, total: sum(items) };
  })
    .filter((g) => g.items.length > 0)
    .sort((a, b) => b.total - a.total);
  return (
    <VizCard icon={ListTree} tone="var(--chart-4)" title="Expense (item level)" subtitle="This month by type. Open a type for each entry" className="lg:col-span-3 xl:col-span-2" action={<SeeAll href="/finance?tab=expenses" />}>
      {expenses === null ? (
        <Empty>Couldn't load expenses.</Empty>
      ) : groups.length === 0 ? (
        <Empty>No expenses yet this month.</Empty>
      ) : (
        <div className="divide-y divide-line">
          {groups.map((g, i) => (
            <details key={g.category} open={i === 0} className="group py-2.5 first:pt-0 last:pb-0">
              <summary className="flex cursor-pointer list-none items-center gap-2 text-[13px] [&::-webkit-details-marker]:hidden">
                <ChevronRight size={15} aria-hidden className="shrink-0 text-ink-3 transition-transform group-open:rotate-90" />
                <span className="min-w-0 flex-1 truncate font-medium">{EXPENSE_LABELS[g.category]}</span>
                <span className="text-[12px] text-ink-3 tabular-nums">{g.items.length}</span>
                <span className="font-semibold tabular-nums">{money(g.total)}</span>
              </summary>
              <ul className="mt-2 max-h-52 space-y-2 overflow-y-auto pr-1 pl-[23px]">
                {g.items.map((e) => (
                  <li key={e.id} className="flex items-baseline justify-between gap-3 text-[13px]">
                    <div className="min-w-0">
                      <p className="truncate text-ink-2">{e.description ?? e.orderCode ?? "No description"}</p>
                      <p className="text-[12px] text-ink-3">
                        {dayLabel(e.spentOn)}
                        {e.description && e.orderCode && ` · ${e.orderCode}`}
                      </p>
                    </div>
                    <span className="shrink-0 tabular-nums">{money(e.amount)}</span>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      )}
    </VizCard>
  );
}

function StockPurchases({ purchases, spending }: { purchases: PurchaseView[] | null; spending: FinanceSpending | null }) {
  const last = spending?.months.at(-2);
  return (
    <VizCard icon={ShoppingCart} tone="var(--chart-3)" title="Current month stock purchase" subtitle="Materials bought from suppliers" className="lg:col-span-3 xl:col-span-2" action={<SeeAll href="/finance?tab=purchases" />}>
      {purchases === null ? (
        <Empty>Couldn't load purchases.</Empty>
      ) : (
        <>
          <CountUp value={sum(purchases)} format="moneyShort" className="block text-[30px] font-semibold tracking-tight" />
          <p className="mb-4 text-[13px] text-ink-3">
            {purchases.length ? plural(purchases.length, "purchase") : "Nothing bought yet this month"}
            {last && `. ${moneyShort(last.purchases)} in the same days of ${monthLabel(last.month)}`}
          </p>
          <ul className="space-y-2.5">
            {purchases.slice(0, LIST).map((p) => (
              <li key={p.id} className="flex items-baseline justify-between gap-3 text-[13px]">
                <div className="min-w-0">
                  <p className="truncate font-medium">{p.supplierName}</p>
                  <p className="truncate text-[12px] text-ink-3">{[dayLabel(p.purchasedOn), p.description ?? p.invoiceNo].filter(Boolean).join(" · ")}</p>
                </div>
                <span className="shrink-0 tabular-nums">{money(p.amount)}</span>
              </li>
            ))}
            {purchases.length > LIST && <li className="text-[12px] text-ink-3">and {purchases.length - LIST} more</li>}
          </ul>
        </>
      )}
    </VizCard>
  );
}

function VendorPayments({ payables, editable, canDelete }: { payables: PurchaseView[] | null; editable: boolean; canDelete: boolean }) {
  const today = todayIST();
  const owed = (list: PurchaseView[]) => list.reduce((t, p) => t + p.outstanding, 0);
  const late = (payables ?? []).filter((p) => p.dueOn && p.dueOn < today);
  const soon = (payables ?? []).filter((p) => p.dueOn && p.dueOn >= today && p.dueOn <= addDays(today, 7));
  return (
    <VizCard icon={HandCoins} tone="var(--warn)" title="Vendor payments to be made" subtitle="What Vawe owes suppliers, earliest due first" className="lg:col-span-6 xl:col-span-2" action={<SeeAll href="/finance?tab=purchases&unpaid=1" />}>
      {payables === null ? (
        <Empty>Couldn't load payments to be made.</Empty>
      ) : (
        <>
          <CountUp value={owed(payables)} format="moneyShort" className="block text-[30px] font-semibold tracking-tight" />
          <p className="mb-4 text-[13px] text-ink-3">
            {payables.length === 0 && "Every purchase is paid"}
            {payables.length > 0 && `${plural(payables.length, "purchase")} to pay`}
            {late.length > 0 && <span className="text-bad">, {moneyShort(owed(late))} overdue</span>}
            {soon.length > 0 && <span className="text-warn">, {moneyShort(owed(soon))} due within 7 days</span>}
          </p>
          <ul className="space-y-2.5">
            {payables.slice(0, LIST).map((p) => (
              <li key={p.id} className="flex items-center gap-3 text-[13px]">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{p.supplierName}</p>
                  <p className={cx("truncate text-[12px]", p.dueOn && p.dueOn < today ? "text-bad" : "text-ink-3")}>
                    {p.dueOn ? `${p.dueOn < today ? "Was due" : "Due"} ${dayLabel(p.dueOn)}` : `Bought ${dayLabel(p.purchasedOn)}, no due date`}
                  </p>
                </div>
                <span className="shrink-0 tabular-nums">{money(p.outstanding)}</span>
                {editable && <PaySupplier purchase={p} canDelete={canDelete} />}
              </li>
            ))}
            {payables.length > LIST && <li className="text-[12px] text-ink-3">and {payables.length - LIST} more</li>}
          </ul>
        </>
      )}
    </VizCard>
  );
}

// ---------- Widgets (the earlier Finance cards) ----------

const FINANCE_WIDGET_META: Record<FinanceWidget, WidgetMeta> = {
  collected: { title: "Collected vs still owed", subtitle: "Money received in these dates against what's owed today", about: "Money received, what vendors still owe, and net cash in.", icon: Wallet, tone: "var(--good)" },
  "delivered-unpaid": { title: "Delivered, not paid", subtitle: "Share of what's owed on delivered orders", about: "What's still owed on orders already delivered.", icon: Truck, tone: "var(--warn)" },
  "owed-by-age": { title: "Money owed, by age", subtitle: "How late the open balances are", about: "What vendors owe, split by how late it is.", icon: Clock3, tone: "var(--bad)" },
  "cash-flow": { title: "Cash flow", subtitle: "Received each day above the line, expenses below", about: "Money in and expenses for each day.", icon: ArrowLeftRight, tone: "var(--chart-1)" },
  "expense-types": { title: "Where the money went", subtitle: "Expenses by type", about: "Expenses in the dates you pick, by type.", icon: PieChart, tone: "var(--chart-2)" },
  "production-cost": { title: "Daily production cost", subtitle: "Darker days cost more", about: "A calendar shaded by each day's production cost.", icon: Factory, tone: "var(--chart-2)" },
  "pay-methods": { title: "How customers pay", subtitle: "Share of money received, by method", about: "Cash, UPI, bank transfer and cheque.", icon: Banknote, tone: "var(--chart-1)" },
  returns: { title: "Returns", subtitle: "Credit given in these dates", about: "Credit given for returned items.", icon: PackageX, tone: "var(--chart-4)" },
  purchases: { title: "Purchases", subtitle: "Materials bought in these dates", about: "Materials bought in the dates you pick.", icon: ShoppingCart, tone: "var(--chart-3)" },
};

function FinanceWidgetBody({ id, s, production }: { id: FinanceWidget; s: FinanceSummary; production: { date: string; value: number }[] }) {
  switch (id) {
    case "collected": {
      const net = s.received - s.expenseTotal - s.purchases;
      return (
        <div className="flex items-center gap-4">
          <Ring ratio={s.received / Math.max(1, s.received + s.receivable)} value={moneyShort(s.received)} label="collected" color="var(--good)" />
          <div className="min-w-0 space-y-2 text-[13px]">
            <p>
              <span className="text-ink-3">Still owed</span>
              <br />
              <span className="text-lg font-semibold">{moneyShort(s.receivable)}</span>
            </p>
            <p className={net >= 0 ? "text-good" : "text-bad"}>
              {net >= 0 ? "+" : "−"}
              {moneyShort(Math.abs(net))} <span className="text-ink-3">net cash in</span>
            </p>
          </div>
        </div>
      );
    }
    case "delivered-unpaid": {
      const share = s.deliveredUnpaid.amount / Math.max(1, s.receivable);
      return (
        <div className="flex items-center gap-4">
          <Ring ratio={share} value={moneyShort(s.deliveredUnpaid.amount)} label={plural(s.deliveredUnpaid.count, "order")} color="var(--warn)" />
          <p className="text-[13px] text-ink-2">
            {Math.round(share * 100)}% of the open balance is for orders already delivered.
            {s.overdue > 0 && <span className="mt-2 block font-medium text-bad">{moneyShort(s.overdue)} is past its due date.</span>}
          </p>
        </div>
      );
    }
    case "owed-by-age":
      return <SegmentedBar parts={s.aging.map((a, i) => ({ label: a.label, value: a.amount, color: AGING_COLORS[i]! }))} format={moneyShort} />;
    case "cash-flow":
      return (
        <MirrorColumns
          points={s.daily.map((d) => ({ label: dayLabel(d.date), title: dayLong(d.date), up: d.received, down: d.expenses }))}
          upLabel="Received"
          downLabel="Expenses"
          format={money}
        />
      );
    case "expense-types":
      return (
        <>
          <p className="mb-4 text-[13px] text-ink-3">
            <span className="text-lg font-semibold text-ink">{moneyShort(s.expenseTotal)}</span> in expenses
          </p>
          <RadialBars rows={s.expenses.map((e) => ({ label: EXPENSE_LABELS[e.category], value: e.amount }))} format={money} size={200} halfWidth />
        </>
      );
    case "production-cost":
      return <CalendarHeatmap days={production.map((p) => ({ date: p.date, count: p.value }))} color="var(--chart-2)" format={money} />;
    case "pay-methods": {
      const total = sum(s.receivedByMethod);
      return (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 md:grid-cols-2 xl:grid-cols-4">
          {s.receivedByMethod.map((m) => {
            const share = total ? m.amount / total : 0;
            return (
              <div key={m.method} className="flex flex-col items-center gap-2 text-center">
                <Ring ratio={share} size={92} thickness={9} value={`${Math.round(share * 100)}%`} label={PAYMENT_METHOD_LABELS[m.method]} color="var(--chart-1)" />
                <span className="text-[13px] font-semibold tabular-nums">{moneyShort(m.amount)}</span>
              </div>
            );
          })}
        </div>
      );
    }
    case "returns":
      return <p className="text-2xl font-semibold tracking-tight">{moneyShort(s.returns)}</p>;
    case "purchases":
      return <p className="text-2xl font-semibold tracking-tight">{moneyShort(s.purchases)}</p>;
  }
}
