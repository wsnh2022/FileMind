import { useEffect, useRef, useState } from "react";
import { indexFile, getFiles } from "../api/client";

interface ImportProps {
  online: boolean | null;
}

export default function Import({ online }: ImportProps) {
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [files, setFiles] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getFiles().then(setFiles);
  }, []);

  async function handleFile(file: File) {
    setLoading(true);
    setMessage(null);
    try {
      const result = await indexFile(file);
      setMessage({ text: `Indexed ${result.indexed} chunks from "${result.file}"`, ok: true });
      getFiles().then(setFiles);
    } catch (err: unknown) {
      setMessage({ text: err instanceof Error ? err.message : "Upload failed", ok: false });
    } finally {
      setLoading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
  }

  const disabled = loading || online === false;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      <div>
        <h2 style={{ color: "#e2e2f0", marginBottom: "0.25rem" }}>Import Document</h2>
        <p style={{ color: "#6b6b88", fontSize: "0.85rem" }}>
          Supported: PDF, DOCX, TXT, MD (max 50 MB)
        </p>
      </div>

      {online === false && (
        <div className="alert alert-error">
          Backend is not running. Please restart the app.
        </div>
      )}

      {/* Drop zone */}
      <div
        className={`drop-zone${dragging ? " dragging" : ""}${disabled ? " disabled" : ""}`}
        onClick={() => !disabled && inputRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); if (!disabled) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={disabled ? undefined : handleDrop}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".txt,.pdf,.docx,.md"
          onChange={handleChange}
        />

        {loading ? (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "0.75rem", color: "#6b6b88" }}>
            <div className="spinner" />
            <span style={{ fontSize: "0.9rem" }}>Indexing file...</span>
          </div>
        ) : (
          <>
            <div style={{ fontSize: "1.6rem", marginBottom: "0.5rem", color: "#646cff" }}>↑</div>
            <p style={{ color: "#c0c0d8", marginBottom: "0.3rem", fontWeight: 500 }}>
              {dragging ? "Drop to upload" : "Click or drag a file here"}
            </p>
            <p style={{ color: "#6b6b88", fontSize: "0.8rem" }}>PDF · DOCX · TXT · MD</p>
          </>
        )}
      </div>

      {message && (
        <div className={`alert ${message.ok ? "alert-success" : "alert-error"}`}>
          {message.text}
        </div>
      )}

      {/* Indexed files list */}
      {files.length > 0 && (
        <div>
          <p style={{
            color: "#6b6b88",
            fontSize: "0.75rem",
            marginBottom: "0.6rem",
            fontWeight: 600,
            textTransform: "uppercase",
            letterSpacing: "0.07em",
          }}>
            Indexed: {files.length} {files.length === 1 ? "file" : "files"}
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
            {files.map((f) => (
              <div key={f} className="file-item">
                <span style={{ color: "#646cff", fontSize: "0.8rem" }}>▸</span>
                <span>{f}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
