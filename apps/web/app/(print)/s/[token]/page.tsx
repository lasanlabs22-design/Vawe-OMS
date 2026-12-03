import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SOURCE_LABELS, sourceDetailLabel, type OrderShare } from "@vawe/shared";
import { LogoMark, Wordmark } from "@/components/brand";
import { LoadError } from "@/components/no-access";
import { ShutterLive } from "@/components/orders/shutter-live";
import { ShutterSketch } from "@/components/orders/shutter-sketch";
import { Card } from "@/components/ui";
import { dayLong } from "@/lib/dates";
import { phone } from "@/lib/format";
import { apiGet } from "@/lib/server-api";

export const metadata: Metadata = { title: "Order drawings", referrer: "no-referrer" };

// The page an order's share link opens (sent with "Send to WhatsApp"). No sign-in: the signed token
// in the link is the access, and the API sends only what was entered on the order (OrderShare), no money.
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

      <Card className="mt-5 p-4 sm:p-5">
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <Detail label="Firm" value={s.vendorName} />
          <Detail label="Customer" value={person(s.customerName, s.customerPhone)} />
          <Detail label="Project" value={s.projectName} />
          <Detail label="Location" value={s.location} />
          <Detail label="Project manager" value={person(s.pmName, s.pmPhone)} />
          <Detail label="Came from" value={[SOURCE_LABELS[s.source], sourceDetailLabel(s.source, s.sourceDetail)].filter(Boolean).join(" · ")} />
          <Detail label="Ordered" value={dayLong(s.orderDate)} />
          <Detail label="Expected delivery" value={s.expectedDelivery && dayLong(s.expectedDelivery)} />
          <Detail label="Shutters" value={String(s.shutters)} />
        </dl>
        {s.notes && (
          <p className="mt-4 border-t border-line pt-3 text-sm whitespace-pre-line">
            <span className="text-ink-3">Notes</span>
            <br />
            {s.notes}
          </p>
        )}
      </Card>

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

const person = (name: string | null, number: string | null) => [name, number && phone(number)].filter(Boolean).join(" · ");

/** One detail; left out when it wasn't filled in. */
function Detail({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-ink-3">{label}</dt>
      <dd className="break-words">{value}</dd>
    </div>
  );
}
