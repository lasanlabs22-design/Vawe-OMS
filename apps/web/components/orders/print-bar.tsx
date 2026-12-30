"use client";

import Link from "next/link";
import { ArrowLeft, Download } from "lucide-react";
import { todayIST } from "@/lib/dates";
import { Button } from "../ui";

export function PrintBar({ backHref, title, fileName }: { backHref: string; title: string; fileName: string }) {
  function download() {
    // The browser names the saved PDF after the page title, so put the download date in it.
    document.title = `${fileName} ${todayIST().split("-").reverse().join("-")}`;
    window.print();
  }

  return (
    <div className="sticky top-0 z-10 border-b border-line bg-surface/90 backdrop-blur print:hidden">
      <div className="mx-auto flex h-14 max-w-[900px] items-center gap-3 px-4">
        <Link href={backHref} className="inline-flex items-center gap-1.5 text-sm text-ink-2 hover:text-ink">
          <ArrowLeft size={15} /> Back
        </Link>
        <p className="min-w-0 flex-1 truncate text-sm font-medium">{title}</p>
        {/* Desktop only: a wide screen with a mouse, so not phones or tablets. */}
        <Button size="sm" onClick={download} className="max-md:hidden pointer-coarse:hidden">
          <Download size={15} /> Download / Print
        </Button>
      </div>
    </div>
  );
}
