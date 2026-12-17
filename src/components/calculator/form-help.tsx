import { CircleHelp } from "lucide-react";

export function FormHelp({ text }: { text: string }) {
  return (
    <span className="form-help-trigger" tabIndex={0} aria-label={text}>
      <CircleHelp aria-hidden="true" size={15} />
      <span role="tooltip" className="form-tooltip">{text}</span>
    </span>
  );
}
