import { useEffect, useState } from "react";
import { getSettings, saveSettings } from "../api/client";

interface SettingsProps {
  online: boolean | null;
  booting: boolean;
  everOnline: boolean;
}

export default function Settings({ online, booting, everOnline }: SettingsProps) {
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (online !== true) return;
    getSettings()
      .then((s) => { setApiKey(s.api_key); setModel(s.model); setError(null); })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [online]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await saveSettings({ api_key: apiKey, model });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  const label: React.CSSProperties = {
    fontSize: "0.8rem", fontWeight: 600, color: "#6b6b88",
    textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "0.4rem",
    display: "block",
  };
  const input: React.CSSProperties = {
    width: "100%", padding: "0.65rem 0.9rem",
    background: "#13131f", border: "1px solid #2a2a40", borderRadius: "8px",
    color: "#e2e2f0", fontSize: "0.95rem", fontFamily: "inherit",
    outline: "none",
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      <div>
        <h2 style={{ color: "#e2e2f0", marginBottom: "0.25rem" }}>Settings</h2>
        <p style={{ color: "#6b6b88", fontSize: "0.85rem" }}>
          Changes take effect immediately - no restart needed
        </p>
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

      {loading && online !== false && (
        <div style={{ color: "#6b6b88", fontSize: "0.9rem" }}>Loading...</div>
      )}

      {!loading && (
        <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: "1.25rem", maxWidth: "520px" }}>
          <div>
            <label style={label}>OpenRouter API Key</label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="sk-or-v1-..."
              style={input}
              autoComplete="off"
            />
            <p style={{ fontSize: "0.75rem", color: "#6b6b88", marginTop: "0.35rem" }}>
              Get a key at openrouter.ai - leave unchanged to keep the current key
            </p>
          </div>

          <div>
            <label style={label}>Model</label>
            <input
              type="text"
              list="model-list"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="meta-llama/llama-3.3-70b-instruct"
              style={input}
            />
            <datalist id="model-list">
              <option value="meta-llama/llama-3.3-70b-instruct" />
              <option value="meta-llama/llama-3.1-8b-instruct" />
              <option value="anthropic/claude-3.5-sonnet" />
              <option value="anthropic/claude-3.5-haiku" />
              <option value="anthropic/claude-3-haiku" />
              <option value="openai/gpt-4o" />
              <option value="openai/gpt-4o-mini" />
              <option value="google/gemini-flash-1.5" />
              <option value="google/gemini-pro-1.5" />
              <option value="mistralai/mixtral-8x7b-instruct" />
              <option value="mistralai/mistral-7b-instruct" />
              <option value="deepseek/deepseek-r1" />
            </datalist>
            <p style={{ fontSize: "0.75rem", color: "#6b6b88", marginTop: "0.35rem" }}>
              Pick from the list or type any model ID from openrouter.ai/models
            </p>
          </div>

          {error && <div className="alert alert-error">{error}</div>}

          <button
            type="submit"
            disabled={saving || online === false}
            style={{
              alignSelf: "flex-start", padding: "0.6rem 1.5rem",
              background: saved ? "rgba(81,207,102,0.2)" : saving ? "rgba(100,108,255,0.35)" : "#646cff",
              color: saved ? "#51cf66" : "#fff",
              border: saved ? "1px solid rgba(81,207,102,0.4)" : "none",
              display: "flex", alignItems: "center", gap: "0.5rem",
              minWidth: "100px", justifyContent: "center",
            }}
          >
            {saving && <div className="spinner" style={{ borderColor: "rgba(255,255,255,0.25)", borderTopColor: "#fff" }} />}
            {saved ? "Saved!" : saving ? "Saving..." : "Save"}
          </button>
        </form>
      )}
    </div>
  );
}
