"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ActionResult } from "@/lib/errors";
import { compressImage } from "@/components/assessment/compress-image";

/** Ảnh sau khắc phục: chụp bằng điện thoại, nén trước khi gửi (docs/06 mục 3). */
export function AfterPhotos(props: {
  ids: string[];
  max: number;
  editable: boolean;
  alt: string;
  upload: (fd: FormData) => Promise<ActionResult<{ mediaId: string }>>;
  remove: (mediaId: string) => Promise<ActionResult<null>>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [, start] = useTransition();
  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setErr(null);
    const blob = await compressImage(file);
    const fd = new FormData();
    fd.set("file", blob, "after.jpg");
    const r = await props.upload(fd);
    setBusy(false);
    if (!r.ok) setErr(r.error);
    else start(() => router.refresh());
  }
  async function onRemove(id: string) {
    if (!window.confirm("Xóa ảnh này?")) return;
    const r = await props.remove(id);
    if (!r.ok) setErr(r.error);
    else start(() => router.refresh());
  }
  return (
    <div>
      {err && (
        <div className="msg msg-err" role="alert">
          {err}
        </div>
      )}
      <div className="sa-photos">
        {props.ids.map((m) => (
          <span className="sa-photo" key={m}>
            <a href={`/api/media/${m}`} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/media/${m}?size=thumb`} alt={props.alt} loading="lazy" />
            </a>
            {props.editable && (
              <button type="button" aria-label="Xóa ảnh" onClick={() => void onRemove(m)}>
                ×
              </button>
            )}
          </span>
        ))}
        {props.editable && props.ids.length < props.max && (
          <label className={`btn btn-sm${props.ids.length === 0 ? " btn-primary" : " btn-ghost"}`}>
            {busy ? "Đang tải ảnh..." : "Chụp ảnh sau"}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              disabled={busy}
              onChange={(e) => {
                void onFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        )}
        {!props.editable && props.ids.length === 0 && <span className="small muted">Chưa có ảnh sau.</span>}
      </div>
    </div>
  );
}
