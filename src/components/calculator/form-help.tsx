import { CircleHelp } from "lucide-react";

export function FormHelp({ text }: { text: string }) {
  return (
    <span className="group relative inline-flex align-middle" tabIndex={0} aria-label={text}>
      <CircleHelp aria-hidden="true" className="ml-1 h-4 w-4 text-slate-400" />
      <span role="tooltip" className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 w-56 -translate-x-1/2 rounded-lg bg-slate-900 px-3 py-2 text-xs font-normal leading-relaxed text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus:opacity-100">{text}</span>
    </span>
  );
}
