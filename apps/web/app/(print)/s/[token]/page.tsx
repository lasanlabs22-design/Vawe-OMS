import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { OrderShare } from "@vawe/shared";
import { LogoMark, Wordmark } from "@/components/brand";
import { LoadError } from "@/components/no-access";
import { ShutterLive } from "@/components/orders/shutter-live";
import { ShutterSketch } from "@/components/orders/shutter-sketch";
import { Card } from "@/components/ui";
import { dayLong } from "@/lib/dates";
import { apiGet } from "@/lib/server-api";

export const metadata: Metadata = { title: "Order drawings", referrer: "no-referrer" };

// The page an order's share link opens (sent with "Send to WhatsApp"). No sign-in: the signed token
// in the link is the access, and the API sends only the DWG details (OrderShare).
export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const res = await apiGet<OrderShare>(`/share/orders/${encodeURIComponent(token)}`);
  if (!res.ok) return res.status === 404 ? notFound() : <LoadError message={res.error.error} />;
  const s = res.data;

  return (
    <main className="mx-auto max-w-[1000px] px-4 py-6 sm:py-8">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
        <div className="flex items-center gap-3">
          <LogoMark size={36} />
          <Wordmark height={15} />
        </div>
        <div className="text-right">
          <p className="text-[11px] tracking-wider text-ink-3 uppercase">DWG</p>
          <p className="text-xl font-bold tabular-nums">{s.code}</p>
        </div>
      </header>

      <div className="mt-4 text-sm">
        <p className="font-semibold">{[s.vendorName, s.projectName].filter(Boolean).join(" · ")}</p>
        <p className="mt-0.5 text-ink-2">
          {[s.location, `Ordered ${dayLong(s.orderDate)}`, s.expectedDelivery && `Delivery ${dayLong(s.expectedDelivery)}`].filter(Boolean).join(" · ")}
          {` · ${s.shutters} shutter${s.shutters === 1 ? "" : "s"}`}
        </p>
      </div>

      <div className="mt-5 space-y-5">
        {s.items.map((it) => (
          <Card key={it.position} className="p-4 sm:p-5">
            <p className="flex flex-wrap justify-between gap-2 font-semibold">
              <span>
                Item {it.position} · {it.orderType}
              </span>
              <span className="text-ink-2 tabular-nums">
                {it.widthMm} × {it.heightMm} mm · Qty {it.quantity}
              </span>
            </p>
            <div className="mt-4 h-64 rounded-xl border border-line bg-white p-3 sm:h-72">
              <ShutterSketch item={it} fill />
            </div>
            <ShutterLive item={it} autoPlay />
          </Card>
        ))}
      </div>
    </main>
  );
}
