import fs from "fs";
import path from "path";
import zlib from "zlib";

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function roundedRectSdf(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - hw + r;
  const dy = Math.abs(py - cy) - hh + r;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

function renderIcon(size, maskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  const scale = maskable ? 0.78 : 1.0;
  const toNorm = (v) => ((v / size) - 0.5) / scale + 0.5;
  const aa = 1.4 / 512 / scale;

  const angle = (-11.5 * Math.PI) / 180;
  const cosA = Math.cos(-angle);
  const sinA = Math.sin(-angle);
  const pivotX = 256 / 512;
  const pivotY = 176 / 512;

  const blend = (idx, r, g, b, a) => {
    if (a <= 0) return;
    const da = buf[idx + 3] / 255;
    const outA = a + da * (1 - a);
    if (outA <= 0) return;
    buf[idx] = Math.round((r * a + buf[idx] * da * (1 - a)) / outA);
    buf[idx + 1] = Math.round((g * a + buf[idx + 1] * da * (1 - a)) / outA);
    buf[idx + 2] = Math.round((b * a + buf[idx + 2] * da * (1 - a)) / outA);
    buf[idx + 3] = Math.round(outA * 255);
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;

      // Background
      if (maskable) {
        buf[idx] = 5;
        buf[idx + 1] = 5;
        buf[idx + 2] = 7;
        buf[idx + 3] = 255;
      } else {
        const bgDist = roundedRectSdf(
          (x + 0.5) / size,
          (y + 0.5) / size,
          0.5,
          0.5,
          0.495,
          0.495,
          116 / 512
        );
        const bgAlpha = Math.max(0, Math.min(1, 0.5 - bgDist * size / 1.5));
        blend(idx, 5, 5, 7, bgAlpha);
      }

      const nx = toNorm(x + 0.5);
      const ny = toNorm(y + 0.5);

      // 1. Top tilted clapperboard bar (rotated -11.5 deg around (256, 176))
      const rx = pivotX + (nx - pivotX) * cosA - (ny - pivotY) * sinA;
      const ry = pivotY + (nx - pivotX) * sinA + (ny - pivotY) * cosA;
      const clapDist = roundedRectSdf(rx, ry, 250 / 512, 150 / 512, 134 / 512, 22 / 512, 16 / 512);
      const clapAlpha = Math.max(0, Math.min(1, 0.5 - clapDist / aa));
      if (clapAlpha > 0) {
        // Diagonal dark stripes inside clapper bar (matching reference SVG polygons)
        const rxPx = rx * 512;
        const ryPx = ry * 512;
        const slopeShift = (ryPx - 116) * (22 / 68);
        const stripe1 = rxPx >= 184 - slopeShift && rxPx <= 218 - slopeShift;
        const stripe2 = rxPx >= 274 - slopeShift && rxPx <= 308 - slopeShift;
        if (stripe1 || stripe2) {
          blend(idx, 9, 9, 11, clapAlpha);
        } else {
          blend(idx, 255, 255, 255, clapAlpha);
        }
      }

      // 2. Bottom board rounded border (stroke-width 26px in 512 space)
      const boardCenterDist = roundedRectSdf(
        nx,
        ny,
        256 / 512,
        305 / 512,
        128 / 512,
        89 / 512,
        34 / 512
      );
      const strokeDist = Math.abs(boardCenterDist) - 13 / 512;
      const strokeAlpha = Math.max(0, Math.min(1, 0.5 - strokeDist / aa));
      blend(idx, 255, 255, 255, strokeAlpha);

      // 3. Script line 1 (White)
      const l1 = roundedRectSdf(nx, ny, 255 / 512, 268 / 512, 83 / 512, 10 / 512, 10 / 512);
      blend(idx, 255, 255, 255, Math.max(0, Math.min(1, 0.5 - l1 / aa)));

      // 4. Script line 2 (White)
      const l2 = roundedRectSdf(nx, ny, 244 / 512, 305 / 512, 72 / 512, 10 / 512, 10 / 512);
      blend(idx, 255, 255, 255, Math.max(0, Math.min(1, 0.5 - l2 / aa)));

      // 5. Script line 3 (Violet accent #7C3AED)
      const l3 = roundedRectSdf(nx, ny, 231 / 512, 342 / 512, 59 / 512, 10 / 512, 10 / 512);
      blend(idx, 124, 58, 237, Math.max(0, Math.min(1, 0.5 - l3 / aa)));
    }
  }

  return encodePng(size, size, buf);
}

const outDir = path.join(process.cwd(), "public", "icons");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "icon-192.png"), renderIcon(192, false));
fs.writeFileSync(path.join(outDir, "icon-512.png"), renderIcon(512, false));
fs.writeFileSync(path.join(outDir, "icon-maskable-512.png"), renderIcon(512, true));
fs.writeFileSync(path.join(outDir, "apple-touch-icon.png"), renderIcon(180, true));
console.log("Generated updated PromptFlow clapperboard PWA icons in", outDir);
