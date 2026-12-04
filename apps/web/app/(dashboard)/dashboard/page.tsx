import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, UserRound } from "lucide-react";
import { LoadError } from "@/components/no-access";
import { OverviewTopBar } from "@/components/overview/overview-top-bar";
import { OverviewView, type OverviewData } from "@/components/overview/overview-view";
import { PendingFrame, UrlStateProvider } from "@/components/url-state";
import { isDay, monthStart, todayIST } from "@/lib/dates";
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
  const res = await apiGet<OverviewData>(`/v1/overview?${qs}`);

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
