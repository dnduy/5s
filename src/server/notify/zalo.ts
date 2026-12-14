import type { NotificationPayload } from "./notify";

/** Kênh Zalo (BR-31): chỉ là interface, mặc định tắt. Khi có OA Zalo thì thêm lớp hiện thực. */
export interface ZaloNotifier {
  readonly enabled: boolean;
  send(userId: string, payload: NotificationPayload): Promise<void>;
}

export class NullZaloNotifier implements ZaloNotifier {
  readonly enabled = false;
  async send(): Promise<void> {}
}

let current: ZaloNotifier = new NullZaloNotifier();
export function getZaloNotifier(): ZaloNotifier {
  return current;
}
/** Dùng cho test hoặc khi bổ sung kênh Zalo. */
export function setZaloNotifier(n: ZaloNotifier) {
  current = n;
}
