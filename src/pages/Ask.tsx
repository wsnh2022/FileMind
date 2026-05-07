import { useRef, useState } from "react";
import { askQuestionStream, type TokenUsage, type SourceChunk } from "../api/client";
import Results from "./Results";

interface AskProps {
  online: boolean | null;
  booting: boolean;
  everOnline: boolean;
  embedderReady: boolean;
  embed: (texts: string[]) => Promise<number[][]>;
}

interface Turn {
  question: string;
  answer: string;
  sources: SourceChunk[];
  usage?: TokenUsage;
}

export default function Ask({ online, booting, everOnline, embedderReady, embed }: AskProps) {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [current, setCurrent] = useState<Turn | null>(null);
  const threadEndRef = useRef<HTMLDivElement>(null);

  async function submitAsk() {
    if (!question.trim() || loading) return;
    const q = question.trim();

    // Build history from all completed turns + current (if answered)
    const allTurns: Turn[] = current?.answer
      ? [...turns, current]
      : turns;
    const history = allTurns.flatMap((t) => [
      { role: "user" as const, content: t.question },
      { role: "assistant" as const, content: t.answer },
    ]);

    // Archive previous current into turns
    if (current?.answer) {
      setTurns(allTurns);
    }

    setLoading(true);
    setError(null);
    setCurrent({ question: q, answer: "", sources: [] });
    setQuestion("");

    try {
      const [vector] = await embed([q]);
      await askQuestionStream(
        q, vector, history,
        (sources) => setCurrent((prev) => prev ? { ...prev, sources } : { question: q, answer: "", sources }),
        (token) => setCurrent((prev) => prev ? { ...prev, answer: prev.answer + token } : { question: q, answer: token, sources: [] }),
        (msg) => setError(msg),
        (usage) => setCurrent((prev) => prev ? { ...prev, usage } : null),
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setLoading(false);
      setTimeout(() => threadEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    }
  }

  function clearConversation() {
    setTurns([]);
    setCurrent(null);
    setError(null);
  }

  const disabled = loading || online === false || !embedderReady;
  const hasHistory = turns.length > 0 || current !== null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
        <div>
          <h2 style={{ color: "#e2e2f0", marginBottom: "0.25rem" }}>Ask a Question</h2>
          <p style={{ color: "#6b6b88", fontSize: "0.85rem" }}>
            Ask anything about your indexed documents (Ctrl+Enter to submit)
          </p>
        </div>
        {hasHistory && !loading && (
          <button
            onClick={clearConversation}
            style={{
              background: "none", border: "1px solid #2a2a40", borderRadius: "6px",
              color: "#6b6b88", fontSize: "0.78rem", padding: "0.3rem 0.75rem", cursor: "pointer",
            }}
          >
            Clear
          </button>
        )}
      </div>

      {online === false && (
        booting
          ? <div className="alert" style={{ background: "rgba(100,108,255,0.1)", border: "1px solid rgba(100,108,255,0.3)", color: "#a0a0c0" }}>
              Backend is starting up - this may take a few seconds
            </div>
          : everOnline
            ? <div className="alert alert-error">Backend went offline. Please restart the app.</div>
            : <div className="alert alert-error">Backend failed to start. Please restart the app.</div>
      )}

      {/* Conversation thread */}
      {hasHistory && (
        <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
          {[...turns, ...(current ? [current] : [])].map((turn, i) => {
            const isStreaming = i === turns.length && current !== null && loading;
            return (
              <div key={i} style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
                {i > 0 && <div style={{ borderTop: "1px solid #1e1e30", marginBottom: "0.25rem" }} />}
                <div style={{
                  fontSize: "0.82rem", color: "#9090b0", lineHeight: 1.4,
                  padding: "0.1rem 0",
                }}>
                  <span style={{ fontWeight: 600, color: "#646cff", marginRight: "0.4rem" }}>You</span>
                  {turn.question}
                </div>
                {(turn.answer || isStreaming) && (
                  <Results answer={turn.answer} sources={turn.sources} streaming={isStreaming} usage={turn.usage} />
                )}
                {isStreaming && !turn.answer && (
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "#6b6b88", fontSize: "0.85rem" }}>
                    <div className="spinner" />
                    Thinking...
                  </div>
                )}
              </div>
            );
          })}
          <div ref={threadEndRef} />
        </div>
      )}

      {error && <div className="alert alert-error">{error}</div>}

      {/* Input form */}
      <form
        onSubmit={(e) => { e.preventDefault(); submitAsk(); }}
        style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}
      >
        <textarea
          rows={3}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={hasHistory ? "Ask a follow-up..." : "Ask something about your documents..."}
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
            <div className="spinner" style={{ borderColor: "rgba(255,255,255,0.25)", borderTopColor: "#fff" }} />
          )}
          {loading ? "Thinking..." : !embedderReady ? "Loading model..." : "Ask"}
        </button>
      </form>
    </div>
  );
}
