import { useState } from "react";
import { askQuestion } from "../api/client";
import Results from "./Results";

interface AskProps {
  online: boolean | null;
}

export default function Ask({ online }: AskProps) {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ answer: string; sources: string[] } | null>(null);

  async function submitAsk() {
    if (!question.trim() || loading) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const data = await askQuestion(question.trim());
      setResult(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    submitAsk();
  }

  const disabled = loading || online === false;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      <div>
        <h2 style={{ color: "#e2e2f0", marginBottom: "0.25rem" }}>Ask a Question</h2>
        <p style={{ color: "#6b6b88", fontSize: "0.85rem" }}>
          Ask anything about your indexed documents (Ctrl+Enter to submit)
        </p>
      </div>

      {online === false && (
        <div className="alert alert-error">
          Backend is not running. Please restart the app.
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
        <textarea
          rows={4}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask something about your documents..."
          disabled={disabled}
          style={{ padding: "0.75rem 1rem", resize: "vertical", width: "100%" }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submitAsk();
          }}
        />
        <button
          type="submit"
          disabled={disabled || !question.trim()}
          style={{
            alignSelf: "flex-start",
            padding: "0.6rem 1.5rem",
            background: disabled ? "rgba(100,108,255,0.35)" : "#646cff",
            color: "#fff",
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            minWidth: "110px",
            justifyContent: "center",
            fontSize: "0.95rem",
          }}
        >
          {loading && (
            <div
              className="spinner"
              style={{ borderColor: "rgba(255,255,255,0.25)", borderTopColor: "#fff" }}
            />
          )}
          {loading ? "Thinking..." : "Ask"}
        </button>
      </form>

      {error && (
        <div className="alert alert-error">{error}</div>
      )}

      {result && <Results answer={result.answer} sources={result.sources} />}
    </div>
  );
}
