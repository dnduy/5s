"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ActionResult } from "@/lib/errors";

/** Nút "Đã đọc" (BR-28). */
export function AlertAck({ read, run }: { read: boolean; run: () => Promise<ActionResult<null>> }) {
  const router = useRouter();
  const [done, setDone] = useState(read);
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <span style={{ marginLeft: "auto", flex: "none", textAlign: "right" }}>
      <button
        type="button"
        className={`ack${done ? " done" : ""}`}
        disabled={done || pending}
        onClick={() =>
          start(async () => {
            const r = await run();
            if (!r.ok) setErr(r.error);
            else {
              setDone(true);
              router.refresh();
            }
          })
        }
      >
        {done ? "✓ Đã đọc" : pending ? "Đang lưu..." : "Đã đọc"}
      </button>
      {err && <span className="small" style={{ color: "var(--red)", display: "block" }}>{err}</span>}
    </span>
  );
}

export function ActionButton({ label, run, className = "btn btn-sm", confirm }: { label: string; run: () => Promise<ActionResult<null>>; className?: string; confirm?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className={className}
      disabled={pending}
      onClick={() => {
        if (confirm && !window.confirm(confirm)) return;
        start(async () => {
          const r = await run();
          if (r.ok) router.refresh();
          else window.alert(r.error);
        });
      }}
    >
      {pending ? "Đang lưu..." : label}
    </button>
  );
}

export function EmailToggle({
  enabled,
  run,
  label = "Nhận thêm email khi có cảnh báo (thông báo trong ứng dụng luôn bật)",
}: {
  enabled: boolean;
  run: (v: boolean) => Promise<ActionResult<null>>;
  label?: string;
}) {
  const router = useRouter();
  const [on, setOn] = useState(enabled);
  const [pending, start] = useTransition();
  return (
    <label className="row" style={{ gap: 8, alignItems: "center" }}>
      <input
        type="checkbox"
        checked={on}
        disabled={pending}
        onChange={(e) => {
          const v = e.target.checked;
          setOn(v);
          start(async () => {
            const r = await run(v);
            if (!r.ok) setOn(!v);
            else router.refresh();
          });
        }}
      />
      <span>{label}</span>
    </label>
  );
}
