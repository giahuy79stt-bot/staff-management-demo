// Tạo biểu tượng ứng dụng (PNG) cho màn hình chính iPhone/Android. Chạy lại khi muốn đổi màu:
//   node scripts/tao-icon.mjs
// Không cần thư viện ngoài: vẽ bằng điểm ảnh rồi nén PNG bằng zlib có sẵn của Node.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";

const BG = [91, 61, 245]; // màu chính #5b3df5
const FG = [255, 255, 255];
const ACCENT = [255, 196, 61]; // vàng nhấn

/** Hình lịch: khung trắng bo góc, thanh tiêu đề, 2 khoen, lưới ô ngày, một ô vàng. Tọa độ theo tỉ lệ 0..1. */
function shade(x, y, maskable) {
  // Biểu tượng "maskable" (Android) cần lề an toàn rộng hơn vì bị cắt thành hình tròn.
  const s = maskable ? 0.62 : 0.74;
  const u = (x - 0.5) / s + 0.5;
  const v = (y - 0.5) / s + 0.5;
  const inRound = (x0, y0, x1, y1, r) => {
    if (u < x0 || u > x1 || v < y0 || v > y1) return false;
    const cx = Math.min(Math.max(u, x0 + r), x1 - r);
    const cy = Math.min(Math.max(v, y0 + r), y1 - r);
    return (u - cx) ** 2 + (v - cy) ** 2 <= r * r;
  };
  // khoen treo lịch
  if (inRound(0.25, 0.0, 0.33, 0.2, 0.04) || inRound(0.67, 0.0, 0.75, 0.2, 0.04)) return FG;
  if (!inRound(0.05, 0.08, 0.95, 0.95, 0.12)) return null;
  if (v < 0.3) return FG; // thanh tiêu đề
  if (v < 0.36) return BG; // khe giữa tiêu đề và thân
  // lưới 3 x 3 ô ngày
  const cols = [0.15, 0.4, 0.65], rows = [0.42, 0.6, 0.78], w = 0.2, h = 0.13;
  for (const [ri, ry] of rows.entries()) for (const [ci, cx] of cols.entries()) {
    if (inRound(cx, ry, cx + w, ry + h, 0.03)) return ri === 1 && ci === 1 ? ACCENT : FG;
  }
  return BG;
}

function render(size, { maskable = false, rounded = false } = {}) {
  const N = 4; // lấy mẫu 4x4 để viền mịn
  const px = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < N; sy++) for (let sx = 0; sx < N; sx++) {
      const fx = (x + (sx + 0.5) / N) / size, fy = (y + (sy + 0.5) / N) / size;
      // nền: vuông kín (iOS tự bo góc) hoặc bo góc cho favicon
      if (rounded) {
        const rr = 0.22, cx = Math.min(Math.max(fx, rr), 1 - rr), cy = Math.min(Math.max(fy, rr), 1 - rr);
        if ((fx - cx) ** 2 + (fy - cy) ** 2 > rr * rr) continue;
      }
      const c = shade(fx, fy, maskable) ?? BG;
      r += c[0]; g += c[1]; b += c[2]; a += 255;
    }
    const n = N * N, i = (y * size + x) * 4;
    px[i] = r / Math.max(1, a / 255); px[i + 1] = g / Math.max(1, a / 255); px[i + 2] = b / Math.max(1, a / 255); px[i + 3] = a / n;
  }
  return png(size, px);
}

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (const byte of buf) {
    c = (crc ^ byte) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

mkdirSync("public/icons", { recursive: true });
writeFileSync("public/icons/icon-192.png", render(192));
writeFileSync("public/icons/icon-512.png", render(512));
writeFileSync("public/icons/maskable-512.png", render(512, { maskable: true }));
writeFileSync("public/icons/apple-touch-icon.png", render(180));
writeFileSync("public/icons/icon-32.png", render(32, { rounded: true }));
console.log("Đã tạo biểu tượng trong public/icons");
