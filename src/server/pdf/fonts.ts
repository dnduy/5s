import path from "node:path";
import { Font } from "@react-pdf/renderer";

const FONT_DIR = path.join(process.cwd(), "assets", "fonts");
let registered = false;

/** Đăng ký font Be Vietnam Pro (đủ dấu tiếng Việt) một lần cho react-pdf. */
export function registerFonts() {
  if (registered) return;
  Font.register({
    family: "BeVietnamPro",
    fonts: [
      { src: path.join(FONT_DIR, "BeVietnamPro-Regular.ttf") },
      { src: path.join(FONT_DIR, "BeVietnamPro-Bold.ttf"), fontWeight: "bold" },
    ],
  });
  // Không ngắt âm tiết tiếng Việt.
  Font.registerHyphenationCallback((w) => [w]);
  registered = true;
}
