"use client";

import { useEffect, useRef, useState } from "react";
import type { WorkloadInput } from "@/lib/tokenwise/types";
import { publicWorkload } from "@/lib/tokenwise/reports/snapshot";
import { z } from "zod";

const responseSchema = z.object({ id: z.uuid(), url: z.string() });

export function ShareReport({ workloads }: { workloads: WorkloadInput[] }) {
  const [expanded, setExpanded] = useState(false);
  const [status, setStatus] = useState<"idle" | "loading" | "error" | "ready">("idle");
  const [link, setLink] = useState("");
  const [notice, setNotice] = useState("");
  const key = useRef<string | null>(null);
  const pending = useRef<AbortController | null>(null);
  const linkInput = useRef<HTMLInputElement>(null);
  useEffect(() => () => { pending.current?.abort(); }, []);

  async function publish() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setStatus("loading");
    try {
      key.current ??= crypto.randomUUID();
      const response = await fetch("/api/reports", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ creationKey: key.current, publish: true, workloads: workloads.map(publicWorkload) }),
      });
      if (!response.ok) {
        setNotice(response.status === 429 ? "Report limit reached. Please try again after the limit resets." :
          "The report could not be published. Your calculation is still available.");
        setStatus("error");
        return;
      }
      const data = responseSchema.parse(await response.json());
      if (data.url !== `/reports/${data.id}`) throw new Error("Invalid report link");
      setLink(new URL(data.url, window.location.origin).href);
      setStatus("ready");
      setNotice("Report published. Anyone with the link can view it.");
    } catch {
      if (!controller.signal.aborted) {
        setNotice("We could not confirm publication. You can retry with the same request.");
        setStatus("error");
      }
    } finally { if (pending.current === controller) pending.current = null; }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setNotice("Report link copied.");
    } catch {
      linkInput.current?.select();
      setNotice("Select and copy the report link.");
    }
  }
  return (
    <section className="share-report" aria-label="Share report">
      {!expanded && <button type="button" className="report-print-button" onClick={() => setExpanded(true)}>Share report</button>}
      {expanded && <>
        <h3>Publish a report link</h3>
        <p>The link includes workload settings, model recommendations, costs and assumptions. Anyone with the link can view them. Contact details and AI descriptions are excluded.</p>
        {status !== "ready" && <button type="button" className="report-print-button" disabled={status === "loading"} onClick={() => void publish()}>
          {status === "loading" ? "Publishing…" : status === "error" ? "Retry publication" : "Publish report"}
        </button>}
        {status === "ready" && <div className="share-link">
          <label>Report link <input ref={linkInput} readOnly value={link} /></label>
          <button type="button" className="report-print-button" onClick={() => void copy()}>Copy link</button>
        </div>}
        <button type="button" className="report-edit-button" disabled={status === "loading"} onClick={() => setExpanded(false)}>Close</button>
        <p role={status === "error" ? "alert" : "status"}>{notice}</p>
      </>}
    </section>
  );
}
