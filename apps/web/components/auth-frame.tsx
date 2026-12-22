import { Wordmark } from "./brand";
import { ParticleLogo } from "./particle-logo";

/** Words on the sign-in headline shown in Vawe pink, the one place it is used outside the logo. */
function Pink({ children }: { children: React.ReactNode }) {
  return <span className="text-[#fa0365]">{children}</span>;
}

/** What the brand panel says for each console. */
const COPY = {
  app: {
    area: "Dashboard",
    headline: (
      <>
        Every order, from drawing <Pink>to delivery.</Pink>
      </>
    ),
    blurb: "Sales, vendors, orders, finance and stock for the Vawe Interio team.",
  },
  ops: {
    area: "Ops console",
    headline: (
      <>
        Who gets in, <Pink>and what they can do.</Pink>
      </>
    ),
    blurb: "Add people, choose what each one can view or edit, and reset passwords.",
  },
};

type Props = { scope: keyof typeof COPY; title: string; subtitle?: string; children: React.ReactNode };

/** Split screen: the mark in particles on an onyx panel, the form on porcelain. */
export function AuthFrame({ scope, title, subtitle, children }: Props) {
  const { area, headline, blurb } = COPY[scope];
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-onyx text-[#f5f1ec] lg:flex lg:flex-col lg:p-12">
        <div className="animate-rise">
          <Wordmark height={18} tone="light" />
        </div>
        <div className="relative my-6 min-h-0 flex-1">
          <div className="absolute inset-0">
            <ParticleLogo fit={0.82} />
          </div>
        </div>
        <div className="max-w-md">
          <p className="animate-rise text-[12px] font-medium tracking-[0.24em] text-white/50 uppercase [animation-delay:80ms]">{area}</p>
          <p className="animate-rise mt-4 font-display text-[44px] leading-[1.08] tracking-tight [animation-delay:160ms]">{headline}</p>
          <p className="animate-rise mt-4 text-white/60 [animation-delay:240ms]">{blurb}</p>
          <p className="mt-10 text-xs text-white/40">© {new Date().getFullYear()} Vawe Interio</p>
        </div>
      </aside>

      <main className="flex flex-col items-center px-4 py-10 sm:px-8">
        <div className="flex w-full flex-1 items-center justify-center">
          <div className="animate-rise w-full max-w-sm">
            <div className="mb-10 flex flex-col items-center lg:hidden">
              <div className="h-28 w-28">
                <ParticleLogo count={3500} fit={0.9} interactive={false} />
              </div>
              <div className="mt-4 flex justify-center">
                <Wordmark height={14} />
              </div>
              <p className="mt-1.5 text-[10.5px] font-medium tracking-[0.14em] text-ink-3 uppercase">{area}</p>
            </div>
            <h1 className="text-center font-display text-[34px] leading-tight tracking-tight lg:text-left">{title}</h1>
            {subtitle && <p className="mt-2 text-center text-sm text-ink-2 lg:text-left">{subtitle}</p>}
            <div className="mt-8">{children}</div>
          </div>
        </div>
        <PoweredBy />
      </main>
    </div>
  );
}

/**
 * The Lasan Labs credit, styled as on the Vawe website: "Lasan Labs" in Space Grotesk with Lasan's
 * gradient. The website's gradient is for dark grounds; on porcelain it starts from ink instead.
 */
function PoweredBy() {
  return (
    <p className="mt-10 flex items-baseline justify-center gap-1.5 text-xs text-ink-3">
      <span>Powered by</span>
      <span className="bg-[linear-gradient(100deg,#161618_10%,#6d5ce8_55%,#0891b2)] bg-clip-text font-[family-name:var(--font-space-grotesk)] font-semibold tracking-[-0.025em] text-transparent dark:bg-[linear-gradient(100deg,#fff_10%,#b3a1ff_55%,#22d3ee)]">
        Lasan Labs
      </span>
    </p>
  );
}
