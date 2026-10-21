import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  PM_BASE,
  ProjectListSchema,
  pmQuery,
  pmRequest,
} from '../../lib/projectsApi';

import type { Project } from '../../lib/projectsApi';

import {
  downloadTeamWorkEvidence,
  teamWorkOperation,
  uploadTeamWorkEvidence,
} from '../../lib/teamWorkApi';

import './teamWork.css';

type Props = {
  businessName: string;
  currentUserId: number;
  permissions: string[];
  roles: string[];
};

type Task = {
  task_id: number;
  project_id: number;
  task_title: string;
  description: string | null;
  assignment_note?: string | null;
  status: string;
  priority: string;
  due_date: string | null;
  project_name?: string | null;
  employee_name?: string | null;
  assigned_user_id: number | null;
  review_manager_user_id: number | null;
  overdue?: boolean | null;
};

type Person = {
  user_id: number;
  first_name: string;
  last_name: string;
  email: string;
  can_be_employee: boolean;
  can_be_manager: boolean;
  active_manager_user_id: number | null;
};

type Submission = {
  task_completion_submission_id: number;
  task_id: number;
  employee_user_id: number;
  manager_user_id: number;
  version_number: number;
  status: 'draft' | 'submitted' | 'returned' | 'approved';
  completion_note: string | null;
  submitted_at: string | null;
  updated_at: string;
  task_title?: string;
  project_name?: string;
  employee_name?: string;
  evidence_count?: number;
};

type Evidence = {
  task_completion_evidence_id: number;
  file_name: string;
  file_type: string;
  byte_size: number;
  employee_note: string | null;
  uploaded_at: string | null;
};

type EventItem = {
  event_type: string;
  event_summary: string;
  created_at: string;
};

type SubmissionDetail = {
  submission: Submission;
  task: Task;
  evidence: Evidence[];
  review: {
    decision: 'approved' | 'returned';
    feedback: string | null;
    reviewed_at: string;
  } | null;
  events: EventItem[];
};

type AssignmentForm = {
  project_id: string;
  employee_user_id: string;
  manager_user_id: string;
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  due_date: string;
  assignment_note: string;
};

const emptyAssignment: AssignmentForm = {
  project_id: '',
  employee_user_id: '',
  manager_user_id: '',
  title: '',
  description: '',
  priority: 'medium',
  due_date: '',
  assignment_note: '',
};

const acceptedTypes = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/png',
  'image/jpeg',
]);

function fileType(file: File): string | null {
  if (acceptedTypes.has(file.type)) return file.type;

  const name = file.name.toLowerCase();

  if (name.endsWith('.pdf')) return 'application/pdf';

  if (name.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }

  if (name.endsWith('.png')) return 'image/png';

  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) {
    return 'image/jpeg';
  }

  return null;
}

function statusLabel(value: string): string {
  const labels: Record<string, string> = {
    todo: 'To do',
    in_progress: 'In progress',
    in_review: 'Awaiting review',
    done: 'Approved',
    cancelled: 'Cancelled',
    draft: 'Draft',
    submitted: 'Awaiting review',
    returned: 'Returned for changes',
    approved: 'Approved',
  };

  return labels[value] ?? value.replaceAll('_', ' ');
}

function displayDate(value: string | null | undefined): string {
  if (!value) return 'No due date';

  const date = new Date(`${value.slice(0, 10)}T00:00:00`);

  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('en-ZA', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(date);
}

function errorText(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'The request could not be completed.';
}

export default function TeamWorkPage({
  businessName,
  currentUserId,
  permissions,
  roles,
}: Props) {
  const canManage = permissions.includes('team_work.manage');
  const canSubmit = permissions.includes('team_work.submit');
  const canReview = permissions.includes('team_work.review');
  const isOwner = roles.includes('Business Owner');

  const [view, setView] = useState<'tasks' | 'reviews'>('tasks');
  const [tasksExpanded, setTasksExpanded] =
    useState(true);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [reviews, setReviews] = useState<Submission[]>([]);
  const [detail, setDetail] = useState<SubmissionDetail | null>(null);
  const [form, setForm] = useState<AssignmentForm>(emptyAssignment);
  const [completionNote, setCompletionNote] = useState('');
  const [feedback, setFeedback] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [evidenceNote, setEvidenceNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const managers = useMemo(
    () =>
      people.filter(
        (person) =>
          person.can_be_manager &&
          person.user_id !== currentUserId,
      ),
    [currentUserId, people],
  );

  const availableEmployees = useMemo(
    () =>
      people.filter(
        (person) =>
          person.can_be_employee &&
          person.active_manager_user_id === currentUserId,
      ),
    [currentUserId, people],
  );

  const canAssign = isOwner
    ? Boolean(
        form.manager_user_id &&
          form.project_id &&
          form.title.trim() &&
          form.assignment_note.trim(),
      )
    : Boolean(
        form.employee_user_id &&
          form.project_id &&
          form.title.trim() &&
          form.assignment_note.trim(),
      );

  const refresh = useCallback(async () => {
    setError(null);

    const [taskResult, submissionResult] = await Promise.all([
      teamWorkOperation<{ tasks?: Task[] }>(
        'task.list',
        { limit: 100, offset: 0 },
      ),
      teamWorkOperation<{ submissions?: Submission[] }>(
        'submission.list',
        { limit: 100, offset: 0 },
      ),
    ]);

    setTasks(Array.isArray(taskResult.tasks) ? taskResult.tasks : []);
    setSubmissions(
      Array.isArray(submissionResult.submissions)
        ? submissionResult.submissions
        : [],
    );

    if (canReview) {
      const reviewResult = await teamWorkOperation<{
        reviews?: Submission[];
      }>('review.queue', { limit: 100, offset: 0 });

      setReviews(
        Array.isArray(reviewResult.reviews)
          ? reviewResult.reviews
          : [],
      );
    } else {
      setReviews([]);
    }

        if (canManage) {
          const peopleResult =
            await teamWorkOperation<{
              people?: Person[];
            }>(
              'people.list',
              {
                limit: 100,
                offset: 0,
              },
            );

          setPeople(
            Array.isArray(
              peopleResult.people,
            )
              ? peopleResult.people
              : [],
          );

          const projectResult =
            await pmRequest(
              pmQuery(
                `${PM_BASE}/projects`,
                {
                  limit: 100,
                  offset: 0,
                },
              ),
              ProjectListSchema,
            );

          setProjects(
            projectResult.projects.filter(
              (project) =>
                project.status ===
                  'active' ||
                project.status ===
                  'planned',
            ),
          );
        }
      }, [canManage, canReview]);

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);

      try {
        await refresh();
      } catch (cause) {
        if (active) setError(errorText(cause));
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [refresh]);

  const latestSubmissionByTask = useMemo(() => {
    const map = new Map<number, Submission>();

    for (const item of submissions) {
      const current = map.get(item.task_id);

      if (!current || item.version_number > current.version_number) {
        map.set(item.task_id, item);
      }
    }

    return map;
  }, [submissions]);

  async function loadSubmission(submissionId: number) {
    const result = await teamWorkOperation<SubmissionDetail>(
      'submission.get',
      {
        task_completion_submission_id: submissionId,
      },
    );

    setDetail(result);
    setCompletionNote(result.submission.completion_note ?? '');
    setFeedback(result.review?.feedback ?? '');
  }

  async function openDraft(task: Task) {
    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      const result = await teamWorkOperation<{
        submission: Submission;
      }>('submission.open', { task_id: task.task_id });

      await loadSubmission(
        result.submission.task_completion_submission_id,
      );
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function openReview(submission: Submission) {
    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      await loadSubmission(submission.task_completion_submission_id);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft() {
    if (!detail) return;

    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      await teamWorkOperation(
        'submission.save',
        {
          task_completion_submission_id:
            detail.submission.task_completion_submission_id,
          completion_note: completionNote.trim(),
        },
      );

      await loadSubmission(
        detail.submission.task_completion_submission_id,
      );

      setNotice('Your completion note was saved.');
      await refresh();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function uploadEvidence() {
    if (!detail || !file) return;

    const type = fileType(file);

    if (!type) {
      setError('Choose a PDF, DOCX, PNG, or JPEG file.');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setError('The file must be 10 MiB or smaller.');
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      const normalizedFile = new File([file], file.name, { type });

      await uploadTeamWorkEvidence(
        detail.submission.task_completion_submission_id,
        normalizedFile,
        evidenceNote.trim(),
      );

      await loadSubmission(
        detail.submission.task_completion_submission_id,
      );

      setFile(null);
      setEvidenceNote('');
      setNotice('Evidence was attached to this draft.');
      await refresh();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function submitForReview() {
    if (!detail) return;

    if (detail.evidence.length === 0) {
      setError('Attach at least one evidence file before submitting.');
      return;
    }

    if (!completionNote.trim()) {
      setError('Add a completion note before submitting.');
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      await teamWorkOperation(
        'submission.save',
        {
          task_completion_submission_id:
            detail.submission.task_completion_submission_id,
          completion_note: completionNote.trim(),
        },
      );

      await teamWorkOperation(
        'submission.submit',
        {
          task_completion_submission_id:
            detail.submission.task_completion_submission_id,
        },
      );

      setDetail(null);
      setNotice('Your work was sent for review.');
      await refresh();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function decide(decision: 'approved' | 'returned') {
    if (!detail) return;

    if (decision === 'returned' && !feedback.trim()) {
      setError('Explain what needs to be corrected before returning it.');
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      await teamWorkOperation(
        'review.decide',
        {
          task_completion_submission_id:
            detail.submission.task_completion_submission_id,
          decision,
          feedback: feedback.trim() || null,
        },
      );

      setDetail(null);
      setNotice(
        decision === 'approved'
          ? 'The task was approved.'
          : 'The task was returned to the employee with feedback.',
      );

      await refresh();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function assignTask(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!canAssign || busy) return;

    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      const commonInput = {
        project_id: Number(form.project_id),
        title: form.title.trim(),
        description: form.description.trim() || null,
        priority: form.priority,
        due_date: form.due_date || null,
        estimated_minutes: null,
        assignment_note: form.assignment_note.trim(),
      };

      if (isOwner) {
        await teamWorkOperation(
          'task.assign_to_manager',
          {
            ...commonInput,
            manager_user_id: Number(form.manager_user_id),
          },
        );
      } else {
        await teamWorkOperation(
          'task.assign',
          {
            ...commonInput,
            employee_user_id: Number(form.employee_user_id),
          },
        );
      }

      setForm(emptyAssignment);
      setNotice(
        isOwner
          ? 'The task was assigned to the manager.'
          : 'The task was assigned to the employee.',
      );

      await refresh();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  function closeDetail() {
    setDetail(null);
    setFeedback('');
  }

  return (
    <main className="team-work">
      <header className="team-work__header">
        <div>
          <p className="team-work__eyebrow">Relationships</p>
          <h1>Team Work</h1>
          <p className="team-work__subtitle">{businessName}</p>
        </div>

        <button
          className="team-work__refresh"
          type="button"
          disabled={loading || busy}
          onClick={() => {
            void refresh().catch((cause) => setError(errorText(cause)));
          }}
        >
          Refresh
        </button>
      </header>

      <p className="team-work__intro">
        Assign work, submit evidence, and review completed tasks.
      </p>

      {error ? (
        <p
          className="team-work__message team-work__message--error"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      {notice ? (
        <p
          className="team-work__message team-work__message--success"
          role="status"
        >
          {notice}
        </p>
      ) : null}

      <nav className="team-work__tabs" aria-label="Team Work views">
        <button
          type="button"
          className={view === 'tasks' ? 'is-active' : ''}
          aria-pressed={view === 'tasks'}
          onClick={() => setView('tasks')}
        >
          Tasks
        </button>

        {canReview ? (
          <button
            type="button"
            className={view === 'reviews' ? 'is-active' : ''}
            aria-pressed={view === 'reviews'}
            onClick={() => setView('reviews')}
          >
            Awaiting review
            {reviews.length > 0 ? (
              <span className="team-work__count">{reviews.length}</span>
            ) : null}
          </button>
        ) : null}
      </nav>

      {canManage && view === 'tasks' ? (
        <form className="team-work__assign" onSubmit={assignTask}>
          <div className="team-work__section-heading">
            <div>
              <h2>Assign a task</h2>
              <p>
                {isOwner
                  ? 'Assign the task to a manager. Managers assign work to their employees.'
                  : 'Assign work to an employee who reports directly to you.'}
              </p>
            </div>
          </div>

          <div className="team-work__form-grid">
            {isOwner ? (
              <label>
                Manager
                <select
                  required
                  value={form.manager_user_id}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      manager_user_id: event.target.value,
                    })
                  }
                >
                  <option value="">Choose a manager</option>
                  {managers.map((person) => (
                    <option key={person.user_id} value={person.user_id}>
                      {person.first_name} {person.last_name}
                    </option>
                  ))}
                </select>
                {managers.length === 0 ? (
                  <small>
                    No eligible managers are available for task assignment.
                  </small>
                ) : null}
              </label>
            ) : (
              <label>
                Employee
                <select
                  required
                  value={form.employee_user_id}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      employee_user_id: event.target.value,
                    })
                  }
                >
                  <option value="">Choose an employee</option>
                  {availableEmployees.map((person) => (
                    <option key={person.user_id} value={person.user_id}>
                      {person.first_name} {person.last_name}
                    </option>
                  ))}
                </select>
                {availableEmployees.length === 0 ? (
                  <small>
                    No employees assigned to you are available for task
                    assignment.
                  </small>
                ) : null}
              </label>
            )}

            <label>
              Existing project
              <select
                required
                value={form.project_id}
                onChange={(event) =>
                  setForm({ ...form, project_id: event.target.value })
                }
              >
                <option value="">Choose a project</option>
                {projects.map((project) => (
                  <option key={project.project_id} value={project.project_id}>
                    {project.project_name}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Task title
              <input
                required
                maxLength={200}
                value={form.title}
                onChange={(event) =>
                  setForm({ ...form, title: event.target.value })
                }
              />
            </label>

            <label>
              Priority
              <select
                value={form.priority}
                onChange={(event) =>
                  setForm({
                    ...form,
                    priority: event.target.value as AssignmentForm['priority'],
                  })
                }
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </label>

            <label>
              Due date
              <input
                type="date"
                value={form.due_date}
                onChange={(event) =>
                  setForm({ ...form, due_date: event.target.value })
                }
              />
            </label>

            <label className="team-work__wide">
              Instructions for the assignee
              <textarea
                maxLength={4000}
                required
                rows={3}
                value={form.assignment_note}
                onChange={(event) =>
                  setForm({ ...form, assignment_note: event.target.value })
                }
              />
            </label>

            <label className="team-work__wide">
              Additional task details
              <textarea
                maxLength={10000}
                rows={3}
                value={form.description}
                onChange={(event) =>
                  setForm({ ...form, description: event.target.value })
                }
              />
            </label>
          </div>

          <button
            className="team-work__primary"
            type="submit"
            disabled={busy || !canAssign}
          >
            {busy ? 'Assigning…' : 'Assign task'}
          </button>
        </form>
      ) : null}

      {loading ? (
        <p className="team-work__empty">Loading Team Work…</p>
      ) : view === 'reviews' && canReview ? (
        <section className="team-work__list" aria-label="Review queue">
          <h2>Awaiting your review</h2>

          {reviews.length === 0 ? (
            <p className="team-work__empty">
              No tasks are waiting for review.
            </p>
          ) : (
            reviews.map((item) => (
              <button
                className="team-work__row"
                type="button"
                key={item.task_completion_submission_id}
                onClick={() => void openReview(item)}
              >
                <span>
                  <strong>{item.task_title ?? `Task ${item.task_id}`}</strong>
                  <small>
                    {item.employee_name ?? 'Employee'} · Version{' '}
                    {item.version_number}
                  </small>
                </span>

                <span className="team-work__row-meta">
                  {item.evidence_count ?? 0} evidence file(s)
                  <b>{statusLabel(item.status)}</b>
                </span>
              </button>
            ))
          )}
        </section>
      ) : (
        <section
          className="team-work__list"
          aria-label={
            canManage
              ? 'Assigned work'
              : 'Your tasks'
          }
        >
          <header className="team-work__list-header">
            <div className="team-work__list-heading">
              <h2>
                {canManage
                  ? 'Assigned work'
                  : 'Your tasks'}
              </h2>

              <p>
                {tasks.length === 0
                  ? 'No tasks'
                  : `${tasks.length} ${
                    tasks.length === 1
                      ? 'task'
                      : 'tasks'
                  }`}
              </p>
            </div>

            <button
              type="button"
              className="team-work__collapse-button"
              aria-expanded={tasksExpanded}
              aria-controls="team-work-task-list"
              onClick={() =>
                setTasksExpanded(
                  (current) => !current,
                )
              }
            >
              {tasksExpanded
                ? 'Hide tasks'
                : 'Show tasks'}
            </button>
          </header>

          {tasksExpanded ? (
            <div
              id="team-work-task-list"
              className="team-work__task-list"
            >
              {tasks.length === 0 ? (
                <p className="team-work__empty">
                  No tasks are available yet.
                </p>
              ) : (
                tasks.map((task) => {
                  const latest =
                    latestSubmissionByTask.get(
                      task.task_id,
                    );

                  const canStart =
                    canSubmit &&
                    task.assigned_user_id ===
                      currentUserId &&
                    task.status !== 'done' &&
                    task.status !== 'cancelled' &&
                    (!latest ||
                      latest.status ===
                        'returned' ||
                      latest.status === 'draft');

                  return (
                    <article
                      className="team-work__row"
                      key={task.task_id}
                    >
                      <span>
                        <strong>
                          {task.task_title}
                        </strong>

                        <small>
                          {task.project_name ??
                            'Project'}
                          {' · '}
                          {task.employee_name ??
                            'Assigned to you'}

                          {task.due_date
                            ? ` · Due ${displayDate(
                                task.due_date,
                              )}`
                            : ''}
                        </small>

                        {task.assignment_note?.trim() ? (
                          <small className="team-work__instructions">
                            <strong>
                              Instructions:
                            </strong>{' '}
                            {task.assignment_note}
                          </small>
                        ) : null}
                      </span>

                      <span className="team-work__row-meta">
                        <b
                          className={`team-work__status team-work__status--${task.status}`}
                        >
                          {statusLabel(
                            latest?.status ??
                              task.status,
                          )}
                        </b>

                        {canStart ? (
                          <button
                            type="button"
                            className="team-work__small-button"
                            disabled={busy}
                            onClick={() =>
                              void openDraft(task)
                            }
                          >
                            {latest?.status ===
                            'returned'
                              ? 'Resubmit work'
                              : latest?.status ===
                                  'draft'
                                ? 'Continue submission'
                                : 'Submit completion'}
                          </button>
                        ) : null}
                      </span>
                    </article>
                  );
                })
              )}
            </div>
          ) : null}
        </section>
      )}

      {detail ? (
        <div className="team-work__overlay" role="presentation">
          <section
            className="team-work__drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="team-work-detail-title"
          >
            <header className="team-work__drawer-header">
              <div>
                <p className="team-work__eyebrow">
                  {detail.submission.status === 'submitted'
                    ? 'Review submission'
                    : 'Completion submission'}
                </p>

                <h2 id="team-work-detail-title">
                  {detail.task.task_title}
                </h2>

                <p>
                  Version {detail.submission.version_number} ·{' '}
                  {statusLabel(detail.submission.status)}
                </p>
              </div>

              <button
                type="button"
                className="team-work__close"
                onClick={closeDetail}
                aria-label="Close task details"
              >
                ×
              </button>
            </header>

            {detail.task.assignment_note?.trim() ? (
              <div className="team-work__record">
                <h3>Instructions for this task</h3>
                <p>{detail.task.assignment_note}</p>
              </div>
            ) : null}

            {detail.task.description ? (
              <div className="team-work__record">
                <h3>Additional task details</h3>
                <p>{detail.task.description}</p>
              </div>
            ) : null}

            {canSubmit && detail.submission.status === 'draft' ? (
              <>
                <label className="team-work__block-label">
                  Completion note
                  <textarea
                    rows={5}
                    maxLength={5000}
                    value={completionNote}
                    onChange={(event) =>
                      setCompletionNote(event.target.value)
                    }
                  />
                </label>

                <div className="team-work__upload">
                  <label>
                    Evidence file
                    <input
                      type="file"
                      accept=".pdf,.docx,.png,.jpg,.jpeg"
                      onChange={(event) =>
                        setFile(event.target.files?.[0] ?? null)
                      }
                    />
                  </label>

                  <label>
                    Evidence note
                    <input
                      maxLength={3000}
                      value={evidenceNote}
                      onChange={(event) =>
                        setEvidenceNote(event.target.value)
                      }
                      placeholder="Optional: explain what this file shows"
                    />
                  </label>

                  <button
                    type="button"
                    className="team-work__small-button"
                    disabled={busy || !file}
                    onClick={() => void uploadEvidence()}
                  >
                    Attach evidence
                  </button>
                </div>

                <div className="team-work__drawer-actions">
                  <button
                    type="button"
                    className="team-work__secondary"
                    disabled={busy || !completionNote.trim()}
                    onClick={() => void saveDraft()}
                  >
                    Save note
                  </button>

                  <button
                    type="button"
                    className="team-work__primary"
                    disabled={
                      busy ||
                      !completionNote.trim() ||
                      detail.evidence.length === 0
                    }
                    onClick={() => void submitForReview()}
                  >
                    Send for review
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="team-work__record">
                  <h3>Employee completion note</h3>
                  <p>
                    {detail.submission.completion_note ||
                      'No note provided.'}
                  </p>
                </div>

                {detail.review ? (
                  <div className="team-work__record">
                    <h3>Manager feedback</h3>
                    <p>
                      {detail.review.feedback ||
                        'Approved without additional feedback.'}
                    </p>
                  </div>
                ) : null}

                {canReview && detail.submission.status === 'submitted' ? (
                  <>
                    <label className="team-work__block-label">
                      Feedback for the employee
                      <textarea
                        rows={4}
                        maxLength={5000}
                        value={feedback}
                        onChange={(event) =>
                          setFeedback(event.target.value)
                        }
                        placeholder="Required when returning work"
                      />
                    </label>

                    <div className="team-work__drawer-actions">
                      <button
                        type="button"
                        className="team-work__secondary"
                        disabled={busy || !feedback.trim()}
                        onClick={() => void decide('returned')}
                      >
                        Return for changes
                      </button>

                      <button
                        type="button"
                        className="team-work__primary"
                        disabled={busy}
                        onClick={() => void decide('approved')}
                      >
                        Approve task
                      </button>
                    </div>
                  </>
                ) : null}
              </>
            )}

            <section className="team-work__evidence">
              <h3>Evidence</h3>

              {detail.evidence.length === 0 ? (
                <p>No evidence is attached.</p>
              ) : (
                detail.evidence.map((item) => (
                  <div
                    className="team-work__evidence-row"
                    key={item.task_completion_evidence_id}
                  >
                    <span>
                      <strong>{item.file_name}</strong>
                      <small>{item.employee_note || 'Evidence file'}</small>
                    </span>

                    <button
                      type="button"
                      className="team-work__small-button"
                      onClick={() =>
                        void downloadTeamWorkEvidence(
                          item.task_completion_evidence_id,
                          item.file_name,
                        ).catch((cause) => setError(errorText(cause)))
                      }
                    >
                      Download
                    </button>
                  </div>
                ))
              )}
            </section>

            <section className="team-work__history">
              <h3>Activity</h3>

              {detail.events.length === 0 ? (
                <p>No activity recorded yet.</p>
              ) : (
                detail.events.map((item, index) => (
                  <p key={`${item.event_type}-${index}`}>
                    <strong>{statusLabel(item.event_type)}</strong>
                    <span>{item.event_summary}</span>
                  </p>
                ))
              )}
            </section>
          </section>
        </div>
      ) : null}
    </main>
  );
}