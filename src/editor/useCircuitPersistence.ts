import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CircuitState } from "../core/types";
import type { EditorEvent } from "../state/actions";

const API_URL = "http://localhost:5001";
type SavedCircuitResponse = { circuit?: CircuitState; revision?: number } | null;
export type SaveStatus = "idle" | "loading" | "load-failed" | "saving" | "saved" | "failed" | "conflict";

function readTarget() {
  const params = new URLSearchParams(window.location.search);
  const assignmentValue = params.get("assignmentId");
  const assignmentId = assignmentValue ? Number(assignmentValue) : undefined;
  return {
    assignmentId: assignmentId !== undefined && Number.isFinite(assignmentId) ? assignmentId : undefined,
    projectId: params.get("projectId") ?? undefined,
  };
}

export function useCircuitPersistence(
  circuit: CircuitState,
  dispatch: (event: EditorEvent) => void,
  userId: number | undefined,
  getSnapshot: () => { circuit: CircuitState },
) {
  const target = useMemo(readTarget, []);
  const persistenceEnabled = userId !== undefined && (
    target.assignmentId !== undefined || target.projectId !== undefined
  );
  const [saveStatus, setSaveStatus] = useState<SaveStatus>(persistenceEnabled ? "loading" : "idle");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const session = useRef<{ schedule: () => void; flush: () => Promise<void> } | null>(null);
  const flush = useCallback(() => session.current?.flush() ?? Promise.resolve(), []);
  const retryLoad = () => setLoadAttempt((attempt) => attempt + 1);

  useEffect(() => {
    if (!persistenceEnabled) {
      setSaveStatus("idle");
      return;
    }
    let disposed = false;
    let loaded = false;
    let conflict = false;
    let revision = 0;
    let acknowledged: string | undefined;
    let latest = JSON.stringify(getSnapshot().circuit);
    let timer: number | undefined;
    let pending: Promise<void> | undefined;
    const loadController = new AbortController();
    const status = (value: SaveStatus) => { if (!disposed) setSaveStatus(value); };
    const dirty = () => loaded && (conflict || latest !== acknowledged);
    const refresh = () => { if (!disposed) latest = JSON.stringify(getSnapshot().circuit); };

    // Never abort a PUT: its server-side write may still finish. Drain edits in order.
    async function writeLatest() {
      while (dirty()) {
        if (conflict) throw new Error("The saved circuit changed in another editor.");
        const body = JSON.stringify({ userId, ...target, revision, circuit: JSON.parse(latest) });
        const saving = latest;
        for (let attempt = 0; ; attempt++) {
          try {
            const response = await fetch(`${API_URL}/api/circuits`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body,
              // Browsers cap keepalive bodies; large circuits still save normally.
              keepalive: new Blob([body]).size <= 60 * 1024,
            });
            if (response.status === 409) {
              conflict = true;
              throw new Error("The saved circuit changed in another editor.");
            }
            if (!response.ok) throw new Error("Failed to save circuit");
            const saved = await response.json() as SavedCircuitResponse;
            if (saved?.revision !== revision + 1) throw new Error("Invalid save acknowledgement");
            revision = saved.revision;
            acknowledged = saving;
            break;
          } catch (error) {
            if (conflict || attempt === 2) throw error;
            await new Promise<void>((resolve) => window.setTimeout(resolve, 1500 * (attempt + 1)));
          }
        }
        refresh();
      }
      status("saved");
    }

    async function flushSession(): Promise<void> {
      window.clearTimeout(timer);
      refresh();
      if (!loaded) throw new Error("Load the saved circuit before saving.");
      if (conflict) throw new Error("The saved circuit changed in another editor.");
      if (pending) {
        await pending;
        return flushSession();
      }
      if (!dirty()) return;
      status("saving");
      pending = writeLatest().catch((error: unknown) => {
        status(conflict ? "conflict" : "failed");
        throw error;
      }).finally(() => { pending = undefined; });
      return pending;
    }
    const saveInBackground = () => { void flushSession().catch(() => {}); };
    function schedule() {
      refresh();
      window.clearTimeout(timer);
      if (!loaded || conflict) return;
      if (!dirty() && !pending) { status("saved"); return; }
      status("saving");
      timer = window.setTimeout(saveInBackground, 750);
    }
    session.current = { schedule, flush: flushSession };

    async function load() {
      status("loading");
      const query = new URLSearchParams({ userId: String(userId) });
      if (target.assignmentId !== undefined) query.set("assignmentId", String(target.assignmentId));
      else if (target.projectId !== undefined) query.set("projectId", target.projectId);
      const startingCircuit = getSnapshot().circuit;
      try {
        const response = await fetch(`${API_URL}/api/circuits?${query}`, { signal: loadController.signal });
        if (!response.ok) throw new Error("Failed to load saved circuit");
        const saved = await response.json() as SavedCircuitResponse;
        if (disposed) return;
        // Also guard asynchronous imports/commands while the UI is locked.
        if (getSnapshot().circuit !== startingCircuit) throw new Error("Circuit changed while loading");
        revision = saved?.revision ?? 0;
        if (saved?.circuit) {
          dispatch({ type: "loadCircuit", circuit: saved.circuit });
          latest = JSON.stringify(getSnapshot().circuit);
          acknowledged = latest;
          status("saved");
        }
        loaded = true;
        schedule();
      } catch {
        if (!disposed) status("load-failed");
      }
    }
    void load();

    function beforeUnload(event: BeforeUnloadEvent) {
      refresh();
      if (!dirty()) return;
      event.preventDefault();
      event.returnValue = "";
      saveInBackground();
    }
    const pageHide = () => { refresh(); if (dirty()) saveInBackground(); };
    const visibilityChange = () => { if (document.visibilityState === "hidden") pageHide(); };
    window.addEventListener("beforeunload", beforeUnload);
    window.addEventListener("pagehide", pageHide);
    document.addEventListener("visibilitychange", visibilityChange);
    return () => {
      refresh();
      window.clearTimeout(timer);
      // Let an existing request finish and drain its latest queued edit after unmount.
      if (dirty()) saveInBackground();
      disposed = true;
      loadController.abort();
      session.current = null;
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener("pagehide", pageHide);
      document.removeEventListener("visibilitychange", visibilityChange);
    };
  }, [dispatch, getSnapshot, loadAttempt, persistenceEnabled, target, userId]);

  useEffect(() => { session.current?.schedule(); }, [circuit]);
  return { persistenceEnabled, saveStatus, flush, retryLoad };
}
