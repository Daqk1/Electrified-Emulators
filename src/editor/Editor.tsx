import { useEditor } from "../state/EditorProvider";
import { Canvas } from "./Canvas";
import { Palette } from "./Palette";
import { Toolbar } from "./Toolbar";
import { useCanvasPointer } from "./useCanvasPointer";
import { useKeyboardShortcuts } from "./useKeyboardShortcuts";
import { screenToWorld, zoomViewport } from "../core/viewport";
import { useCircuitCommands } from "./useCircuitCommands";
import { isComponentType } from "../core/templates";
import { Inspector } from "./Inspector";
import { AssignmentDetails } from "./AssignmentDetails";
import { Modal } from "./Modal";
import { useProjectFiles } from "../files/useProjectFiles";
import { useCircuitPersistence } from "./useCircuitPersistence";
import { useRef, useState } from "react";

// The editor composes UI and browser I/O; rendering and circuit math stay separate.
export function Editor() {
  const { circuit, editor, dispatch, getSnapshot } = useEditor();

  const storedUserId = localStorage.getItem("userId");
  const userId = storedUserId ? Number(storedUserId) : undefined;

  const params = new URLSearchParams(window.location.search);
  const storedAssignmentId = params.get("assignmentId");

  const assignmentId = storedAssignmentId
    ? Number(storedAssignmentId)
    : undefined;

  const svgRef = useRef<SVGSVGElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const files = useProjectFiles();
  const pointer = useCanvasPointer(svgRef);
  const { placePart } = useCircuitCommands();

  const { persistenceEnabled, saveStatus, flush, retryLoad } = useCircuitPersistence(
    circuit,
    dispatch,
    userId !== undefined && Number.isFinite(userId)
      ? userId
      : undefined,
    getSnapshot,
  );

  const [leaving, setLeaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const loading = saveStatus === "loading" || saveStatus === "load-failed";
  const blocked = loading || submitting || leaving;
  useKeyboardShortcuts(blocked);

  const selectedComponent = editor.selection?.type === "component"
    ? circuit.components.find((component) => component.id === editor.selection?.id)
    : undefined;
  const assignmentLinked = assignmentId !== undefined && Number.isInteger(assignmentId);
  const cursor = editor.drag?.kind === "pan" ? "grabbing" : editor.tool === "drag" ? "grab" : editor.tool === "wire" ? "crosshair" : "default";
  const [submissionError, setSubmissionError] = useState("");
  async function saveBeforeLeaving() {
    setSubmissionError("");
    setLeaving(true);
    files.cancelPendingLoad();
    try {
      await flush();
      return true;
    } catch {
      setSubmissionError("Unable to save your changes. Please retry before leaving.");
      setLeaving(false);
      return false;
    }
  }
  async function submitAssignment() {
    setSubmissionError("");
    if (userId === undefined || !Number.isInteger(userId)) {
      setSubmissionError("Sign in to submit this assignment.");
      return;
    }
    if (!assignmentLinked) return;
    setSubmitting(true);
    files.cancelPendingLoad();
    try {
      await flush();
      await updateAssignment(assignmentId, userId);
      files.cancelPendingLoad();
      window.location.href = "/dashboard";
    } catch {
      setSubmissionError("Unable to submit assignment. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <div className="circuit-editor" onClickCapture={(event) => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!persistenceEnabled || !link || link.target === "_blank" || link.hasAttribute("download")) return;
      event.preventDefault();
      if (blocked) return;
      void saveBeforeLeaving().then((saved) => { if (saved) window.location.href = link.href; });
    }}>
      {persistenceEnabled && loading && <p role={saveStatus === "load-failed" ? "alert" : "status"}>
        {saveStatus === "load-failed" ? <>Unable to load your saved circuit. Editing is paused to protect your work. <button type="button" onClick={retryLoad}>Retry loading</button></> : "Loading saved circuit…"}
      </p>}
      {submissionError && <p className="submission-error" role="alert">{submissionError}</p>}
      <div className="editor-content" inert={!!editor.modal || blocked}>
        <Toolbar
          beforeSignOut={saveBeforeLeaving}
          files={{
            onPng: files.exportPng,
            onSvg: files.exportSvg,
            onSave: files.saveJson,
            onLoad: () => fileRef.current?.click(),
            exportingPng: files.exportingPng,
          }}
          onZoom={(factor) => {
            const rect = svgRef.current?.getBoundingClientRect();
            if (rect)
              dispatch({
                type: "zoom",
                viewport: zoomViewport(getSnapshot().editor.viewport, factor, {
                  x: rect.width / 2,
                  y: rect.height / 2,
                }),
              });
          }}
          status={<>
            {persistenceEnabled && !loading && <span className={`autosave-status autosave-status-${saveStatus}`} role="status">
              {saveStatus === "saving" ? "Saving…" : saveStatus === "saved" ? "All changes saved" : saveStatus === "failed" ? <>Save failed. <button type="button" onClick={() => { void flush().catch(() => {}); }}>Retry saving</button></> : saveStatus === "conflict" ? "Save conflict. Download your circuit before reloading." : "Autosave ready"}
            </span>}
            {assignmentLinked && <button type="button" className="btn btn-primary" disabled={blocked}
              onClick={submitAssignment}>{submitting ? "Submitting…" : "Submit"}</button>}
          </>}
        />
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          aria-label="Load circuit JSON"
          hidden
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void files.load(file);
          }}
        />

        <div className="app-container editor-workspace">
          <Palette
            onPlace={(type) => {
              const rect = svgRef.current?.getBoundingClientRect();
              if (rect)
                placePart(
                  type,
                  screenToWorld(
                    {
                      x: rect.left + rect.width / 2,
                      y: rect.top + rect.height / 2,
                    },
                    rect,
                    getSnapshot().editor.viewport,
                  ),
                );
            }}
          />

          <main
            className="canvas-wrapper"
            aria-label="Circuit workspace"
            tabIndex={0}
          >
            <Canvas
              ref={svgRef}
              {...pointer}
              circuit={circuit}
              viewport={editor.viewport}
              selection={editor.selection}
              wiring={editor.wiring}
              cursor={cursor}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                const type = event.dataTransfer.getData("circuit/component-type");
                if (isComponentType(type))
                  placePart(
                    type,
                    screenToWorld(
                      { x: event.clientX, y: event.clientY },
                      event.currentTarget.getBoundingClientRect(),
                      getSnapshot().editor.viewport,
                    ),
                  );
              }}
            />
          </main>

          <aside className="sidebar-right" aria-label="Inspector">
            <h2 className="sidebar-header">{selectedComponent ? "Component Details" : "Assignment Details"}</h2>
            <div className="inspector-body">
              <div hidden={!!selectedComponent}>
                <AssignmentDetails key={`${assignmentId}-${userId}`} assignmentId={assignmentId} userId={userId} />
              </div>
              {selectedComponent && <Inspector key={selectedComponent.id} />}
            </div>
          </aside>
        </div>
      </div>

      <Modal />
    </div>
  );
}

async function updateAssignment(
  assignmentId: number,
  userId: number
) {
  const response = await fetch(
    `http://localhost:5001/api/submissions/${assignmentId}/${userId}/status`,
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
    }
  );

  if (!response.ok) {
    const data = await response.json();
    console.error("Server response:", data);
    throw new Error("Failed to update assignment");
  }

  return response.json();
}
