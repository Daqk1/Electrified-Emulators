import { useEffect, useState } from "react";

interface Assignment {
  assignmentName: string;
  description?: string;
  dueAt?: string;
  pointsPossible?: number;
  submissionType?: string;
  status?: string;
  submittedAt?: string;
}

export function AssignmentDetails({ assignmentId, userId }: {
  assignmentId: number | undefined;
  userId: number | undefined;
}) {
  const [assignment, setAssignment] = useState<Assignment | null>(null);
  const [error, setError] = useState("");
  const hasAssignment = Number.isInteger(assignmentId);
  const hasUser = Number.isInteger(userId);

  useEffect(() => {
    if (!hasAssignment || !hasUser) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(
          `http://localhost:5001/api/assignment-details/${assignmentId}/${userId}`,
          { signal: controller.signal },
        );
        if (!response.ok) {
          throw new Error(response.status === 404 ? "Assignment not found." : "Unable to load assignment details.");
        }
        const data: Assignment = await response.json();
        if (!controller.signal.aborted) setAssignment(data);
      } catch (error) {
        if (!controller.signal.aborted) {
          setError(error instanceof Error ? error.message : "Unable to load assignment details.");
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [assignmentId, userId, hasAssignment, hasUser]);

  if (!hasAssignment) return <p className="inspector-empty">No assignment linked to this project.</p>;
  if (!hasUser) return <p className="inspector-empty">Sign in to view assignment details.</p>;
  if (error) return <p role="alert">{error}</p>;
  if (!assignment) return <p role="status">Loading assignment details…</p>;

  return <section className="inspector-content" aria-label="Assignment details">
    <h2 className="section-title">{assignment.assignmentName}</h2>
    <p className="assignment-description">{assignment.description || "No instructions provided."}</p>
    <div className="property-row"><span className="prop-label">Due:</span><span className="prop-value">{assignment.dueAt ? new Date(assignment.dueAt).toLocaleString() : "No due date"}</span></div>
    <div className="property-row"><span className="prop-label">Points:</span><span className="prop-value">{assignment.pointsPossible ?? "Not specified"}</span></div>
    {assignment.submissionType && <div className="property-row"><span className="prop-label">Submission:</span><span className="prop-value">{assignment.submissionType}</span></div>}
    {assignment.status && <div className="property-row"><span className="prop-label">Status:</span><span className="prop-value">{assignment.status}</span></div>}
    {assignment.submittedAt && <div className="property-row"><span className="prop-label">Submitted:</span><span className="prop-value">{new Date(assignment.submittedAt).toLocaleString()}</span></div>}
  </section>;
}
