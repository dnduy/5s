"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { changePasswordAction } from "@/server/actions/account";

export function ChangePasswordForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    start(async () => {
      const res = await changePasswordAction({
        currentPassword: fd.get("currentPassword"),
        newPassword: fd.get("newPassword"),
        confirm: fd.get("confirm"),
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.replace("/");
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit}>
      {error && (
        <p className="msg msg-err" role="alert">
          {error}
        </p>
      )}
      <div className="field">
        <label htmlFor="currentPassword">Mật khẩu hiện tại</label>
        <input id="currentPassword" name="currentPassword" type="password" className="input" autoComplete="current-password" required />
      </div>
      <div className="field">
        <label htmlFor="newPassword">Mật khẩu mới</label>
        <input id="newPassword" name="newPassword" type="password" className="input" autoComplete="new-password" required minLength={8} />
        <span className="help">Tối thiểu 8 ký tự.</span>
      </div>
      <div className="field">
        <label htmlFor="confirm">Nhập lại mật khẩu mới</label>
        <input id="confirm" name="confirm" type="password" className="input" autoComplete="new-password" required />
      </div>
      <button className="btn btn-primary" style={{ width: "100%" }} disabled={pending}>
        {pending ? "Đang lưu…" : "Đổi mật khẩu"}
      </button>
    </form>
  );
}
