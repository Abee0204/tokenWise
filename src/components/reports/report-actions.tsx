"use client";

import { useState } from "react";
import { Clipboard, Printer } from "lucide-react";

export function ReportActions() {
  const [notice, setNotice] = useState("");
  const [fallback, setFallback] = useState("");

  async function copyLink() {
    const url = new URL(window.location.pathname, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setFallback("");
      setNotice("Report link copied.");
    } catch {
      setFallback(url);
      setNotice("Copy the link from the field below.");
    }
  }

  return (
    <div className="shared-actions">
      <button type="button" className="report-edit-button" onClick={() => void copyLink()}><Clipboard size={16} aria-hidden="true" /> Copy link</button>
      <button type="button" className="report-edit-button" onClick={() => window.print()}><Printer size={16} aria-hidden="true" /> Print / PDF</button>
      <span className="shared-action-notice" role="status">{notice}</span>
      {fallback && <label className="shared-copy-fallback">Report link
        <input readOnly value={fallback} onFocus={(event) => event.currentTarget.select()} />
      </label>}
    </div>
  );
}
