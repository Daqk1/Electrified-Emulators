import type { ReactNode } from 'react';
import Header from '../DashBoard/header';
import { useEditor } from '../state/EditorProvider';

export type FileControls = { onPng: () => void; onSvg: () => void; onSave: () => void; onLoad: () => void; exportingPng: boolean };

export function Toolbar({ onZoom, files, status, beforeSignOut }: {
  onZoom: (factor: number) => void; files: FileControls; status?: ReactNode; beforeSignOut?: () => Promise<boolean>;
}) {
  const { editor, dispatch } = useEditor();
  return <div className="toolbar editor-toolbar" role="toolbar" aria-label="Schematic tools">
    <Header compact {...(beforeSignOut ? { beforeSignOut } : {})}>
    <a className="btn dashboard-link" href="/dashboard">← Back to Dashboard</a>
    <div className="toolbar-group" role="group" aria-label="Editing tools">
      {(['select', 'wire', 'drag'] as const).map((tool) => <button key={tool} type="button"
        className={`btn${editor.tool === tool ? ' active' : ''}`} aria-pressed={editor.tool === tool}
        title={tool === 'select' ? 'Select & Move (V)' : tool === 'wire' ? 'Wire (W): click a pin, click to place bends, then click another pin. Escape cancels.' : 'Pan Canvas (Space / H)'}
        onClick={() => dispatch({ type: 'setTool', tool })}>
        <span className="btn-icon" aria-hidden="true">{tool === 'select' ? '↖' : tool === 'wire' ? '⚡' : '✋'}</span>
        {tool === 'select' ? 'Select' : tool === 'wire' ? 'Wire' : 'Pan'}
      </button>)}
    </div>
    <div className="toolbar-group" role="group" aria-label="Transform selection">
      <button type="button" className="btn" title="Rotate Selected Component (R)"
        onClick={() => dispatch({ type: 'rotateSelected', selection: editor.selection })}>↻ Rotate 90°</button>
      <button type="button" className="btn" title="Delete Selected (Delete / Backspace)"
        onClick={() => dispatch({ type: 'deleteSelected', selection: editor.selection })}>Delete</button>
    </div>
    <div className="toolbar-group" role="group" aria-label="View controls">
      <button type="button" className="btn" aria-label="Zoom out" title="Zoom Out" onClick={() => onZoom(0.833)}>−</button>
      <span className="zoom-level" aria-label="Current zoom">{Math.round(editor.viewport.zoom * 100)}%</span>
      <button type="button" className="btn" aria-label="Zoom in" title="Zoom In" onClick={() => onZoom(1.2)}>+</button>
      <button type="button" className="btn" title="Reset View (100%)" onClick={() => dispatch({ type: 'resetViewport' })}>Reset view</button>
    </div>
    <button type="button" className={`btn snap-control${editor.snapToGrid ? ' active' : ''}`} aria-pressed={editor.snapToGrid}
      title="Toggle Grid Snapping (20px)" onClick={() => dispatch({ type: 'toggleSnap' })}>Snap to grid</button>
    {(['Import', 'Export'] as const).map((label) => <details key={label} className="file-menu" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
    }} onKeyDown={(event) => {
      if (event.key === 'Escape') {
        event.stopPropagation(); event.preventDefault();
        event.currentTarget.open = false;
        event.currentTarget.querySelector('summary')?.focus();
      }
    }}>
      <summary className="btn" title={`${label} circuit files`}>{label}</summary>
      <div className="file-menu-items" role="group" aria-label={`${label} actions`} onClick={(event) => {
        if (event.target instanceof Element && event.target.closest('button')) {
          const menu = event.currentTarget.closest('details');
          menu?.removeAttribute('open');
          menu?.querySelector('summary')?.focus();
        }
      }}>
        {label === 'Import' ? <button type="button" className="btn" onClick={files.onLoad} title="Load Schematic JSON">Import JSON</button> : <>
          <button type="button" className="btn" onClick={files.onSave} title="Save / Download Schematic JSON">Save JSON</button>
          <button type="button" className="btn" onClick={files.onSvg} title="Download Vector SVG File">Export SVG</button>
          <button type="button" className="btn" onClick={files.onPng} title="Export as High-Resolution PNG" disabled={files.exportingPng} aria-busy={files.exportingPng}>Export PNG</button>
        </>}
      </div>
    </details>)}
    <button type="button" className="btn" title="View circuit netlist" onClick={() => dispatch({ type: 'showNetlist' })}>Netlist</button>
    <div className="toolbar-status">{status}</div>
    </Header>
  </div>;
}
