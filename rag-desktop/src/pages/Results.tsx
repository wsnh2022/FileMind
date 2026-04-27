interface ResultsProps {
  answer: string;
  sources: string[];
}

export default function Results({ answer, sources }: ResultsProps) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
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
      </div>

      {sources.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", alignItems: "center" }}>
          <span style={{ fontSize: "0.78rem", color: "#6b6b88" }}>Sources:</span>
          {sources.map((s) => (
            <span key={s} className="source-chip">{s}</span>
          ))}
        </div>
      )}
    </div>
  );
}
