import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { circuitWithRoute } from '../test/coreHelpers';
import { EditorProvider, useEditor } from '../state/EditorProvider';
import { Editor } from './Editor';

let api: ReturnType<typeof useEditor>;
function Harness() { api = useEditor(); return <Editor />; }
function mount(query = '') {
  window.history.replaceState(null, '', `/editor${query}`);
  return render(<EditorProvider><Harness /></EditorProvider>);
}
function load() { act(() => api.dispatch({ type: 'loadCircuit', circuit: circuitWithRoute() })); }
function select(id: string, type: 'component' | 'wire' = 'component') {
  act(() => api.dispatch({ type: 'selectElement', selection: { type, id } }));
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => { resolve = yes; });
  return { promise, resolve };
}
const assignment = {
  assignmentName: 'Series circuit', description: 'Connect two resistors.', dueAt: '2026-12-01T20:00:00Z',
  pointsPossible: 25, submissionType: 'Circuit', status: 'In progress',
};
function mockApi() {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => ({
    ok: true,
    json: async () => String(input).includes('assignment-details') ? assignment : init?.method === 'PUT' ? { revision: JSON.parse(init.body as string).revision + 1 } : null,
  }));
}

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); localStorage.clear(); sessionStorage.clear(); });

describe('simplified editor', () => {
  it('derives the inspector from selection, deletion and loading while keeping assignment details mounted', async () => {
    localStorage.setItem('userId', '7');
    const fetchMock = mockApi(); vi.stubGlobal('fetch', fetchMock);
    mount('?assignmentId=42');
    expect(await screen.findByRole('heading', { name: 'Series circuit' })).toBeVisible();
    expect(screen.getByText('Connect two resistors.')).toBeVisible();
    expect(screen.getByText('25')).toBeVisible();
    expect(screen.getByText('In progress')).toBeVisible();
    load(); select('r1');
    expect(screen.getByRole('tab', { name: 'Component Details', selected: true })).toBeVisible();
    expect(screen.getByText('Connect two resistors.')).not.toBeVisible();
    fireEvent.click(screen.getByRole('tab', { name: 'Assignment Details' }));
    expect(screen.getByText('Connect two resistors.')).toBeVisible();
    expect(screen.queryByRole('textbox', { name: 'Label' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Component Details' }));
    expect(screen.getByText('Advanced').closest('details')).not.toHaveAttribute('open');
    fireEvent.change(screen.getByLabelText('Label'), { target: { value: 'LOAD' } });
    fireEvent.change(screen.getByLabelText('Value'), { target: { value: '220Ω' } });
    expect(api.circuit.components[0]).toMatchObject({ label: 'LOAD', value: '220Ω' });
    fireEvent.click(screen.getByText('Advanced'));
    expect(screen.getByText('Pin 2 (pin2):')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /Rotate 90/ }));
    expect(api.circuit.components[0]!.rotation).toBe(90);
    select('w1', 'wire');
    expect(screen.getByRole('tab', { name: 'Assignment Details', selected: true })).toBeVisible();
    select('r1');
    act(() => api.dispatch({ type: 'selectElement', selection: null }));
    expect(screen.getByText('Connect two resistors.')).toBeVisible();
    select('r2');
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.getByRole('tab', { name: 'Assignment Details', selected: true })).toBeVisible();
    select('r1'); load();
    expect(screen.getByRole('tab', { name: 'Assignment Details', selected: true })).toBeVisible();
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('assignment-details'))).toHaveLength(1);
    expect(within(screen.getByRole('tablist')).getAllByRole('tab')).toHaveLength(2);
  });

  it('supports manually switching empty inspector tabs using the keyboard', () => {
    mount();
    const assignmentTab = screen.getByRole('tab', { name: 'Assignment Details' });
    const componentTab = screen.getByRole('tab', { name: 'Component Details' });
    assignmentTab.focus();
    fireEvent.keyDown(assignmentTab, { key: 'ArrowRight' });
    expect(componentTab).toHaveFocus();
    expect(componentTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Select a component to view and edit its properties.')).toBeVisible();
    fireEvent.keyDown(componentTab, { key: 'Home' });
    expect(assignmentTab).toHaveFocus();
    expect(screen.getByText('No assignment linked to this project.')).toBeVisible();
  });

  it('shows personal project details and hides submission without making assignment requests', () => {
    const fetchMock = mockApi(); vi.stubGlobal('fetch', fetchMock);
    mount('?projectId=personal');
    expect(screen.getByText('No assignment linked to this project.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Submit' })).toBeNull();
    expect(screen.getByRole('link', { name: /Back to Dashboard/ })).toHaveAttribute('href', '/dashboard');
    const toolbar = within(screen.getByRole('toolbar', { name: 'Schematic tools' }));
    expect(toolbar.getByRole('link', { name: 'CircuitEDU dashboard' })).toBeVisible();
    fireEvent.click(toolbar.getByRole('button', { name: 'Account menu' }));
    expect(screen.getByRole('button', { name: 'Sign Out' })).toBeVisible();
    toolbar.getByText('Import', { selector: 'summary' }).focus();
    fireEvent.click(toolbar.getByText('Import', { selector: 'summary' }));
    expect(screen.queryByRole('button', { name: 'Sign Out' })).toBeNull();
    expect(toolbar.getByRole('button', { name: 'Import JSON' })).toBeVisible();
    expect(toolbar.getByText('Export', { selector: 'summary' }).closest('details')).not.toHaveAttribute('open');
    toolbar.getByText('Export', { selector: 'summary' }).focus();
    fireEvent.click(toolbar.getByText('Export', { selector: 'summary' }));
    expect(toolbar.getByRole('button', { name: 'Save JSON' })).toBeVisible();
    expect(toolbar.getByRole('button', { name: 'Export SVG' })).toBeVisible();
    expect(toolbar.getByRole('button', { name: 'Export PNG' })).toBeVisible();
    expect(toolbar.getByText('Import', { selector: 'summary' }).closest('details')).not.toHaveAttribute('open');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('opens current and empty netlists, traps focus, blocks background shortcuts and restores focus on every dismissal', () => {
    mount();
    const trigger = screen.getByRole('button', { name: 'Netlist' });
    trigger.focus(); fireEvent.click(trigger);
    expect(screen.getByLabelText('Circuit netlist')).toHaveTextContent('No components placed.');
    expect(screen.getByRole('button', { name: 'Close netlist' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(trigger).toHaveFocus();
    load(); select('r1');
    trigger.focus(); fireEvent.click(trigger);
    expect(screen.getByLabelText('Circuit netlist')).toHaveTextContent('R1');
    const circuit = api.circuit;
    for (const key of ['Delete', 'Backspace', 'r', 'w', 'h', ' ']) fireEvent.keyDown(window, { key });
    expect(api.circuit).toBe(circuit);
    expect(api.editor.tool).toBe('select');
    const dialog = screen.getByRole('dialog', { name: 'Netlist' });
    const close = within(dialog).getByRole('button', { name: 'Close' });
    close.focus(); fireEvent.keyDown(close, { key: 'Tab' });
    const dismiss = within(dialog).getByRole('button', { name: 'Close netlist' });
    expect(dismiss).toHaveFocus();
    fireEvent.keyDown(dismiss, { key: 'Tab', shiftKey: true });
    expect(close).toHaveFocus();
    fireEvent.keyDown(close, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull(); expect(trigger).toHaveFocus();
    fireEvent.click(trigger);
    fireEvent.mouseDown(screen.getByRole('dialog').parentElement!);
    expect(screen.queryByRole('dialog')).toBeNull(); expect(trigger).toHaveFocus();
  });

  it('shows a visible submission failure and keeps the existing submission API', async () => {
    localStorage.setItem('userId', '7');
    const fetchMock = mockApi();
    fetchMock.mockImplementation(async (input, init) => ({
      ok: init?.method !== 'PATCH', json: async () => String(input).includes('assignment-details') ? assignment : init?.method === 'PUT' ? { revision: JSON.parse(init.body as string).revision + 1 } : null,
    }));
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mount('?assignmentId=42');
    const submit = screen.getByRole('button', { name: 'Submit' });
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.click(submit);
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to submit assignment.');
    expect(submit).toBeEnabled();
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:5001/api/submissions/42/7/status', expect.objectContaining({ method: 'PATCH' }));
    expect(window.location.pathname).toBe('/editor');
  });

  it('keeps autosave indicators accurate for a personal project, including failures', async () => {
    vi.useFakeTimers(); localStorage.setItem('userId', '7');
    const fetchMock = mockApi(); vi.stubGlobal('fetch', fetchMock);
    mount('?projectId=personal');
    await act(async () => {});
    expect(screen.getByRole('status')).toHaveTextContent('Saving');
    await act(async () => { await vi.advanceTimersByTimeAsync(751); });
    expect(screen.getByRole('status')).toHaveTextContent('All changes saved');
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:5001/api/circuits', expect.objectContaining({ method: 'PUT', body: expect.stringContaining('personal') }));
    fetchMock.mockRejectedValue(new Error('Offline'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    load();
    await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
    expect(screen.getByRole('status')).toHaveTextContent('Save failed');
    expect(screen.queryByRole('button', { name: 'Submit' })).toBeNull();
  });

  it('reports a missing identity on assignment submission', async () => {
    mount('?assignmentId=42');
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Sign in to submit'));
  });

  it('locks editing and shortcuts during loading and exposes a retry after a load failure', async () => {
    localStorage.setItem('userId', '7');
    const pending = deferred<{ ok: boolean; json: () => Promise<null> }>();
    const fetchMock = mockApi(); fetchMock.mockImplementationOnce(() => pending.promise);
    vi.stubGlobal('fetch', fetchMock);
    mount('?projectId=personal');
    const content = screen.getByRole('toolbar').closest('.editor-content');
    expect(content).toHaveAttribute('inert');
    expect(screen.getByRole('status')).toHaveTextContent('Loading saved circuit');
    fireEvent.keyDown(window, { key: 'w' });
    expect(api.editor.tool).toBe('select');
    await act(async () => { pending.resolve({ ok: false, json: async () => null }); });
    expect(screen.getByRole('alert')).toHaveTextContent('Editing is paused');
    expect(content).toHaveAttribute('inert');
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading' }));
    await waitFor(() => expect(content).not.toHaveAttribute('inert'));
    fireEvent.keyDown(window, { key: 'w' });
    expect(api.editor.tool).toBe('wire');
  });

  it('waits for the current circuit to save before marking an assignment submitted', async () => {
    localStorage.setItem('userId', '7');
    const pending = deferred<{ ok: boolean; json: () => Promise<{ revision: number }> }>();
    const fetchMock = mockApi();
    fetchMock.mockImplementation(async (input, init) => {
      if (init?.method === 'PUT') return pending.promise;
      return { ok: init?.method !== 'PATCH', json: async () => String(input).includes('assignment-details') ? assignment : null };
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mount('?assignmentId=42');
    const submit = screen.getByRole('button', { name: 'Submit' });
    await waitFor(() => expect(submit).toBeEnabled());
    load();
    fireEvent.click(submit);
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');
    expect(JSON.parse(put![1]!.body as string).circuit).toEqual(api.circuit);
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false);
    expect(submit).toBeDisabled();
    await act(async () => { pending.resolve({ ok: true, json: async () => ({ revision: 1 }) }); });
    await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(true));
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to submit');
  });

  it('keeps the assignment open and unsubmitted when saving fails', async () => {
    vi.useFakeTimers(); localStorage.setItem('userId', '7');
    const fetchMock = mockApi();
    fetchMock.mockImplementation(async (input, init) => ({
      ok: init?.method !== 'PUT', json: async () => String(input).includes('assignment-details') ? assignment : null,
    }));
    vi.stubGlobal('fetch', fetchMock);
    mount('?assignmentId=42'); await act(async () => {});
    load(); fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false);
    expect(screen.getByRole('alert')).toHaveTextContent('Unable to submit');
    expect(window.location.pathname).toBe('/editor');
    expect(screen.getByRole('button', { name: 'Submit' })).toBeEnabled();
  });

  it.each(['dashboard', 'sign out'])('prevents %s when pending changes cannot be saved', async (destination) => {
    vi.useFakeTimers(); localStorage.setItem('userId', '7');
    const fetchMock = mockApi();
    fetchMock.mockImplementation(async (_input, init) => ({ ok: init?.method !== 'PUT', json: async () => null }));
    vi.stubGlobal('fetch', fetchMock);
    mount('?projectId=personal'); await act(async () => {});
    load();
    if (destination === 'dashboard') fireEvent.click(screen.getByRole('link', { name: /Back to Dashboard/ }));
    else {
      fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));
      fireEvent.click(screen.getByRole('button', { name: 'Sign Out' }));
    }
    expect(localStorage.getItem('userId')).toBe('7');
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(screen.getByRole('alert')).toHaveTextContent('Unable to save your changes');
    expect(localStorage.getItem('userId')).toBe('7');
    expect(window.location.pathname).toBe('/editor');
    expect(screen.getByRole('toolbar').closest('.editor-content')).not.toHaveAttribute('inert');
  });
});
