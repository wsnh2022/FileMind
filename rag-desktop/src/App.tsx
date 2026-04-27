import { useEffect, useState } from "react";
import Import from "./pages/Import";
import Ask from "./pages/Ask";
import { checkHealth } from "./api/client";
import "./App.css";

type Tab = "import" | "ask";

export default function App() {
  const [tab, setTab] = useState<Tab>("import");
  const [online, setOnline] = useState<boolean | null>(null);

  useEffect(() => {
    checkHealth().then(setOnline);
    const id = setInterval(() => checkHealth().then(setOnline), 10_000);
    return () => clearInterval(id);
  }, []);

  const dotClass =
    online === null ? "dot-checking" : online ? "dot-online" : "dot-offline";
  const dotLabel =
    online === null ? "Checking..." : online ? "Backend online" : "Backend offline";

  return (
    <div style={{ maxWidth: "860px", margin: "0 auto", padding: "1.5rem 1.75rem" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: "1.75rem" }}>
        <div>
          <h1 style={{ fontSize: "1.6rem", color: "#e2e2f0", marginBottom: "0.2rem" }}>
            Filemind
          </h1>
          <p style={{ color: "#6b6b88", fontSize: "0.85rem" }}>
            Local RAG: ask questions about your documents
          </p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginTop: "0.4rem" }}>
          <div className={dotClass} />
          <span style={{ fontSize: "0.78rem", color: "#6b6b88" }}>{dotLabel}</span>
        </div>
      </div>

      {/* Tab bar */}
      <div style={{ display: "flex", borderBottom: "1px solid #2a2a40", marginBottom: "1.75rem" }}>
        {(["import", "ask"] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            style={{
              padding: "0.5rem 1.5rem",
              background: "transparent",
              borderRadius: 0,
              borderBottom: tab === t ? "2px solid #646cff" : "2px solid transparent",
              color: tab === t ? "#646cff" : "#6b6b88",
              fontWeight: tab === t ? 600 : 400,
              fontSize: "0.95rem",
              marginBottom: "-1px",
            }}
          >
            {t === "import" ? "Import" : "Ask"}
          </button>
        ))}
      </div>

      <div style={{ display: tab === "import" ? "block" : "none" }}>
        <Import online={online} />
      </div>
      <div style={{ display: tab === "ask" ? "block" : "none" }}>
        <Ask online={online} />
      </div>
    </div>
  );
}
