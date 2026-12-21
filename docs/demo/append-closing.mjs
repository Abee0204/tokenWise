// Reuse the opening landing-page fragment as a closing shot.
// Chrome MediaRecorder produces a single-track fragmented MP4.
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export async function appendClosing(file) {
  const data = await readFile(file);
  function boxes(start, end) {
    const result = [];
    while (start + 8 <= end) {
      const size = data.readUInt32BE(start), type = data.toString("ascii", start + 4, start + 8);
      if (size < 8 || start + size > end) throw Error("Unsupported MP4 box");
      result.push({ type, start, size }); start += size;
    }
    return result;
  }
  const top = boxes(0, data.length);
  const fragments = top.filter(box => box.type === "moof");
  if (fragments.length < 2) throw Error("Expected fragmented MP4");
  const children = box => boxes(box.start + 8, box.start + box.size);
  const part = (box, type) => {
    const found = children(box).find(child => child.type === type);
    if (!found) throw Error("Missing MP4 box: " + type);
    return found;
  };
  function timing(moof) {
    const traf = part(moof, "traf"), tfdt = part(traf, "tfdt"), trun = part(traf, "trun");
    if (data[tfdt.start + 8] !== 1) throw Error("Unsupported decode timestamp");
    const base = data.readBigUInt64BE(tfdt.start + 12);
    const flags = data.readUInt32BE(trun.start + 8) & 0xffffff;
    const count = data.readUInt32BE(trun.start + 12);
    if (!(flags & 0x100)) throw Error("Explicit sample durations required");
    let pos = trun.start + 16 + ((flags & 1) ? 4 : 0) + ((flags & 4) ? 4 : 0);
    let duration = 0n;
    for (let i = 0; i < count; i++) {
      duration += BigInt(data.readUInt32BE(pos)); pos += 4;
      if (flags & 0x200) pos += 4;
      if (flags & 0x400) pos += 4;
      if (flags & 0x800) pos += 4;
    }
    return { base, duration, tfdt };
  }
  const first = fragments[0], last = fragments.at(-1);
  const next = top[top.indexOf(first) + 1];
  if (next?.type !== "mdat") throw Error("Expected media data");
  const initial = timing(first), final = timing(last);
  const fragment = Buffer.from(data.subarray(first.start, next.start + next.size));
  const mfhd = part(first, "mfhd");
  fragment.writeUInt32BE(fragments.length + 1, mfhd.start - first.start + 12);
  fragment.writeBigUInt64BE(final.base + final.duration, initial.tfdt.start - first.start + 12);
  await writeFile(file, Buffer.concat([data, fragment]));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw Error("Provide the recorded MP4 path");
  await appendClosing(process.argv[2]);
}
