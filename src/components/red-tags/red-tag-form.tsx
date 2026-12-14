"use client";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { compressImage } from "@/components/assessment/compress-image";
import type { ActionResult } from "@/lib/errors";

interface AreaOption {
  id: string;
  name: string;
  unitName: string;
}

/**
 * Dán thẻ đỏ nhanh trên điện thoại: chụp ảnh, gõ tên vật dụng, chạm một lý do, bấm Dán thẻ.
 * Khu vực chọn sẵn (lần dùng trước hoặc khu vực duy nhất).
 */
export function RedTagForm({
  areas,
  reasons,
  defaultAreaId,
  submit,
}: {
  areas: AreaOption[];
  reasons: readonly string[];
  defaultAreaId?: string;
  submit: (fd: FormData) => Promise<ActionResult<{ id: string; code: string }>>;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [areaId, setAreaId] = useState(defaultAreaId ?? (areas.length === 1 ? areas[0]!.id : ""));
  const [itemName, setItemName] = useState("");
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState(false);
  const multiUnit = new Set(areas.map((a) => a.unitName)).size > 1;

  async function onFile(f: File | undefined) {
    if (!f) return;
    setBusy(true);
    try {
      const b = await compressImage(f);
      setBlob(b);
      setPreview(URL.createObjectURL(b));
    } catch {
      setErr("Không đọc được ảnh. Hãy chụp lại.");
    } finally {
      setBusy(false);
    }
  }

  function send() {
    setErr(null);
    if (!blob) return setErr("Cần chụp ảnh vật dụng trước khi dán thẻ.");
    const fd = new FormData();
    fd.set("areaId", areaId);
    fd.set("itemName", itemName);
    fd.set("reason", reason);
    fd.set("file", blob, "the-do.jpg");
    start(async () => {
      const r = await submit(fd);
      if (!r.ok) return setErr(r.error);
      // Nhớ khu vực để lần sau chọn sẵn (trang đọc cookie phía máy chủ).
      document.cookie = `redtag-area=${areaId}; path=/red-tags; max-age=${60 * 60 * 24 * 180}; samesite=lax`;
      router.push(`/red-tags/${r.data.id}?moi=1`);
    });
  }

  return (
    <div className="card">
      {err && (
        <div className="msg msg-err" role="alert">
          {err}
        </div>
      )}
      <div className="field">
        <label htmlFor="rt-area">Khu vực</label>
        <select id="rt-area" className="input" value={areaId} onChange={(e) => setAreaId(e.target.value)}>
          <option value="">Chọn khu vực</option>
          {areas.map((a) => (
            <option key={a.id} value={a.id}>
              {multiUnit ? `${a.unitName} · ` : ""}
              {a.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <span className="lbl-txt">Ảnh vật dụng (bắt buộc)</span>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        {preview ? (
          <button type="button" className="sa-photo" style={{ width: 120, height: 90, padding: 0, border: 0 }} onClick={() => fileRef.current?.click()} aria-label="Chụp lại ảnh">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt="Ảnh vật dụng sẽ dán thẻ đỏ" />
          </button>
        ) : (
          <button type="button" className="btn" onClick={() => fileRef.current?.click()} disabled={busy}>
            {busy ? "Đang xử lý ảnh..." : "Chụp ảnh"}
          </button>
        )}
      </div>
      <div className="field">
        <label htmlFor="rt-item">Tên vật dụng</label>
        <input id="rt-item" className="input" value={itemName} onChange={(e) => setItemName(e.target.value)} placeholder="Ví dụ: máy khoan cầm tay hỏng" maxLength={200} />
      </div>
      <div className="field">
        <span className="lbl-txt">Lý do</span>
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          {reasons.map((r) => (
            <button key={r} type="button" className={`chip${reason === r ? " active" : ""}`} aria-pressed={reason === r} onClick={() => setReason(r)}>
              {r}
            </button>
          ))}
        </div>
        <input className="input" style={{ marginTop: 6 }} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Hoặc nhập lý do khác" aria-label="Lý do khác" maxLength={1000} />
      </div>
      <button type="button" className="btn btn-danger" style={{ width: "100%" }} onClick={send} disabled={pending || busy}>
        {pending ? "Đang dán thẻ..." : "Dán thẻ đỏ"}
      </button>
    </div>
  );
}
