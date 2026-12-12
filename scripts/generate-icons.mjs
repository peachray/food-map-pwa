// 零相依性 PNG 圖示產生器：確保 iOS Safari 與 Android Chrome PWA 安裝橫幅皆能正常識別 PNG 圖示
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ICONS_DIR = path.resolve(__dirname, "../public/icons");

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function generatePng(size) {
  const raw = Buffer.alloc(size * (1 + size * 4));
  const cx = size / 2;
  const cy = size * 0.44;
  const rPin = size * 0.28;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      // 珊瑚橘漸層背景 (#ea580c -> #f97316)
      const t = (x + y) / (2 * size);
      let r = Math.round(234 + (249 - 234) * t);
      let g = Math.round(88 + (115 - 88) * t);
      let b = Math.round(12 + (22 - 12) * t);
      let a = 255;

      // 繪製地圖大頭針與美食中心圓點
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);
      const inTip =
        y > cy &&
        y < size * 0.84 &&
        Math.abs(dx) < (size * 0.84 - y) * 0.58;

      if (dist <= rPin || inTip) {
        r = 255;
        g = 255;
        b = 255;
      }
      if (dist <= rPin * 0.48) {
        r = 234;
        g = 88;
        b = 12;
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = a;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", compressed),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function main() {
  fs.mkdirSync(ICONS_DIR, { recursive: true });
  const specs = [
    { name: "icon-192.png", size: 192 },
    { name: "icon-512.png", size: 512 },
    { name: "apple-touch-icon.png", size: 180 },
  ];
  for (const spec of specs) {
    const out = path.join(ICONS_DIR, spec.name);
    if (!fs.existsSync(out)) {
      fs.writeFileSync(out, generatePng(spec.size));
    }
  }
  console.log("[generate-icons] PWA PNG 圖示就緒");
}

main();
