"use client";

import { useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { api, ApiFailure } from "@/lib/client-api";
import { Button } from "../ui";

// A picture on an order item (measurement, design, glass reference). Shrunk in the browser to at most
// 2000 px on its longest side and under 680 KB (the API takes up to 700 KB), then uploaded at once;
// the item keeps the returned id until the order is saved.

const SIDES = [2000, 1400, 1000];
const MAX_BYTES = 680 * 1024;

export const pictureUrl = (id: string) => `/api/v1/order-files/${id}`;

async function toJpeg(file: File): Promise<string> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Couldn't read that picture. Try a JPEG or PNG.");
  }
  try {
    for (const side of SIDES) {
      const s = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * s);
      canvas.height = Math.round(bitmap.height * s);
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#ffffff"; // transparent PNGs get white, not black
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.85, 0.72, 0.6]) {
        const url = canvas.toDataURL("image/jpeg", quality);
        if ((url.length - 23) * 0.75 <= MAX_BYTES) return url;
      }
    }
  } finally {
    bitmap.close();
  }
  throw new Error("That picture is too detailed to shrink. Try another one.");
}

export function PictureField({ id, label, fileId, onChange, disabled }: { id: string; label: string; fileId: string | null; onChange: (fileId: string | null) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!file.type.startsWith("image/")) return setError("Choose a picture (JPEG or PNG)");
    setBusy(true);
    try {
      const dataUrl = await toJpeg(file);
      const saved = await api<{ id: string }>("POST", "/v1/order-files", { dataUrl });
      onChange(saved.id);
    } catch (err) {
      setError(err instanceof ApiFailure || err instanceof Error ? err.message : "Couldn't upload the picture");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="space-y-1.5">
      <p id={`${id}-label`} className="text-[13px] font-medium text-ink-2">
        {label}
      </p>
      <input ref={input} id={id} type="file" accept="image/*" className="hidden" aria-labelledby={`${id}-label`} onChange={(e) => pick(e.target.files?.[0])} />
      {fileId ? (
        <div className="flex items-center gap-3">
          <a href={pictureUrl(fileId)} target="_blank" rel="noopener noreferrer" className="block shrink-0 overflow-hidden rounded-lg border border-line bg-white">
            {/* eslint-disable-next-line @next/next/no-img-element -- same-origin upload, shown as uploaded */}
            <img src={pictureUrl(fileId)} alt={label} className="h-20 w-20 object-cover" />
          </a>
          {!disabled && (
            <div className="flex flex-col gap-1">
              <Button type="button" size="sm" variant="secondary" loading={busy} onClick={() => input.current?.click()}>
                Replace
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => onChange(null)} aria-label={`Remove ${label.toLowerCase()}`}>
                <Trash2 size={14} /> Remove
              </Button>
            </div>
          )}
        </div>
      ) : (
        <Button type="button" variant="secondary" className="w-full border-dashed" loading={busy} disabled={disabled} onClick={() => input.current?.click()}>
          <ImagePlus size={16} /> Upload
        </Button>
      )}
      {error && <p className="text-[13px] text-bad">{error}</p>}
    </div>
  );
}
