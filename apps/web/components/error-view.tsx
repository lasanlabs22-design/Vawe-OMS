"use client";

import Link from "next/link";
import { useEffect } from "react";
import { CircleAlert, SearchX } from "lucide-react";
import { Button, Card } from "./ui";

/** The card shown when a page crashes (with "Try again") or doesn't exist. */
export function ErrorView({ kind, href, linkLabel, error, retry }: { kind: "error" | "missing"; href: string; linkLabel: string; error?: unknown; retry?: () => void }) {
  useEffect(() => {
    if (error) console.error(error);
  }, [error]);
  const Icon = kind === "error" ? CircleAlert : SearchX;
  return (
    <Card className="mx-auto mt-10 max-w-md p-8 text-center">
      <span className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-surface-2 text-ink-3">
        <Icon size={22} />
      </span>
      <h1 className="text-lg font-semibold">{kind === "error" ? "Something went wrong" : "This page doesn't exist"}</h1>
      <p className="mt-2 text-sm text-ink-2">
        {kind === "error" ? "This page couldn't be shown. Try again, and if it keeps happening, tell your admin." : "The link may be wrong, or the order or vendor may have been deleted."}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {retry && <Button onClick={retry}>Try again</Button>}
        <Link href={href} className="inline-flex h-10 items-center rounded-lg border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-2">
          {linkLabel}
        </Link>
      </div>
    </Card>
  );
}
