import { useEffect, useRef, useState } from "react";
import { parseFile, storeChunks, getFiles, deleteFile, type EmbeddedChunk } from "../api/client";

interface ImportProps {
  online: boolean | null;
  booting: boolean;
  everOnline: boolean;
  embedderReady: boolean;
  embed: (texts: string[]) => Promise<number[][]>;
}

interface FileResult {
  name: string;
  ok: boolean;
  indexed?: number;
  error?: string;
}

// ── Folder traversal helpers ──────────────────────────────────────────────────

async function collectFromEntry(entry: FileSystemEntry): Promise<File[]> {
  if (entry.isFile) {
    return new Promise((resolve) => {
      (entry as FileSystemFileEntry).file((f) => resolve([f]), () => resolve([]));
    });
  }
  // Directory: readEntries returns max 100 per call - loop until exhausted
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  const subEntries: FileSystemEntry[] = [];
  while (true) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
      reader.readEntries(resolve, reject)
    );
    if (batch.length === 0) break;
    subEntries.push(...batch);
  }
  const nested = await Promise.all(subEntries.map(collectFromEntry));
  return nested.flat();
}

async function collectFilesFromDrop(dt: DataTransfer): Promise<File[]> {
  const entries = Array.from(dt.items)
    .map((item) => item.webkitGetAsEntry())
    .filter(Boolean) as FileSystemEntry[];
  const results = await Promise.all(entries.map(collectFromEntry));
  return results.flat().filter(isSupported);
}

// ─────────────────────────────────────────────────────────────────────────────

export default function Import({ online, booting, everOnline, embedderReady, embed }: ImportProps) {
  const [dragging, setDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number; fileName: string; stage: string } | null>(null);
  const [results, setResults] = useState<FileResult[] | null>(null);
  const [files, setFiles] = useState<{ name: string; chunks: number }[]>([]);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [queue, setQueue] = useState<File[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getFiles().then(setFiles);
  }, []);

  function addToQueue(incoming: File[]) {
    if (!incoming.length) return;
    setQueue((prev) => {
      // Deduplicate by name - last write wins
      const existing = new Map(prev.map((f) => [f.name, f]));
      incoming.forEach((f) => existing.set(f.name, f));
      return Array.from(existing.values());
    });
  }

  function removeFromQueue(name: string) {
    setQueue((prev) => prev.filter((f) => f.name !== name));
  }

  async function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (disabled) return;
    const collected = await collectFilesFromDrop(e.dataTransfer);
    addToQueue(collected);
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(e.target.files ?? []).filter(isSupported);
    addToQueue(selected);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleFolderChange(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(e.target.files ?? []).filter(isSupported);
    addToQueue(selected);
    if (folderInputRef.current) folderInputRef.current.value = "";
  }

  async function processFile(file: File): Promise<FileResult> {
    try {
      const parsed = await parseFile(file);
      setProgress((p) => p ? { ...p, stage: `Embedding ${parsed.chunks.length} chunks...` } : p);

      const vectors = await embed(parsed.chunks.map((c) => c.text));

      setProgress((p) => p ? { ...p, stage: "Storing in index..." } : p);
      const embedded: EmbeddedChunk[] = parsed.chunks.map((c, i) => ({ ...c, vector: vectors[i] }));
      const result = await storeChunks(parsed.file_name, embedded);

      return { name: file.name, ok: true, indexed: result.indexed };
    } catch (err) {
      return { name: file.name, ok: false, error: err instanceof Error ? err.message : "Failed" };
    }
  }

  async function handleStartImport() {
    if (!queue.length) return;
    const toProcess = [...queue];
    setQueue([]);
    setProcessing(true);
    setResults(null);

    const batch: FileResult[] = [];
    for (let i = 0; i < toProcess.length; i++) {
      setProgress({ current: i + 1, total: toProcess.length, fileName: toProcess[i].name, stage: "Parsing..." });
      const result = await processFile(toProcess[i]);
      batch.push(result);
    }

    setProcessing(false);
    setProgress(null);
    setResults(batch);
    getFiles().then(setFiles);
  }

  async function handleDelete(fileName: string) {
    if (deleting) return;
    setDeleting(fileName);
    try {
      await deleteFile(fileName);
      setFiles((prev) => prev.filter((f) => f.name !== fileName));
    } catch {
      getFiles().then(setFiles);
    } finally {
      setDeleting(null);
    }
  }

  const disabled = processing || online === false || !embedderReady;
  const succeeded = results?.filter((r) => r.ok) ?? [];
  const failed = results?.filter((r) => !r.ok) ?? [];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      <div>
        <h2 style={{ color: "#e2e2f0", marginBottom: "0.25rem" }}>Import Documents</h2>
        <p style={{ color: "#6b6b88", fontSize: "0.85rem" }}>
          Supported: PDF, DOCX, TXT, MD (max 50 MB each) - drag files or folders, or use the buttons below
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
      {!embedderReady && online !== false && (
        <div className="alert" style={{ background: "rgba(100,108,255,0.1)", border: "1px solid rgba(100,108,255,0.3)", color: "#a0a0c0" }}>
          AI model loading - import will be available shortly...
        </div>
      )}

      {/* Hidden inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".txt,.pdf,.docx,.md"
        multiple
        style={{ display: "none" }}
        onChange={handleFileChange}
      />
      <input
        ref={folderInputRef}
        type="file"
        // @ts-expect-error webkitdirectory is non-standard but supported in WebView2
        webkitdirectory=""
        multiple
        style={{ display: "none" }}
        onChange={handleFolderChange}
      />

      {/* Drop zone */}
      <div
        className={`drop-zone${dragging ? " dragging" : ""}${disabled ? " disabled" : ""}`}
        onDragOver={(e) => { e.preventDefault(); if (!disabled) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={disabled ? undefined : handleDrop}
      >
        {processing && progress ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.6rem", color: "#6b6b88" }}>
            <div className="spinner" />
            <span style={{ fontSize: "0.9rem", color: "#c0c0d8" }}>
              File {progress.current} of {progress.total}: <strong style={{ color: "#e2e2f0" }}>{progress.fileName}</strong>
            </span>
            <span style={{ fontSize: "0.8rem" }}>{progress.stage}</span>
          </div>
        ) : (
          <>
            <div style={{ fontSize: "1.6rem", marginBottom: "0.5rem", color: "#646cff" }}>↑</div>
            <p style={{ color: "#c0c0d8", marginBottom: "0.75rem", fontWeight: 500 }}>
              {dragging ? "Drop to add to queue" : "Drop files or folders here"}
            </p>
            <div style={{ display: "flex", gap: "0.5rem", marginBottom: "0.75rem" }}>
              <button
                disabled={disabled}
                onClick={() => fileInputRef.current?.click()}
                style={{
                  padding: "0.4rem 1rem", fontSize: "0.82rem", cursor: disabled ? "default" : "pointer",
                  background: "rgba(100,108,255,0.15)", border: "1px solid rgba(100,108,255,0.35)",
                  borderRadius: "6px", color: disabled ? "#4a4a62" : "#a0a4ff",
                }}
              >
                Add Files
              </button>
              <button
                disabled={disabled}
                onClick={() => folderInputRef.current?.click()}
                style={{
                  padding: "0.4rem 1rem", fontSize: "0.82rem", cursor: disabled ? "default" : "pointer",
                  background: "rgba(100,108,255,0.15)", border: "1px solid rgba(100,108,255,0.35)",
                  borderRadius: "6px", color: disabled ? "#4a4a62" : "#a0a4ff",
                }}
              >
                Add Folder
              </button>
            </div>
            <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", justifyContent: "center" }}>
              {[".pdf", ".docx", ".txt", ".md"].map((ext) => (
                <span key={ext} style={{
                  fontSize: "0.72rem", fontWeight: 600, textTransform: "uppercase",
                  padding: "0.2rem 0.55rem", borderRadius: "4px",
                  background: "rgba(100,108,255,0.12)", border: "1px solid rgba(100,108,255,0.3)",
                  color: "#8b90ff", letterSpacing: "0.04em",
                }}>
                  {ext.slice(1)}
                </span>
              ))}
            </div>
          </>
        )}
      </div>

      {/* File queue */}
      {queue.length > 0 && !processing && (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <p style={{ color: "#6b6b88", fontSize: "0.75rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.07em" }}>
              Ready to import: {queue.length} {queue.length === 1 ? "file" : "files"}
            </p>
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <button
                onClick={() => setQueue([])}
                style={{
                  background: "none", border: "1px solid #2a2a40", borderRadius: "6px",
                  color: "#6b6b88", fontSize: "0.75rem", padding: "0.25rem 0.65rem", cursor: "pointer",
                }}
              >
                Clear
              </button>
              <button
                disabled={disabled}
                onClick={handleStartImport}
                style={{
                  padding: "0.3rem 1rem", fontSize: "0.82rem", cursor: disabled ? "default" : "pointer",
                  background: disabled ? "rgba(100,108,255,0.25)" : "#646cff",
                  border: "none", borderRadius: "6px", color: "#fff", fontWeight: 600,
                }}
              >
                Import {queue.length} {queue.length === 1 ? "file" : "files"}
              </button>
            </div>
          </div>
          <div style={{
            maxHeight: "180px", overflowY: "auto",
            border: "1px solid #1e1e30", borderRadius: "8px",
            display: "flex", flexDirection: "column",
          }}>
            {queue.map((f, idx) => (
              <div key={f.name} style={{
                display: "flex", alignItems: "center", justifyContent: "space-between",
                padding: "0.4rem 0.75rem", fontSize: "0.82rem",
                borderBottom: idx < queue.length - 1 ? "1px solid #1a1a28" : "none",
              }}>
                <span style={{ color: "#c0c0d8", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "85%" }}>
                  {f.name}
                </span>
                <button
                  onClick={() => removeFromQueue(f.name)}
                  style={{
                    background: "none", border: "none", color: "#4a4a62",
                    cursor: "pointer", fontSize: "0.9rem", padding: "0 0.2rem", lineHeight: 1,
                    flexShrink: 0,
                  }}
                  title="Remove from queue"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Results */}
      {results && (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
          {succeeded.length > 0 && (
            <div className="alert alert-success">
              {succeeded.length === 1
                ? `Indexed ${succeeded[0].indexed} chunks from "${succeeded[0].name}"`
                : `${succeeded.length} files indexed - ${succeeded.reduce((s, r) => s + (r.indexed ?? 0), 0)} total chunks`}
            </div>
          )}
          {failed.map((r) => (
            <div key={r.name} className="alert alert-error">
              {r.name}: {r.error}
            </div>
          ))}
        </div>
      )}

      {/* Indexed files list */}
      {files.length > 0 && (
        <div>
          <p style={{ color: "#6b6b88", fontSize: "0.75rem", marginBottom: "0.6rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.07em" }}>
            Indexed: {files.length} {files.length === 1 ? "file" : "files"}
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
            {files.map((f) => (
              <div key={f.name} className="file-item" style={{ justifyContent: "space-between" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <span style={{ color: "#646cff", fontSize: "0.8rem" }}>▸</span>
                  <span>{f.name}</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                  <span style={{
                    fontSize: "0.72rem", color: "#6b6b88",
                    background: "rgba(100,108,255,0.08)", border: "1px solid rgba(100,108,255,0.18)",
                    borderRadius: "999px", padding: "0.1rem 0.55rem", whiteSpace: "nowrap",
                  }}>
                    {f.chunks} chunks
                  </span>
                  <button
                    onClick={() => handleDelete(f.name)}
                    disabled={!!deleting}
                    style={{
                      background: "none", border: "none",
                      color: deleting === f.name ? "#6b6b88" : "#ff5555",
                      cursor: deleting ? "default" : "pointer",
                      fontSize: "1rem", lineHeight: 1, padding: "0 0.25rem",
                      opacity: deleting && deleting !== f.name ? 0.4 : 1,
                    }}
                    title="Remove from index"
                  >
                    {deleting === f.name ? "…" : "×"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function isSupported(file: File): boolean {
  return [".pdf", ".docx", ".txt", ".md"].some((ext) => file.name.toLowerCase().endsWith(ext));
}
