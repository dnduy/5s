export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Lấy một giá trị chuỗi từ searchParams (bỏ khoảng trắng; rỗng → undefined). */
export function sp(params: Record<string, string | string[] | undefined>, key: string): string | undefined {
  const v = params[key];
  const s = Array.isArray(v) ? v[0] : v;
  const t = s?.trim();
  return t ? t : undefined;
}
