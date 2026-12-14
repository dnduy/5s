import "./_env";
import { randomBytes } from "node:crypto";
import { db } from "../src/server/db";
import { createUserWithPassword } from "../src/server/services/user-accounts";
import { grantRoleByCode } from "../src/server/services/admin-bootstrap";

// pnpm tsx scripts/create-admin.ts --email=admin@truong.edu.vn --name="Quản trị" [--password=...]
function arg(name: string): string | undefined {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit?.slice(name.length + 3);
}

async function main() {
  const email = arg("email");
  if (!email) throw new Error("Thiếu --email=...");
  const name = arg("name") ?? "Quản trị hệ thống";
  const password = arg("password") ?? randomBytes(9).toString("base64url");
  const res = await createUserWithPassword(db, { email, name, password, mustChangePassword: true });
  await grantRoleByCode(db, res.id, "admin");
  if (!res.created) {
    console.log(`Tài khoản ${email} đã tồn tại; đã bảo đảm có vai trò quản trị.`);
    return;
  }
  console.log(`Đã tạo quản trị ${email}. Mật khẩu tạm: ${password} (bắt buộc đổi ở lần đăng nhập đầu).`);
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
