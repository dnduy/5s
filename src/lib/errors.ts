/** Lỗi nghiệp vụ có thông báo tiếng Việt để hiện cho người dùng. */
export class AppError extends Error {
  constructor(
    message: string,
    public readonly code: string = "app_error",
  ) {
    super(message);
    this.name = "AppError";
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Bạn không có quyền thực hiện thao tác này.") {
    super(message, "forbidden");
    this.name = "ForbiddenError";
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Không tìm thấy dữ liệu.") {
    super(message, "not_found");
    this.name = "NotFoundError";
  }
}

export class ValidationError extends AppError {
  constructor(
    message: string,
    public readonly issues: string[] = [],
  ) {
    super(message, "validation");
    this.name = "ValidationError";
  }
}

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string; issues?: string[] };
