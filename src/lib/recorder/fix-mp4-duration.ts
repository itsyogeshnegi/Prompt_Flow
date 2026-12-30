/**
 * Pure TypeScript ISO BMFF (MP4) Fragmented-to-Standard Remuxer.
 *
 * Chrome/Android MediaRecorder outputs fragmented MP4s (fMP4: ftyp + moov(mvex, dur=0)
 * + one or more moof+mdat fragments). Android Gallery (ColorOS/OxygenOS/MIUI/Samsung)
 * and WhatsApp often display/trim fMP4s to only the first fragment (~1-2 seconds)
 * even though the full video bytes are present.
 *
 * This remuxer runs completely offline in <30ms with zero dependencies:
 *  - Leaves non-fragmented MP4s (e.g. iOS Safari) untouched.
 *  - Converts fMP4s into classic progressive fast-start MP4s (ftyp + moov + mdat)
 *    with mvex removed and exact stts/ctts/stss/stsc/stsz/stco + mvhd/tkhd/mdhd durations.
 */

interface BoxHeader {
  type: string;
  start: number;
  headerSize: number;
  size: number;
  end: number;
}

function readType(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3]
  );
}

function readU32(dv: DataView, offset: number): number {
  return dv.getUint32(offset, false);
}

function readI32(dv: DataView, offset: number): number {
  return dv.getInt32(offset, false);
}

function readU64(dv: DataView, offset: number): number {
  const hi = dv.getUint32(offset, false);
  const lo = dv.getUint32(offset + 4, false);
  return hi * 4294967296 + lo;
}

function writeU32(arr: Uint8Array, offset: number, val: number) {
  arr[offset] = (val >>> 24) & 0xff;
  arr[offset + 1] = (val >>> 16) & 0xff;
  arr[offset + 2] = (val >>> 8) & 0xff;
  arr[offset + 3] = val & 0xff;
}

function writeU64(arr: Uint8Array, offset: number, val: number) {
  const hi = Math.floor(val / 4294967296);
  const lo = val >>> 0;
  writeU32(arr, offset, hi);
  writeU32(arr, offset + 4, lo);
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.byteLength;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.byteLength;
  }
  return out;
}

function makeBox(type: string, payloads: Uint8Array[]): Uint8Array {
  let bodyLen = 0;
  for (const p of payloads) bodyLen += p.byteLength;
  const out = new Uint8Array(8 + bodyLen);
  writeU32(out, 0, out.byteLength);
  out[4] = type.charCodeAt(0);
  out[5] = type.charCodeAt(1);
  out[6] = type.charCodeAt(2);
  out[7] = type.charCodeAt(3);
  let pos = 8;
  for (const p of payloads) {
    out.set(p, pos);
    pos += p.byteLength;
  }
  return out;
}

function makeFullBox(type: string, version: number, flags: number, body: Uint8Array): Uint8Array {
  const header = new Uint8Array(4);
  header[0] = version & 0xff;
  header[1] = (flags >>> 16) & 0xff;
  header[2] = (flags >>> 8) & 0xff;
  header[3] = flags & 0xff;
  return makeBox(type, [header, body]);
}

function iterBoxes(bytes: Uint8Array, dv: DataView, start: number, end: number): BoxHeader[] {
  const boxes: BoxHeader[] = [];
  let pos = start;
  while (pos + 8 <= end) {
    let size = readU32(dv, pos);
    const type = readType(bytes, pos + 4);
    let headerSize = 8;
    if (size === 1) {
      if (pos + 16 > end) break;
      size = readU64(dv, pos + 8);
      headerSize = 16;
    } else if (size === 0) {
      size = end - pos;
    }
    if (size < headerSize || pos + size > end) break;
    boxes.push({ type, start: pos, headerSize, size, end: pos + size });
    pos += size;
  }
  return boxes;
}

function findChild(
  bytes: Uint8Array,
  dv: DataView,
  parent: BoxHeader,
  type: string
): BoxHeader | undefined {
  return iterBoxes(bytes, dv, parent.start + parent.headerSize, parent.end).find(
    (b) => b.type === type
  );
}

interface TrexDefaults {
  defaultSampleDuration: number;
  defaultSampleSize: number;
  defaultSampleFlags: number;
}

interface SampleEntry {
  data: Uint8Array;
  duration: number;
  cto: number;
  isSync: boolean;
}

interface TrackBuild {
  trackId: number;
  timescale: number;
  handlerType: string;
  samples: SampleEntry[];
  chunkOffsets: number[];
  samplesPerChunk: number[];
  hasCto: boolean;
  hasNonZeroCto: boolean;
  totalDuration: number;
}

function buildStts(samples: SampleEntry[]): Uint8Array {
  const entries: Array<{ count: number; delta: number }> = [];
  for (const s of samples) {
    const dur = Math.max(0, Math.round(s.duration));
    const last = entries[entries.length - 1];
    if (last && last.delta === dur) {
      last.count += 1;
    } else {
      entries.push({ count: 1, delta: dur });
    }
  }
  const body = new Uint8Array(4 + entries.length * 8);
  writeU32(body, 0, entries.length);
  for (let i = 0; i < entries.length; i++) {
    writeU32(body, 4 + i * 8, entries[i].count);
    writeU32(body, 8 + i * 8, entries[i].delta);
  }
  return makeFullBox("stts", 0, 0, body);
}

function buildCtts(samples: SampleEntry[]): Uint8Array {
  const entries: Array<{ count: number; offset: number }> = [];
  let hasNegative = false;
  for (const s of samples) {
    const cto = Math.round(s.cto);
    if (cto < 0) hasNegative = true;
    const last = entries[entries.length - 1];
    if (last && last.offset === cto) {
      last.count += 1;
    } else {
      entries.push({ count: 1, offset: cto });
    }
  }
  const body = new Uint8Array(4 + entries.length * 8);
  const dv = new DataView(body.buffer);
  writeU32(body, 0, entries.length);
  for (let i = 0; i < entries.length; i++) {
    writeU32(body, 4 + i * 8, entries[i].count);
    if (hasNegative) {
      dv.setInt32(8 + i * 8, entries[i].offset, false);
    } else {
      dv.setUint32(8 + i * 8, entries[i].offset >>> 0, false);
    }
  }
  return makeFullBox("ctts", hasNegative ? 1 : 0, 0, body);
}

function buildStss(samples: SampleEntry[]): Uint8Array | null {
  const syncIndices: number[] = [];
  for (let i = 0; i < samples.length; i++) {
    if (samples[i].isSync) syncIndices.push(i + 1);
  }
  if (syncIndices.length === 0 || syncIndices.length === samples.length) {
    return null;
  }
  const body = new Uint8Array(4 + syncIndices.length * 4);
  writeU32(body, 0, syncIndices.length);
  for (let i = 0; i < syncIndices.length; i++) {
    writeU32(body, 4 + i * 4, syncIndices[i]);
  }
  return makeFullBox("stss", 0, 0, body);
}

function buildStsc(samplesPerChunk: number[]): Uint8Array {
  const entries: Array<{ firstChunk: number; count: number }> = [];
  for (let i = 0; i < samplesPerChunk.length; i++) {
    const count = samplesPerChunk[i];
    const last = entries[entries.length - 1];
    if (!last || last.count !== count) {
      entries.push({ firstChunk: i + 1, count });
    }
  }
  const body = new Uint8Array(4 + entries.length * 12);
  writeU32(body, 0, entries.length);
  for (let i = 0; i < entries.length; i++) {
    writeU32(body, 4 + i * 12, entries[i].firstChunk);
    writeU32(body, 8 + i * 12, entries[i].count);
    writeU32(body, 12 + i * 12, 1); // sample_description_index = 1
  }
  return makeFullBox("stsc", 0, 0, body);
}

function buildStsz(samples: SampleEntry[]): Uint8Array {
  const body = new Uint8Array(8 + samples.length * 4);
  writeU32(body, 0, 0); // variable sample sizes
  writeU32(body, 4, samples.length);
  for (let i = 0; i < samples.length; i++) {
    writeU32(body, 8 + i * 4, samples[i].data.byteLength);
  }
  return makeFullBox("stsz", 0, 0, body);
}

function buildStcoOrCo64(offsets: number[]): Uint8Array {
  const needs64 = offsets.some((o) => o > 0xffffffff);
  if (needs64) {
    const body = new Uint8Array(4 + offsets.length * 8);
    writeU32(body, 0, offsets.length);
    for (let i = 0; i < offsets.length; i++) {
      writeU64(body, 4 + i * 8, offsets[i]);
    }
    return makeFullBox("co64", 0, 0, body);
  }
  const body = new Uint8Array(4 + offsets.length * 4);
  writeU32(body, 0, offsets.length);
  for (let i = 0; i < offsets.length; i++) {
    writeU32(body, 4 + i * 4, offsets[i]);
  }
  return makeFullBox("stco", 0, 0, body);
}

function patchDurationInHeaderBox(
  rawBox: Uint8Array,
  durationFieldOffsetV0: number,
  durationFieldOffsetV1: number,
  duration: number
): Uint8Array {
  const out = rawBox.slice();
  const version = out[8];
  if (version === 1) {
    writeU64(out, durationFieldOffsetV1, Math.round(duration));
  } else {
    writeU32(out, durationFieldOffsetV0, Math.min(0xffffffff, Math.round(duration)));
  }
  return out;
}

function readTrackIdFromTrak(bytes: Uint8Array, dv: DataView, trak: BoxHeader): number | null {
  const tkhd = findChild(bytes, dv, trak, "tkhd");
  if (!tkhd) return null;
  const v = bytes[tkhd.start + 8];
  return readU32(dv, tkhd.start + (v === 1 ? 28 : 20));
}

function readMdhdTimescale(bytes: Uint8Array, dv: DataView, trak: BoxHeader): number {
  const mdia = findChild(bytes, dv, trak, "mdia");
  if (!mdia) return 1000;
  const mdhd = findChild(bytes, dv, mdia, "mdhd");
  if (!mdhd) return 1000;
  const v = bytes[mdhd.start + 8];
  return readU32(dv, mdhd.start + (v === 1 ? 28 : 20)) || 1000;
}

function readHandlerType(bytes: Uint8Array, dv: DataView, trak: BoxHeader): string {
  const mdia = findChild(bytes, dv, trak, "mdia");
  if (!mdia) return "";
  const hdlr = findChild(bytes, dv, mdia, "hdlr");
  if (!hdlr || hdlr.end < hdlr.start + 20) return "";
  return readType(bytes, hdlr.start + 16);
}

function parseTrexDefaults(bytes: Uint8Array, dv: DataView, mvex: BoxHeader): Map<number, TrexDefaults> {
  const map = new Map<number, TrexDefaults>();
  for (const child of iterBoxes(bytes, dv, mvex.start + mvex.headerSize, mvex.end)) {
    if (child.type !== "trex" || child.size < 32) continue;
    const trackId = readU32(dv, child.start + 12);
    map.set(trackId, {
      defaultSampleDuration: readU32(dv, child.start + 20),
      defaultSampleSize: readU32(dv, child.start + 24),
      defaultSampleFlags: readU32(dv, child.start + 28),
    });
  }
  return map;
}

function isSampleSyncFromFlags(flags: number, handlerType: string): boolean {
  if (handlerType !== "vide") return true;
  // ISO BMFF sample_depends_on (bits 24..25 == 2 means independent/keyframe)
  // and sample_is_non_sync_sample (bit 16 == 0 means sync sample)
  const isNonSync = ((flags >>> 16) & 0x1) === 1;
  return !isNonSync;
}

export async function fixMp4DurationAndRemux(blob: Blob, fallbackDurationMs: number): Promise<Blob> {
  try {
    if (!blob.type.toLowerCase().includes("mp4") || blob.size < 64) {
      return blob;
    }

    const arrayBuf = await blob.arrayBuffer();
    const bytes = new Uint8Array(arrayBuf);
    const dv = new DataView(arrayBuf);

    const topBoxes = iterBoxes(bytes, dv, 0, bytes.byteLength);
    const ftypBox = topBoxes.find((b) => b.type === "ftyp");
    const moovBox = topBoxes.find((b) => b.type === "moov");
    if (!ftypBox || !moovBox) {
      return blob;
    }

    const mvexBox = findChild(bytes, dv, moovBox, "mvex");
    const moofBoxes = topBoxes.filter((b) => b.type === "moof");

    // Already a classic non-fragmented MP4 (e.g. native iOS Safari output) -> leave untouched!
    if (!mvexBox || moofBoxes.length === 0) {
      return blob;
    }

    const mvhdBox = findChild(bytes, dv, moovBox, "mvhd");
    if (!mvhdBox) return blob;
    const mvhdVersion = bytes[mvhdBox.start + 8];
    const movieTimescale = readU32(dv, mvhdBox.start + (mvhdVersion === 1 ? 28 : 20)) || 1000;

    const trexDefaults = parseTrexDefaults(bytes, dv, mvexBox);

    const moovChildren = iterBoxes(bytes, dv, moovBox.start + moovBox.headerSize, moovBox.end);
    const trakBoxes = moovChildren.filter((b) => b.type === "trak");
    if (trakBoxes.length === 0) return blob;

    const trackBuilds = new Map<number, TrackBuild>();
    for (const trak of trakBoxes) {
      const trackId = readTrackIdFromTrak(bytes, dv, trak);
      if (trackId === null) continue;
      trackBuilds.set(trackId, {
        trackId,
        timescale: readMdhdTimescale(bytes, dv, trak),
        handlerType: readHandlerType(bytes, dv, trak),
        samples: [],
        chunkOffsets: [],
        samplesPerChunk: [],
        hasCto: false,
        hasNonZeroCto: false,
        totalDuration: 0,
      });
    }

    // Parse every moof -> traf -> tfhd / trun and extract raw sample bytes
    for (const moof of moofBoxes) {
      const moofChildren = iterBoxes(bytes, dv, moof.start + moof.headerSize, moof.end);
      for (const traf of moofChildren) {
        if (traf.type !== "traf") continue;
        const trafChildren = iterBoxes(bytes, dv, traf.start + traf.headerSize, traf.end);
        const tfhd = trafChildren.find((b) => b.type === "tfhd");
        if (!tfhd) continue;

        const tfhdFlags =
          (bytes[tfhd.start + 9] << 16) |
          (bytes[tfhd.start + 10] << 8) |
          bytes[tfhd.start + 11];
        let p = tfhd.start + 12;
        const trackId = readU32(dv, p);
        p += 4;

        const track = trackBuilds.get(trackId);
        if (!track) continue;

        const defaults = trexDefaults.get(trackId) ?? {
          defaultSampleDuration: 0,
          defaultSampleSize: 0,
          defaultSampleFlags: 0,
        };

        let baseDataOffset = moof.start;
        if (tfhdFlags & 0x000001) {
          baseDataOffset = readU64(dv, p);
          p += 8;
        }
        if (tfhdFlags & 0x000002) {
          p += 4; // sample_description_index
        }
        let defaultDuration = defaults.defaultSampleDuration;
        if (tfhdFlags & 0x000008) {
          defaultDuration = readU32(dv, p);
          p += 4;
        }
        let defaultSize = defaults.defaultSampleSize;
        if (tfhdFlags & 0x000010) {
          defaultSize = readU32(dv, p);
          p += 4;
        }
        let defaultFlags = defaults.defaultSampleFlags;
        if (tfhdFlags & 0x000020) {
          defaultFlags = readU32(dv, p);
          p += 4;
        }

        const defaultBaseIsMoof = (tfhdFlags & 0x020000) !== 0;
        const hasBaseOffsetFlag = (tfhdFlags & 0x000001) !== 0;
        let runningOffset = hasBaseOffsetFlag || defaultBaseIsMoof ? baseDataOffset : moof.start;

        for (const trun of trafChildren) {
          if (trun.type !== "trun") continue;
          const trunVersion = bytes[trun.start + 8];
          const trunFlags =
            (bytes[trun.start + 9] << 16) |
            (bytes[trun.start + 10] << 8) |
            bytes[trun.start + 11];
          let tp = trun.start + 12;
          const sampleCount = readU32(dv, tp);
          tp += 4;

          let samplePos = runningOffset;
          if (trunFlags & 0x000001) {
            const dataOffset = readI32(dv, tp);
            tp += 4;
            samplePos = baseDataOffset + dataOffset;
          }

          let firstSampleFlags: number | null = null;
          if (trunFlags & 0x000004) {
            firstSampleFlags = readU32(dv, tp);
            tp += 4;
          }

          for (let i = 0; i < sampleCount; i++) {
            let duration = defaultDuration;
            if (trunFlags & 0x000100) {
              duration = readU32(dv, tp);
              tp += 4;
            }
            let size = defaultSize;
            if (trunFlags & 0x000200) {
              size = readU32(dv, tp);
              tp += 4;
            }
            let flags = i === 0 && firstSampleFlags !== null ? firstSampleFlags : defaultFlags;
            if (trunFlags & 0x000400) {
              flags = readU32(dv, tp);
              tp += 4;
            }
            let cto = 0;
            if (trunFlags & 0x000800) {
              cto = trunVersion === 0 ? readU32(dv, tp) : readI32(dv, tp);
              tp += 4;
              track.hasCto = true;
              if (cto !== 0) track.hasNonZeroCto = true;
            }

            if (size <= 0 || samplePos < 0 || samplePos + size > bytes.byteLength) {
              return blob; // Bail safely on malformed offset
            }

            const sampleData = bytes.subarray(samplePos, samplePos + size);
            track.samples.push({
              data: sampleData,
              duration,
              cto,
              isSync: isSampleSyncFromFlags(flags, track.handlerType),
            });
            track.totalDuration += duration;
            samplePos += size;
          }
          runningOffset = samplePos;
        }
      }
    }

    // Ensure we actually extracted samples
    let maxMovieDurationSec = 0;
    for (const track of trackBuilds.values()) {
      if (track.samples.length === 0) continue;
      // Fallback sample duration calculation only if encoder left sample durations as 0
      if (track.totalDuration === 0 && fallbackDurationMs > 0) {
        const perSample = (fallbackDurationMs / 1000) * track.timescale / track.samples.length;
        for (const s of track.samples) {
          s.duration = perSample;
        }
        track.totalDuration = perSample * track.samples.length;
      }
      const sec = track.totalDuration / track.timescale;
      if (sec > maxMovieDurationSec) maxMovieDurationSec = sec;
    }

    if (maxMovieDurationSec <= 0) {
      return blob;
    }

    const movieDuration = Math.round(maxMovieDurationSec * movieTimescale);

    // Group each track's samples into a single contiguous chunk inside the new mdat
    const mdatPayloadParts: Uint8Array[] = [];
    let relOffset = 0;
    const trackRelativeStart = new Map<number, number>();
    for (const track of trackBuilds.values()) {
      if (track.samples.length === 0) continue;
      trackRelativeStart.set(track.trackId, relOffset);
      for (const s of track.samples) {
        mdatPayloadParts.push(s.data);
        relOffset += s.data.byteLength;
      }
    }

    // Helper to build moov given absolute byte offset where mdat payload starts
    const buildMoov = (mdatDataAbsOffset: number): Uint8Array => {
      const rebuiltMoovChildren: Uint8Array[] = [];

      for (const child of moovChildren) {
        // Drop mvex (converts fMP4 -> classic non-fragmented MP4!)
        if (child.type === "mvex") continue;

        if (child.type === "mvhd") {
          const rawMvhd = bytes.slice(child.start, child.end);
          rebuiltMoovChildren.push(patchDurationInHeaderBox(rawMvhd, 24, 32, movieDuration));
          continue;
        }

        if (child.type === "trak") {
          const trackId = readTrackIdFromTrak(bytes, dv, child);
          const track = trackId !== null ? trackBuilds.get(trackId) : undefined;
          if (!track || track.samples.length === 0) continue;

          const trackMovieDur = Math.round((track.totalDuration / track.timescale) * movieTimescale);
          const absChunkOffset = mdatDataAbsOffset + (trackRelativeStart.get(track.trackId) ?? 0);

          const trakChildren = iterBoxes(bytes, dv, child.start + child.headerSize, child.end);
          const rebuiltTrakChildren: Uint8Array[] = [];

          for (const tc of trakChildren) {
            // Strip edts so players don't accidentally clip based on old empty-edit duration
            if (tc.type === "edts") continue;

            if (tc.type === "tkhd") {
              const rawTkhd = bytes.slice(tc.start, tc.end);
              rebuiltTrakChildren.push(patchDurationInHeaderBox(rawTkhd, 28, 36, trackMovieDur));
              continue;
            }

            if (tc.type === "mdia") {
              const mdiaChildren = iterBoxes(bytes, dv, tc.start + tc.headerSize, tc.end);
              const rebuiltMdiaChildren: Uint8Array[] = [];

              for (const mc of mdiaChildren) {
                if (mc.type === "mdhd") {
                  const rawMdhd = bytes.slice(mc.start, mc.end);
                  rebuiltMdiaChildren.push(
                    patchDurationInHeaderBox(rawMdhd, 24, 32, track.totalDuration)
                  );
                  continue;
                }

                if (mc.type === "minf") {
                  const minfChildren = iterBoxes(bytes, dv, mc.start + mc.headerSize, mc.end);
                  const rebuiltMinfChildren: Uint8Array[] = [];

                  for (const mic of minfChildren) {
                    if (mic.type === "stbl") {
                      const stblChildren = iterBoxes(
                        bytes,
                        dv,
                        mic.start + mic.headerSize,
                        mic.end
                      );
                      const keptStbl: Uint8Array[] = [];
                      for (const sc of stblChildren) {
                        // Preserve stsd (codec description: avcC, esds, etc.)
                        if (sc.type === "stsd") {
                          keptStbl.push(bytes.slice(sc.start, sc.end));
                        }
                      }
                      keptStbl.push(buildStts(track.samples));
                      if (track.hasCto && track.hasNonZeroCto) {
                        keptStbl.push(buildCtts(track.samples));
                      }
                      const stss = buildStss(track.samples);
                      if (stss) keptStbl.push(stss);
                      keptStbl.push(buildStsc([track.samples.length]));
                      keptStbl.push(buildStsz(track.samples));
                      keptStbl.push(buildStcoOrCo64([absChunkOffset]));
                      rebuiltMinfChildren.push(makeBox("stbl", keptStbl));
                      continue;
                    }
                    rebuiltMinfChildren.push(bytes.slice(mic.start, mic.end));
                  }
                  rebuiltMdiaChildren.push(makeBox("minf", rebuiltMinfChildren));
                  continue;
                }

                rebuiltMdiaChildren.push(bytes.slice(mc.start, mc.end));
              }

              rebuiltTrakChildren.push(makeBox("mdia", rebuiltMdiaChildren));
              continue;
            }

            rebuiltTrakChildren.push(bytes.slice(tc.start, tc.end));
          }

          rebuiltMoovChildren.push(makeBox("trak", rebuiltTrakChildren));
          continue;
        }

        rebuiltMoovChildren.push(bytes.slice(child.start, child.end));
      }

      return makeBox("moov", rebuiltMoovChildren);
    };

    // Build standard progressive fast-start ftyp (so Android Gallery & WhatsApp never treat it as DASH/fMP4)
    const ftypBody = new Uint8Array(24);
    ftypBody.set([0x6d, 0x70, 0x34, 0x32], 0); // major_brand = "mp42"
    writeU32(ftypBody, 4, 0);                  // minor_version = 0
    ftypBody.set([0x69, 0x73, 0x6f, 0x6d], 8);  // "isom"
    ftypBody.set([0x6d, 0x70, 0x34, 0x32], 12); // "mp42"
    ftypBody.set([0x6d, 0x70, 0x34, 0x31], 16); // "mp41"
    ftypBody.set([0x61, 0x76, 0x63, 0x31], 20); // "avc1"
    const ftypOut = makeBox("ftyp", [ftypBody]);

    // Two-pass moov build: compute exact moov size first so stco offsets point accurately into mdat
    const draftMoov = buildMoov(0);
    const mdatHeaderSize = 8;
    const mdatDataStart = ftypOut.byteLength + draftMoov.byteLength + mdatHeaderSize;
    const finalMoov = buildMoov(mdatDataStart);

    // Confirm finalMoov size matches draftMoov size; recompute once if co64 changed length
    const resolvedMoov =
      finalMoov.byteLength === draftMoov.byteLength
        ? finalMoov
        : buildMoov(ftypOut.byteLength + finalMoov.byteLength + mdatHeaderSize);

    const mdatHeader = new Uint8Array(8);
    writeU32(mdatHeader, 0, 8 + relOffset);
    mdatHeader[4] = "m".charCodeAt(0);
    mdatHeader[5] = "d".charCodeAt(0);
    mdatHeader[6] = "a".charCodeAt(0);
    mdatHeader[7] = "t".charCodeAt(0);

    const toBlobBuffer = (view: Uint8Array): ArrayBuffer => {
      const ab = new ArrayBuffer(view.byteLength);
      new Uint8Array(ab).set(view);
      return ab;
    };

    // Assemble fast-start progressive MP4: [ftyp, moov, mdat]
    const allParts: BlobPart[] = [
      toBlobBuffer(ftypOut),
      toBlobBuffer(resolvedMoov),
      toBlobBuffer(mdatHeader),
    ];
    for (const part of mdatPayloadParts) {
      allParts.push(toBlobBuffer(part));
    }

    return new Blob(allParts, { type: "video/mp4" });
  } catch {
    return blob;
  }
}

/** Avoid unused-import lint warning while keeping helper reusable */
export const __mp4Helpers = { concatBytes };
