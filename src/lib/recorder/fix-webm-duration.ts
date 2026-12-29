/**
 * Pure TypeScript WebM EBML duration header patcher.
 * Chrome/Android MediaRecorder omits the Duration element (0x4489) in WebM files,
 * causing players to display "0:00" or "Infinity" and blocking seeking.
 * This safely injects or updates Duration (float64 ms) inside Segment -> Info.
 */

function readVint(bytes: Uint8Array, offset: number): { value: number; length: number } | null {
  if (offset >= bytes.length) return null;
  const first = bytes[offset];
  let mask = 0x80;
  let length = 1;
  while (length <= 8 && (first & mask) === 0) {
    mask >>= 1;
    length += 1;
  }
  if (length > 8 || offset + length > bytes.length) return null;
  let value = first & (mask - 1);
  for (let i = 1; i < length; i++) {
    value = value * 256 + bytes[offset + i];
  }
  return { value, length };
}

function readElementId(bytes: Uint8Array, offset: number): { id: number; length: number } | null {
  if (offset >= bytes.length) return null;
  const first = bytes[offset];
  let mask = 0x80;
  let length = 1;
  while (length <= 4 && (first & mask) === 0) {
    mask >>= 1;
    length += 1;
  }
  if (length > 4 || offset + length > bytes.length) return null;
  let id = first;
  for (let i = 1; i < length; i++) {
    id = id * 256 + bytes[offset + i];
  }
  return { id, length };
}

function encodeFloat64BE(value: number): Uint8Array {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setFloat64(0, value, false);
  return new Uint8Array(buf);
}

const ID_SEGMENT = 0x18538067;
const ID_INFO = 0x1549a966;
const ID_TIMECODE_SCALE = 0x2ad7b1;
const ID_DURATION = 0x4489;

export async function fixWebmDuration(blob: Blob, durationMs: number): Promise<Blob> {
  try {
    if (!blob.type.toLowerCase().includes("webm") || !Number.isFinite(durationMs) || durationMs <= 0) {
      return blob;
    }

    // Only parse the header chunk (first 128 KB is more than enough for EBML Segment->Info)
    const headerSliceLen = Math.min(blob.size, 128 * 1024);
    const headerBytes = new Uint8Array(await blob.slice(0, headerSliceLen).arrayBuffer());

    // Locate Segment (0x18538067)
    let pos = 0;
    const ebmlId = readElementId(headerBytes, pos);
    if (!ebmlId || ebmlId.id !== 0x1a45dfa3) return blob;
    pos += ebmlId.length;
    const ebmlSize = readVint(headerBytes, pos);
    if (!ebmlSize) return blob;
    pos += ebmlSize.length + ebmlSize.value;

    const segId = readElementId(headerBytes, pos);
    if (!segId || segId.id !== ID_SEGMENT) return blob;
    const segSizePos = pos + segId.length;
    const segSize = readVint(headerBytes, segSizePos);
    if (!segSize) return blob;
    const segDataStart = segSizePos + segSize.length;

    // Locate Info (0x1549a966) inside Segment header
    let infoPos = segDataStart;
    let infoSizePos = -1;
    let infoDataStart = -1;
    let infoSizeLen = 0;
    let infoSizeVal = 0;

    while (infoPos < headerBytes.length - 8) {
      const elId = readElementId(headerBytes, infoPos);
      if (!elId) break;
      const elSize = readVint(headerBytes, infoPos + elId.length);
      if (!elSize) break;
      const dataStart = infoPos + elId.length + elSize.length;
      if (elId.id === ID_INFO) {
        infoSizePos = infoPos + elId.length;
        infoSizeLen = elSize.length;
        infoSizeVal = elSize.value;
        infoDataStart = dataStart;
        break;
      }
      if (dataStart + elSize.value <= infoPos) break;
      infoPos = dataStart + elSize.value;
    }

    if (infoDataStart < 0 || infoDataStart + infoSizeVal > headerBytes.length) {
      return blob;
    }

    const infoEnd = infoDataStart + infoSizeVal;
    let scan = infoDataStart;
    let timecodeScale = 1_000_000; // default 1ms per tick
    let existingDurationDataStart = -1;
    let existingDurationLen = 0;

    while (scan < infoEnd) {
      const subId = readElementId(headerBytes, scan);
      if (!subId) break;
      const subSize = readVint(headerBytes, scan + subId.length);
      if (!subSize) break;
      const dataStart = scan + subId.length + subSize.length;
      const dataEnd = dataStart + subSize.value;
      if (dataEnd > infoEnd) break;

      if (subId.id === ID_TIMECODE_SCALE) {
        let scaleVal = 0;
        for (let i = dataStart; i < dataEnd; i++) {
          scaleVal = scaleVal * 256 + headerBytes[i];
        }
        if (scaleVal > 0) timecodeScale = scaleVal;
      } else if (subId.id === ID_DURATION) {
        existingDurationDataStart = dataStart;
        existingDurationLen = subSize.value;
      }
      scan = dataEnd;
    }

    const scaledDuration = (durationMs * 1_000_000) / timecodeScale;

    // Case 1: Duration element already exists (4-byte float32 or 8-byte float64) -> patch in place
    if (existingDurationDataStart >= 0 && (existingDurationLen === 4 || existingDurationLen === 8)) {
      const fullCopy = new Uint8Array(headerBytes);
      const dv = new DataView(fullCopy.buffer);
      if (existingDurationLen === 8) {
        dv.setFloat64(existingDurationDataStart, scaledDuration, false);
      } else {
        dv.setFloat32(existingDurationDataStart, scaledDuration, false);
      }
      return new Blob([fullCopy, blob.slice(headerSliceLen)], { type: "video/webm" });
    }

    // Case 2: No Duration element -> insert [0x44, 0x89, 0x88, ...float64] at end of Info
    // Only safe when Info size is encoded in <= 8 bytes with finite room
    const durationEl = new Uint8Array(11);
    durationEl[0] = 0x44;
    durationEl[1] = 0x89;
    durationEl[2] = 0x88; // VINT length = 8
    durationEl.set(encodeFloat64BE(scaledDuration), 3);

    const newInfoSize = infoSizeVal + durationEl.length;
    const maxRepresentable = Math.pow(2, 7 * infoSizeLen) - 2;
    if (newInfoSize > maxRepresentable) {
      return blob;
    }

    // Re-encode Info VINT size with same byte length
    const newInfoSizeBytes = new Uint8Array(infoSizeLen);
    let tmp = newInfoSize;
    for (let i = infoSizeLen - 1; i >= 0; i--) {
      newInfoSizeBytes[i] = tmp & 0xff;
      tmp = Math.floor(tmp / 256);
    }
    newInfoSizeBytes[0] |= 1 << (8 - infoSizeLen);

    const beforeInfoSize = headerBytes.slice(0, infoSizePos);
    const infoBody = headerBytes.slice(infoDataStart, infoEnd);
    const afterInfo = headerBytes.slice(infoEnd);

    return new Blob(
      [beforeInfoSize, newInfoSizeBytes, infoBody, durationEl, afterInfo, blob.slice(headerSliceLen)],
      { type: "video/webm" }
    );
  } catch {
    return blob;
  }
}
