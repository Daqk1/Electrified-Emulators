// @vitest-environment node
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from './server.js';
import CircuitSubmission from './models/CircuitSubmission.js';

vi.mock('./models/CircuitSubmission.js', () => ({ default: { findOneAndUpdate: vi.fn(), findOne: vi.fn() } }));
let server: Server;
let url: string;
beforeAll(async () => {
  server = await new Promise<Server>((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/circuits`;
});
afterAll(async () => { await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); });
beforeEach(() => vi.mocked(CircuitSubmission.findOneAndUpdate).mockReset());
const circuit = { components: [], wires: [] };
const save = (body: object) => fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

describe('circuit revision guards', () => {
  it.each([{ projectId: 'personal' }, { assignmentId: 42 }])('atomically matches and advances revisions for %j', async (target) => {
    vi.mocked(CircuitSubmission.findOneAndUpdate).mockResolvedValue({ circuit, revision: 5 });
    const result = await save({ userId: 7, ...target, circuit, revision: 4 });
    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({ revision: 5 });
    expect(CircuitSubmission.findOneAndUpdate).toHaveBeenCalledWith(
      { userId: 7, ...target, revision: 4 },
      { $inc: { revision: 1 }, $set: { userId: 7, ...target, circuit } },
      expect.objectContaining({ upsert: true, runValidators: true }),
    );
  });

  it('accepts revision zero for new circuits and legacy documents without a revision', async () => {
    vi.mocked(CircuitSubmission.findOneAndUpdate).mockResolvedValue({ circuit, revision: 1 });
    expect((await save({ userId: 7, projectId: 'personal', circuit, revision: 0 })).status).toBe(200);
    expect(CircuitSubmission.findOneAndUpdate).toHaveBeenCalledWith(
      { userId: 7, projectId: 'personal', $or: [{ revision: 0 }, { revision: { $exists: false } }] },
      expect.objectContaining({ $inc: { revision: 1 } }), expect.anything(),
    );
  });

  it('returns a conflict when a stale write hits the unique target index', async () => {
    const originalUpdate = CircuitSubmission.findOneAndUpdate;
    CircuitSubmission.findOneAndUpdate = (() => { throw new mongoose.mongo.MongoServerError({ code: 11000, message: 'Duplicate target' }); }) as typeof originalUpdate;
    try {
      const result = await save({ userId: 7, projectId: 'personal', circuit, revision: 4 });
      expect(result.status).toBe(409);
      expect(await result.json()).toMatchObject({ message: expect.stringContaining('Reload') });
    } finally {
      CircuitSubmission.findOneAndUpdate = originalUpdate;
    }
  });

  it.each([undefined, -1, 0.5, '4'])('rejects invalid or missing revision %j before writing', async (revision) => {
    expect((await save({ userId: 7, projectId: 'personal', circuit, revision })).status).toBe(400);
    expect(CircuitSubmission.findOneAndUpdate).not.toHaveBeenCalled();
  });
});
