"use client";
import { startTransition, useActionState } from "react";
import type { ActionResult } from "@/lib/errors";

export type FormPayload = { message?: string; warnings?: string[] } | undefined;
export type FormState = ActionResult<FormPayload> | null;
export type FormAction = (prev: FormState, fd: FormData) => Promise<FormState>;

/**
 * Form gọi Server Action. Không tự xóa dữ liệu đã nhập khi lỗi (gửi bằng onSubmit thay vì action=).
 * Hiện lỗi, thông báo thành công và cảnh báo (ví dụ người vừa quản trị vừa điều phối).
 */
export function ActionForm({
  action,
  children,
  submitLabel,
  pendingLabel = "Đang lưu...",
  submitClass = "btn btn-primary",
  className,
  confirm,
  resetOnSuccess,
}: {
  action: FormAction;
  children?: React.ReactNode;
  submitLabel?: string;
  pendingLabel?: string;
  submitClass?: string;
  className?: string;
  confirm?: string;
  resetOnSuccess?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        if (confirm && !window.confirm(confirm)) return;
        const form = e.currentTarget;
        const fd = new FormData(form);
        startTransition(() => {
          formAction(fd);
          if (resetOnSuccess) queueMicrotask(() => form.reset());
        });
      }}
      noValidate
    >
      {state && !state.ok && (
        <div className="msg msg-err" role="alert">
          {state.error}
          {state.issues && state.issues.length > 1 && (
            <ul>
              {state.issues.slice(1).map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {state?.ok && state.data?.message && (
        <div className="msg msg-ok" role="status">
          {state.data.message}
        </div>
      )}
      {state?.ok &&
        state.data?.warnings?.map((w) => (
          <div key={w} className="msg msg-warn" role="status">
            {w}
          </div>
        ))}
      {children}
      {submitLabel && (
        <div className="row" style={{ marginTop: 12 }}>
          <button type="submit" className={submitClass} disabled={pending}>
            {pending ? pendingLabel : submitLabel}
          </button>
        </div>
      )}
    </form>
  );
}
