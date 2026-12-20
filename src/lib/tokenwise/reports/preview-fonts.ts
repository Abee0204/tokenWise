import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";

let fonts: Promise<{ name: string; data: ArrayBuffer; weight: 400; style: "normal" }[]> | undefined;

export function previewFonts() {
  return fonts ??= Promise.all([
    readFile(path.join(process.cwd(), "src/assets/og-fonts/InstrumentSerif-Regular.ttf")),
    readFile(path.join(process.cwd(), "src/assets/og-fonts/IBMPlexMono-Regular.ttf")),
  ]).then(([serif, mono]) => [
    { name: "Instrument", data: Uint8Array.from(serif).buffer, weight: 400 as const, style: "normal" as const },
    { name: "Plex", data: Uint8Array.from(mono).buffer, weight: 400 as const, style: "normal" as const },
  ]).catch((error: unknown) => { fonts = undefined; throw error; });
}
