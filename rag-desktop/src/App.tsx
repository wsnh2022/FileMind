import { useEffect, useState } from "react";
import Import from "./pages/Import";
import Ask from "./pages/Ask";
import Settings from "./pages/Settings";
import { checkHealth } from "./api/client";
import { useEmbedder } from "./hooks/useEmbedder";
import "./App.css";

type Tab = "import" | "ask" | "settings";

export default function App() {
  const [tab, setTab] = useState<Tab>("import");
  const [online, setOnline] = useState<boolean | null>(null);
  const [booting, setBooting] = useState(true);
  const [everOnline, setEverOnline] = useState(false);
  const { ready: embedderReady, embed } = useEmbedder();

  useEffect(() => {
    // Poll aggressively for the first 90s (PyInstaller extraction can be slow),
    // then settle to a 30s heartbeat.
    let settled = false;
    const check = () => checkHealth().then((ok) => {
      setOnline(ok);
      if (ok) { settled = true; setBooting(false); setEverOnline(true); }
    });
    check();
    const fast = setInterval(() => { if (!settled) check(); }, 2_000);
    const slow = setInterval(() => checkHealth().then(setOnline), 30_000);
    const stop = setTimeout(() => { clearInterval(fast); setBooting(false); }, 90_000);
    return () => { clearInterval(fast); clearInterval(slow); clearTimeout(stop); };
  }, []);

  const dotClass =
    online === true ? "dot-online" : booting ? "dot-checking" : "dot-offline";
  const dotLabel =
    online === true ? "Backend online"
    : booting ? "Starting up..."
    : everOnline ? "Backend offline"
    : "Failed to start";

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
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "0.3rem", marginTop: "0.4rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <div className={dotClass} />
            <span style={{ fontSize: "0.78rem", color: "#6b6b88" }}>{dotLabel}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <div className={embedderReady ? "dot-online" : "dot-checking"} />
            <span style={{ fontSize: "0.78rem", color: "#6b6b88" }}>
              {embedderReady ? "AI model ready" : "Loading AI model..."}
            </span>
          </div>
        </div>
      </div>

      {/* Tab bar */}
      <div style={{ display: "flex", borderBottom: "1px solid #2a2a40", marginBottom: "1.75rem" }}>
        {(["import", "ask", "settings"] as Tab[]).map((t) => (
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
            {t === "import" ? "Import" : t === "ask" ? "Ask" : "Settings"}
          </button>
        ))}
      </div>

      <div style={{ display: tab === "import" ? "block" : "none" }}>
        <Import online={online} booting={booting} everOnline={everOnline} embedderReady={embedderReady} embed={embed} />
      </div>
      <div style={{ display: tab === "ask" ? "block" : "none" }}>
        <Ask online={online} booting={booting} everOnline={everOnline} embedderReady={embedderReady} embed={embed} />
      </div>
      <div style={{ display: tab === "settings" ? "block" : "none" }}>
        <Settings online={online} booting={booting} everOnline={everOnline} />
      </div>
    </div>
  );
}
