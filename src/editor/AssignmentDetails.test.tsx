import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AssignmentDetails } from './AssignmentDetails';

afterEach(() => vi.unstubAllGlobals());

describe('assignment details', () => {
  it('loads the selected assignment for the current student', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({
      assignmentName: 'Series circuit', description: 'Connect two resistors.\nMeasure current.', pointsPossible: 0,
    }) });
    vi.stubGlobal('fetch', fetchMock);
    render(<AssignmentDetails assignmentId={42} userId={7} />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading');
    expect(await screen.findByRole('heading', { name: 'Series circuit' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:5001/api/assignment-details/42/7', expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(screen.getByText(/Connect two resistors/)).toBeInTheDocument();
    expect(screen.getByText('0')).toBeInTheDocument();
  });

  it('shows a useful empty state for personal projects without fetching', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<AssignmentDetails assignmentId={undefined} userId={7} />);
    expect(screen.getByText(/No assignment linked to this project/)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports a missing assignment', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    render(<AssignmentDetails assignmentId={42} userId={7} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Assignment not found.');
  });
});
