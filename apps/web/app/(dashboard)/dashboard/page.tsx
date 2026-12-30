import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, FilePen, UserRound } from "lucide-react";
import { canEdit, type OrderDraftRow, type VendorDraft } from "@vawe/shared";
import { LoadError } from "@/components/no-access";
import { OverviewTopBar } from "@/components/overview/overview-top-bar";
import { OverviewView, type OverviewData } from "@/components/overview/overview-view";
import { PendingFrame, UrlStateProvider } from "@/components/url-state";
import { isDay, monthStart, todayIST } from "@/lib/dates";
import { relativeTime } from "@/lib/format";
import { apiGet, requireMe } from "@/lib/server-api";

export const metadata: Metadata = { title: "Overview" };

function greeting(): string {
  const hour = Number(new Intl.DateTimeFormat("en-IN", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }).format(new Date()));
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export default async function OverviewPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const me = await requireMe();
  const sp = await searchParams;
  const profileIncomplete = !me.phone || !me.bloodGroup || !me.emergencyPhone || !me.photoUrl;
  const today = todayIST();
  // The API checks and clamps the range; it sends back the one it used.
  const qs = new URLSearchParams({ from: isDay(sp.from) ? sp.from : monthStart(today), to: isDay(sp.to) ? sp.to : today });
  const [res, orderDrafts, vendorDrafts] = await Promise.all([
    apiGet<OverviewData>(`/v1/overview?${qs}`),
    canEdit(me, "order") ? apiGet<OrderDraftRow[]>("/v1/order-drafts") : null,
    canEdit(me, "vendor") ? apiGet<VendorDraft[]>("/v1/vendor-drafts") : null,
  ]);
  // Their own unfinished forms, the last changed first. Nothing shows when there are none.
  const drafts = [
    { kind: "order", href: "/orders?tab=drafts", rows: orderDrafts?.ok ? orderDrafts.data : [], nameField: "customerName", unnamed: "no customer name yet" },
    { kind: "vendor", href: "/vendors?tab=drafts", rows: vendorDrafts?.ok ? vendorDrafts.data : [], nameField: "firmName", unnamed: "no firm name yet" },
  ].filter((d) => d.rows.length > 0);

  return (
    <UrlStateProvider>
      <div className="mb-7 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <h1 className="text-[28px] font-semibold tracking-tight sm:text-[32px]">
          {greeting()}, {me.name.split(" ")[0]}
        </h1>
        {res.ok && <OverviewTopBar from={res.data.range.from} to={res.data.range.to} delayed={res.data.orders?.delayed ?? null} />}
      </div>

      {profileIncomplete && (
        <Link href="/settings" className="animate-rise mb-6 flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-brand/40">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
            <UserRound size={19} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">Complete your profile</p>
            <p className="text-[13px] text-ink-2">Add your photo, phone, blood group and an emergency contact.</p>
          </div>
          <ArrowUpRight size={18} className="shrink-0 text-ink-3" />
        </Link>
      )}

      {drafts.length > 0 && (
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {drafts.map(({ kind, href, rows, nameField, unnamed }) => (
            <Link key={kind} href={href} className="animate-rise flex items-center gap-3 rounded-2xl border border-warn/40 bg-warn-soft p-4 transition-colors hover:border-warn">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-warn/15 text-warn">
                <FilePen size={19} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-warn">
                  {rows.length} {kind}
                  {rows.length > 1 && "s"} in Drafts
                </p>
                <p className="truncate text-[13px] text-ink-2">
                  Latest: {rows[0]!.draft.details[nameField]?.trim() || unnamed}, {relativeTime(rows[0]!.updatedAt).toLowerCase()}
                </p>
              </div>
              <ArrowUpRight size={18} className="shrink-0 text-warn" />
            </Link>
          ))}
        </div>
      )}

      {res.ok ? (
        <PendingFrame>
          <OverviewView data={res.data} widgets={me.widgets.overview} />
        </PendingFrame>
      ) : (
        <LoadError message={res.error.error} />
      )}
    </UrlStateProvider>
  );
}
