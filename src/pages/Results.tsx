import { useState } from "react";
import type { TokenUsage, SourceChunk } from "../api/client";

interface ResultsProps {
  answer: string;
  sources: SourceChunk[];
  streaming?: boolean;
  usage?: TokenUsage;
}

export default function Results({ answer, sources, streaming, usage }: ResultsProps) {
  const [copied, setCopied] = useState(false);
  const [openIdx, setOpenIdx] = useState<number | null>(null);

  function handleCopy() {
    navigator.clipboard.writeText(answer).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button
          onClick={handleCopy}
          className="source-chip"
          style={{ cursor: "pointer", fontSize: "0.78rem" }}
        >
          {copied ? "Copied!" : "Copy"}
        </button>
      </div>
      <div style={{
        background: "#13131f",
        border: "1px solid #2a2a40",
        borderRadius: "10px",
        padding: "1.1rem 1.25rem",
        lineHeight: "1.75",
        whiteSpace: "pre-wrap",
        color: "#dcdcf0",
        fontSize: "0.95rem",
      }}>
        {answer}
        {streaming && <span className="cursor-blink">▋</span>}
      </div>

      {sources.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
          <span style={{ fontSize: "0.78rem", color: "#6b6b88" }}>Sources:</span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
            {sources.map((s, idx) => (
              <button
                key={`${s.file_name}-${idx}`}
                className="source-chip"
                onClick={() => setOpenIdx(openIdx === idx ? null : idx)}
                style={{
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.3rem",
                  background: openIdx === idx
                    ? "rgba(100,108,255,0.2)"
                    : "rgba(100,108,255,0.1)",
                  border: openIdx === idx
                    ? "1px solid rgba(100,108,255,0.5)"
                    : "1px solid rgba(100,108,255,0.22)",
                }}
              >
                {s.file_name}
                <span style={{ fontSize: "0.65rem", opacity: 0.7 }}>
                  {openIdx === idx ? "▲" : "▼"}
                </span>
              </button>
            ))}
          </div>

          {openIdx !== null && sources[openIdx] && (
            <div style={{
              padding: "0.75rem 1rem",
              background: "#0d0d14",
              border: "1px solid #2a2a40",
              borderRadius: "8px",
              fontSize: "0.82rem",
              color: "#9090b0",
              lineHeight: "1.65",
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              maxHeight: "220px",
              overflowY: "auto",
            }}>
              <div style={{
                fontSize: "0.72rem",
                color: "#6b6b88",
                marginBottom: "0.4rem",
                fontWeight: 600,
                letterSpacing: "0.03em",
                textTransform: "uppercase",
              }}>
                {sources[openIdx].file_name} — excerpt
              </div>
              {sources[openIdx].text}
            </div>
          )}
        </div>
      )}

      {usage && !streaming && (
        <div style={{ fontSize: "0.72rem", color: "#4a4a62", display: "flex", gap: "0.5rem" }}>
          <span>↑ {usage.prompt_tokens.toLocaleString()} prompt</span>
          <span>·</span>
          <span>↓ {usage.completion_tokens.toLocaleString()} completion</span>
          <span>·</span>
          <span>{usage.total_tokens.toLocaleString()} tokens total</span>
        </div>
      )}
    </div>
  );
}
