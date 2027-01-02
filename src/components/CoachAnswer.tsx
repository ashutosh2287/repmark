"use client";

import { useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { remarkWorkoutDays } from "@/lib/coach-markdown";
import { downloadCoachPdf } from "@/lib/coach-pdf";

export default function CoachAnswer({ content, streaming, saved, onSave }: {
  content: string;
  streaming: boolean;
  saved: boolean;
  onSave: () => void;
}) {
  const article = useRef<HTMLElement>(null);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  const [copied,setCopied]=useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(article.current?.innerText ?? content);
      setError("");setCopied(true);
    } catch {setError("Could not copy. Select the response text to copy it manually.");}
  }

  async function download() {
    if (!article.current || exporting) return;
    setExporting(true); setError("");
    try { await downloadCoachPdf(article.current); }
    catch { setError("Unable to export the PDF. Please try again."); }
    finally { setExporting(false); }
  }

  return <>
    <article ref={article} className={`gym-coach-markdown ${streaming ? "gym-streaming" : ""}`}>
      <ReactMarkdown remarkPlugins={[remarkGfm, remarkWorkoutDays]} skipHtml components={{
        table: (props) => <div className="gym-coach-table-scroll" tabIndex={0} role="region" aria-label="Workout table"><table className={props.className}>{props.children}</table></div>,
        a: ({ href,title,children }) => <a href={href} title={title} target="_blank" rel="noopener noreferrer">{children}</a>,
      }}>{content}</ReactMarkdown>
    </article>
    {!streaming && <div className="gym-coach-actions">
      <button type="button" className="gym-primary" onClick={download} disabled={exporting} aria-busy={exporting}>{exporting ? "Exporting…" : "↓ Download PDF"}</button>
      <button type="button" className="gym-secondary" onClick={copy}>{copied?"Copied":"Copy response"}</button>
      <button type="button" className="gym-secondary" onClick={onSave} disabled={saved}>{saved ? "Saved ✓" : "Save response"}</button>
    </div>}
    {error && <p className="gym-error mt-3" role="alert">{error}</p>}
  </>;
}
