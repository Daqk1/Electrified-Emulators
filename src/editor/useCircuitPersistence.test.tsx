import { StrictMode, type PropsWithChildren } from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorProvider, useEditor } from '../state/EditorProvider';
import { part } from '../test/coreHelpers';
import { useCircuitPersistence } from './useCircuitPersistence';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => { resolve = yes; });
  return { promise, resolve };
}
const empty = { components: [], wires: [] };
const original = { components: [part()], wires: [] };
const edited = { components: [part({ value: '220' })], wires: [] };
const response = (data: unknown, status = 200) => ({ ok: status < 400, status, json: async () => data });
function mockApi(saved: unknown = { circuit: original, revision: 4 }) {
  return vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) =>
    init?.method === 'PUT'
      ? response({ revision: JSON.parse(init.body as string).revision + 1 })
      : response(saved));
}
function mount(wrapper = EditorProvider) {
  return renderHook(() => {
    const state = useEditor();
    return { state, ...useCircuitPersistence(state.circuit, state.dispatch, 7, state.getSnapshot) };
  }, { wrapper });
}
async function settle() { await act(async () => {}); }
async function tick(ms: number) { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); }

beforeEach(() => {
  vi.useFakeTimers();
  window.history.replaceState(null, '', '/editor?projectId=personal');
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('circuit autosave lifecycle', () => {
  it('loads an existing circuit without writing it back, and saves the latest debounced edit', async () => {
    const fetchMock = mockApi(); vi.stubGlobal('fetch', fetchMock);
    const { result } = mount(); await settle();
    await tick(800);
    expect(result.current.state.circuit).toEqual(original);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    act(() => result.current.state.dispatch({ type: 'loadCircuit', circuit: edited }));
    await tick(500);
    act(() => result.current.state.dispatch({ type: 'updateComponent', id: 'r1', fields: { value: '330' } }));
    await tick(749); expect(fetchMock).toHaveBeenCalledTimes(1);
    await tick(1);
    expect(JSON.parse(fetchMock.mock.calls[1]![1]!.body as string)).toMatchObject({
      revision: 4, circuit: { components: [{ value: '330' }] },
    });
    expect(result.current.saveStatus).toBe('saved');
  });

  it('serializes requests and drains the newest queued edit before flush resolves', async () => {
    const firstSave = deferred<ReturnType<typeof response>>();
    const fetchMock = mockApi();
    fetchMock.mockImplementationOnce(async () => response({ circuit: original, revision: 4 }));
    fetchMock.mockImplementationOnce(() => firstSave.promise);
    vi.stubGlobal('fetch', fetchMock);
    const { result } = mount(); await settle();
    act(() => result.current.state.dispatch({ type: 'loadCircuit', circuit: edited }));
    await tick(750);
    act(() => result.current.state.dispatch({ type: 'updateComponent', id: 'r1', fields: { value: '470' } }));
    await tick(1000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    let flushed = false;
    let saving!: Promise<void>;
    act(() => { saving = result.current.flush().then(() => { flushed = true; }); });
    expect(flushed).toBe(false);
    await act(async () => { firstSave.resolve(response({ revision: 5 })); await saving; });
    const put = fetchMock.mock.calls[2]![1]!;
    expect(JSON.parse(put.body as string)).toMatchObject({ revision: 5, circuit: { components: [{ value: '470' }] } });
    expect(put.signal).toBeUndefined();
    expect(result.current.saveStatus).toBe('saved');
    expect(flushed).toBe(true);
  });

  it('warns before closing while dirty, flushes immediately, and stops warning once saved', async () => {
    const save = deferred<ReturnType<typeof response>>();
    const fetchMock = mockApi();
    fetchMock.mockImplementationOnce(async () => response({ circuit: original, revision: 4 }));
    fetchMock.mockImplementationOnce(() => save.promise);
    vi.stubGlobal('fetch', fetchMock);
    const { result } = mount(); await settle();
    act(() => result.current.state.dispatch({ type: 'loadCircuit', circuit: edited }));
    const closing = new Event('beforeunload', { cancelable: true });
    act(() => { window.dispatchEvent(closing); });
    expect(closing.defaultPrevented).toBe(true);
    expect(fetchMock.mock.calls[1]![1]).toMatchObject({ keepalive: true, method: 'PUT' });
    await act(async () => { save.resolve(response({ revision: 5 })); });
    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);
  });

  it('flushes an edit on unmount and finishes queued changes behind an in-flight request', async () => {
    const save = deferred<ReturnType<typeof response>>();
    const fetchMock = mockApi();
    fetchMock.mockImplementationOnce(async () => response({ circuit: original, revision: 4 }));
    fetchMock.mockImplementationOnce(() => save.promise);
    vi.stubGlobal('fetch', fetchMock);
    const { result, unmount } = mount(); await settle();
    act(() => result.current.state.dispatch({ type: 'loadCircuit', circuit: edited }));
    await tick(750);
    act(() => result.current.state.dispatch({ type: 'loadCircuit', circuit: empty }));
    unmount();
    await act(async () => { save.resolve(response({ revision: 5 })); });
    expect(JSON.parse(fetchMock.mock.calls[2]![1]!.body as string)).toMatchObject({ revision: 5, circuit: empty });
  });

  it('starts a pending debounced save immediately on unmount', async () => {
    const fetchMock = mockApi(); vi.stubGlobal('fetch', fetchMock);
    const { result, unmount } = mount(); await settle();
    act(() => result.current.state.dispatch({ type: 'loadCircuit', circuit: edited }));
    unmount(); await settle();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[1]![1]!.body as string).circuit).toEqual(edited);
  });

  it('reports a failed initial load, prevents writes, and recovers after retry', async () => {
    const fetchMock = mockApi(); fetchMock.mockRejectedValueOnce(new Error('Offline'));
    vi.stubGlobal('fetch', fetchMock);
    const { result } = mount(); await settle();
    expect(result.current.saveStatus).toBe('load-failed');
    await expect(result.current.flush()).rejects.toThrow('Load the saved circuit');
    await tick(6000); expect(fetchMock).toHaveBeenCalledTimes(1);
    act(() => result.current.retryLoad()); await settle();
    expect(result.current.state.circuit).toEqual(original);
    act(() => result.current.state.dispatch({ type: 'loadCircuit', circuit: edited }));
    await tick(750);
    expect(result.current.saveStatus).toBe('saved');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('does not replace a command that races with the initial load', async () => {
    const load = deferred<ReturnType<typeof response>>();
    const fetchMock = mockApi(); fetchMock.mockImplementationOnce(() => load.promise);
    vi.stubGlobal('fetch', fetchMock);
    const { result } = mount();
    act(() => result.current.state.dispatch({ type: 'loadCircuit', circuit: edited }));
    await act(async () => { load.resolve(response({ circuit: original, revision: 4 })); });
    expect(result.current.state.circuit).toEqual(edited);
    expect(result.current.saveStatus).toBe('load-failed');
    await tick(800); expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('stops writes on a revision conflict instead of overwriting a newer server copy', async () => {
    const fetchMock = mockApi();
    fetchMock.mockImplementationOnce(async () => response({ circuit: original, revision: 4 }));
    fetchMock.mockImplementationOnce(async () => response({}, 409));
    vi.stubGlobal('fetch', fetchMock);
    const { result } = mount(); await settle();
    act(() => result.current.state.dispatch({ type: 'loadCircuit', circuit: edited }));
    await tick(750);
    expect(result.current.saveStatus).toBe('conflict');
    act(() => result.current.state.dispatch({ type: 'loadCircuit', circuit: empty }));
    await tick(6000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.current.saveStatus).toBe('conflict');
    act(() => result.current.state.dispatch({ type: 'loadCircuit', circuit: original }));
    await expect(result.current.flush()).rejects.toThrow('another editor');
    expect(result.current.saveStatus).toBe('conflict');
  });

  it('saves large circuits without exceeding the browser keepalive body limit', async () => {
    const fetchMock = mockApi(); vi.stubGlobal('fetch', fetchMock);
    const { result } = mount(); await settle();
    act(() => result.current.state.dispatch({ type: 'updateComponent', id: 'r1', fields: { label: 'R'.repeat(70 * 1024) } }));
    await tick(750);
    expect(fetchMock.mock.calls[1]![1]!.keepalive).toBe(false);
    expect(result.current.saveStatus).toBe('saved');
  });

  it('returns to saved if an edit is reverted before the debounce fires', async () => {
    const fetchMock = mockApi(); vi.stubGlobal('fetch', fetchMock);
    const { result } = mount(); await settle();
    act(() => result.current.state.dispatch({ type: 'loadCircuit', circuit: edited }));
    act(() => result.current.state.dispatch({ type: 'loadCircuit', circuit: original }));
    await tick(800);
    expect(result.current.saveStatus).toBe('saved');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('loads correctly under StrictMode and treats older documents as revision zero', async () => {
    function StrictProvider({ children }: PropsWithChildren) { return <StrictMode><EditorProvider>{children}</EditorProvider></StrictMode>; }
    const fetchMock = mockApi({ circuit: original }); vi.stubGlobal('fetch', fetchMock);
    const { result } = mount(StrictProvider); await settle();
    act(() => result.current.state.dispatch({ type: 'loadCircuit', circuit: edited }));
    await tick(750);
    const puts = fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT');
    expect(puts).toHaveLength(1);
    expect(JSON.parse(puts[0]![1]!.body as string).revision).toBe(0);
    expect(result.current.saveStatus).toBe('saved');
  });
});
