import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  createEmployee,
  createEmployeeInvitation,
  downloadEmployeeDocument,
  getEmployeeInvitation,
  listEmployeeDocuments,
  listEmployees,
  listManagers,
  revokeEmployeeInvitation,
  updateEmployee,
  uploadEmployeeDocument,
} from '../../lib/employeesApi';

import type {
  Employee,
  EmployeeDocument,
  EmployeeInvitation,
  EmployeeInvitationRole,
} from '../../lib/employeesApi';

import './employees.css';

type Props = {
  businessName: string;
  permissions: string[];
};

type EmployeeFormValues = {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  job_title: string;
  department: string;
  employment_status:
    Employee['employment_status'];
  start_date: string;
  manager_user_id:
    | number
    | null;
  invite_account: boolean;
  account_role:
    EmployeeInvitationRole;
};

const emptyForm:
EmployeeFormValues = {
  first_name: '',
  last_name: '',
  email: '',
  phone: '',
  job_title: '',
  department: '',
  employment_status:
    'active',
  start_date: '',
  manager_user_id:
    null,
  invite_account:
    true,
  account_role:
    'Operations Staff',
};

const acceptedTypes =
  new Set([
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/png',
    'image/jpeg',
  ]);

function employeePayload(
  form: EmployeeFormValues,
) {
  return {
    first_name:
      form.first_name,
    last_name:
      form.last_name,
    email:
      form.email,
    phone:
      form.phone,
    job_title:
      form.job_title,
    department:
      form.department,
    employment_status:
      form.employment_status,
    start_date:
      form.start_date,
    manager_user_id:
      form.manager_user_id,
  };
}

function fileType(
  file: File,
): string | null {
  if (
    acceptedTypes.has(
      file.type,
    )
  ) {
    return file.type;
  }

  const name =
    file.name.toLowerCase();

  if (
    name.endsWith('.pdf')
  ) {
    return 'application/pdf';
  }

  if (
    name.endsWith('.docx')
  ) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }

  if (
    name.endsWith('.png')
  ) {
    return 'image/png';
  }

  if (
    name.endsWith('.jpg') ||
    name.endsWith('.jpeg')
  ) {
    return 'image/jpeg';
  }

  return null;
}

function csvCell(
  value:
    | string
    | null
    | undefined,
): string {
  let text =
    value ?? '';

  if (
    /^[\t\r ]*[=+\-@]/.test(
      text,
    )
  ) {
    text = `'${text}`;
  }

  return `"${text.replaceAll(
    '"',
    '""',
  )}"`;
}

function statusLabel(
  status:
    Employee[
      'employment_status'
    ],
): string {
  if (
    status === 'on_leave'
  ) {
    return 'On leave';
  }

  if (
    status === 'terminated'
  ) {
    return 'Former';
  }

  return 'Active';
}

function invitationStatusLabel(
  invitation:
    | EmployeeInvitation
    | null,
): string {
  if (!invitation) {
    return 'No account required';
  }

  if (
    invitation.status ===
    'pending'
  ) {
    return 'Invitation pending';
  }

  if (
    invitation.status ===
    'accepted'
  ) {
    return 'Invitation accepted';
  }

  if (
    invitation.status ===
    'expired'
  ) {
    return 'Invitation expired';
  }

  return 'Invitation revoked';
}

function accountLabel(
  employee: Employee,
  invitation?:
    | EmployeeInvitation
    | null,
): string {
  if (
    employee.linked_user_id !==
    null
  ) {
    return 'Account active';
  }

  if (
    invitation?.status ===
    'pending'
  ) {
    return 'Invitation pending';
  }

  if (
    invitation?.status ===
    'expired'
  ) {
    return 'Invitation expired';
  }

  if (
    invitation?.status ===
    'revoked'
  ) {
    return 'No account required';
  }

  return 'No account required';
}

function accountTone(
  employee: Employee,
  invitation?:
    | EmployeeInvitation
    | null,
): string {
  if (
    employee.linked_user_id !==
    null
  ) {
    return 'is-linked';
  }

  if (
    invitation?.status ===
    'pending'
  ) {
    return 'is-pending';
  }

  if (
    invitation?.status ===
    'expired'
  ) {
    return 'is-expired';
  }

  return 'is-unlinked';
}

function formatDate(
  value: string,
): string {
  const date =
    new Date(value);

  if (
    Number.isNaN(
      date.getTime(),
    )
  ) {
    return value;
  }

  return new Intl.DateTimeFormat(
    'en-ZA',
    {
      dateStyle: 'medium',
    },
  ).format(date);
}

function downloadEmployeeCsv(
  employees: Employee[],
): void {
  const headers = [
    'First name',
    'Last name',
    'Work email',
    'Phone',
    'Job title',
    'Department',
    'Employment status',
    'Start date',
    'Manager',
    'VISION-OS access',
  ];

  const rows =
    employees.map(
      (employee) => [
        employee.first_name,
        employee.last_name,
        employee.email ?? '',
        employee.phone ?? '',
        employee.job_title ?? '',
        employee.department ?? '',
        statusLabel(
          employee
            .employment_status,
        ),
        employee.start_date ??
          '',
        employee.manager_name ??
          '',
        employee
          .linked_user_id !==
        null
          ? 'Account active'
          : 'No active account',
      ],
    );

  const csv = [
    headers
      .map(csvCell)
      .join(','),
    ...rows.map(
      (row) =>
        row
          .map(csvCell)
          .join(','),
    ),
  ].join('\r\n');

  const blob =
    new Blob(
      [`\uFEFF${csv}`],
      {
        type:
          'text/csv;charset=utf-8',
      },
    );

  const url =
    URL.createObjectURL(
      blob,
    );

  const link =
    window.document
      .createElement('a');

  link.href = url;
  link.download =
    `employee-directory-${
      new Date()
        .toISOString()
        .slice(0, 10)
    }.csv`;

  window.document.body
    .appendChild(link);

  link.click();
  link.remove();

  window.setTimeout(
    () =>
      URL.revokeObjectURL(
        url,
      ),
    1000,
  );
}

export default function EmployeesPage({
  businessName,
  permissions,
}: Props) {
  const canManage =
    permissions.includes(
      'employees.manage',
    );

  const isOwner =
    permissions.includes(
      'settings.business.manage',
    );

  const [
    employees,
    setEmployees,
  ] =
    useState<Employee[]>([]);

  const [
    managers,
    setManagers,
  ] =
    useState<
      Array<{
        user_id: number;
        name: string;
      }>
    >([]);

  const [
    selectedId,
    setSelectedId,
  ] =
    useState<
      number | null
    >(null);

  const [
    documents,
    setDocuments,
  ] =
    useState<
      EmployeeDocument[]
    >([]);

  const [
    invitation,
    setInvitation,
  ] =
    useState<
      EmployeeInvitation | null
    >(null);

  const [
    search,
    setSearch,
  ] =
    useState('');

  const [
    editing,
    setEditing,
  ] =
    useState(false);

  const [
    creating,
    setCreating,
  ] =
    useState(false);

  const [
    form,
    setForm,
  ] =
    useState<
      EmployeeFormValues
    >(emptyForm);

  const [
    busy,
    setBusy,
  ] =
    useState(false);

  const [
    invitationBusy,
    setInvitationBusy,
  ] =
    useState(false);

  const [
    invitationLoading,
    setInvitationLoading,
  ] =
    useState(false);

  const [
    exporting,
    setExporting,
  ] =
    useState(false);

  const [
    uploading,
    setUploading,
  ] =
    useState(false);

  const [
    loading,
    setLoading,
  ] =
    useState(true);

  const [
    error,
    setError,
  ] =
    useState<
      string | null
    >(null);

  const [
    success,
    setSuccess,
  ] =
    useState<
      string | null
    >(null);

  const inputRef =
    useRef<HTMLInputElement>(
      null,
    );

  const selected =
    useMemo(
      () =>
        employees.find(
          (employee) =>
            employee
              .employee_id ===
            selectedId,
        ) ?? null,
      [
        employees,
        selectedId,
      ],
    );

  async function reloadEmployees() {
    const result =
      await listEmployees(
        search,
      );

    setEmployees(result);

    if (
      selectedId === null ||
      !result.some(
        (employee) =>
          employee
            .employee_id ===
          selectedId,
      )
    ) {
      setSelectedId(
        result[0]
          ?.employee_id ??
          null,
      );
    }
  }

  async function reloadDocuments(
    employeeId: number,
  ) {
    if (!canManage) {
      setDocuments([]);
      return;
    }

    setDocuments(
      await listEmployeeDocuments(
        employeeId,
      ),
    );
  }

  async function reloadInvitation(
    employeeId: number,
  ) {
    setInvitationLoading(
      true,
    );

    try {
      const result =
        await getEmployeeInvitation(
          employeeId,
        );

      setInvitation(
        result.invitation,
      );
    } finally {
      setInvitationLoading(
        false,
      );
    }
  }

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError(null);

      try {
        const [
          people,
          managerList,
        ] =
          await Promise.all([
            listEmployees(
              search,
            ),
            isOwner
              ? listManagers()
              : Promise.resolve(
                  [],
                ),
          ]);

        if (!active) {
          return;
        }

        setEmployees(
          people,
        );

        setManagers(
          managerList,
        );

        setSelectedId(
          (current) =>
            current &&
            people.some(
              (person) =>
                person
                  .employee_id ===
                current,
            )
              ? current
              : people[0]
                    ?.employee_id ??
                null,
        );
      } catch (cause) {
        if (active) {
          setError(
            cause instanceof
              Error
              ? cause.message
              : 'Could not load employees.',
          );
        }
      } finally {
        if (active) {
          setLoading(
            false,
          );
        }
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [
    isOwner,
    search,
  ]);

  useEffect(() => {
    if (!selected) {
      setDocuments([]);
      setInvitation(null);
      return;
    }

    let active = true;

    Promise.all([
      reloadDocuments(
        selected.employee_id,
      ),
      reloadInvitation(
        selected.employee_id,
      ),
    ]).catch(
      (cause: unknown) => {
        if (active) {
          setError(
            cause instanceof
              Error
              ? cause.message
              : 'Could not load employee details.',
          );
        }
      },
    );

    return () => {
      active = false;
    };
  }, [
    selected?.employee_id,
    canManage,
  ]);

  function resetMessages() {
    setError(null);
    setSuccess(null);
  }

  function startCreate() {
    setSelectedId(null);
    setCreating(true);
    setEditing(false);

    setForm({
      ...emptyForm,
      account_role:
        'Operations Staff',
    });

    resetMessages();
  }

  function startEdit(
    employee: Employee,
  ) {
    setCreating(false);
    setEditing(true);
    resetMessages();

    setForm({
      first_name:
        employee.first_name,
      last_name:
        employee.last_name,
      email:
        employee.email ?? '',
      phone:
        employee.phone ?? '',
      job_title:
        employee.job_title ??
        '',
      department:
        employee.department ??
        '',
      employment_status:
        employee
          .employment_status,
      start_date:
        employee.start_date ??
        '',
      manager_user_id:
        employee
          .manager_user_id,
      invite_account:
        false,
      account_role:
        'Operations Staff',
    });
  }

  function closeForm() {
    setCreating(false);
    setEditing(false);

    if (
      employees.length > 0 &&
      selectedId === null
    ) {
      setSelectedId(
        employees[0]
          .employee_id,
      );
    }
  }

  async function saveEmployee(
    event:
      React.FormEvent<
        HTMLFormElement
      >,
  ) {
    event.preventDefault();

    resetMessages();

    if (
      creating &&
      form.invite_account &&
      !form.email.trim()
    ) {
      setError(
        'A work email is required when sending an account invitation.',
      );

      return;
    }

    setBusy(true);

    let saved:
      | Employee
      | null = null;

    try {
      if (creating) {
        saved =
          await createEmployee(
            employeePayload(
              form,
            ),
          );

        if (
          form.invite_account
        ) {
          await createEmployeeInvitation(
            saved.employee_id,
            {
              role_name:
                isOwner
                  ? form.account_role
                  : 'Operations Staff',
              branch_ids: [],
            },
          );
        }
      } else if (selected) {
        saved =
          await updateEmployee(
            selected,
            employeePayload(
              form,
            ),
          );
      }

      if (!saved) {
        return;
      }

      await reloadEmployees();

      setSelectedId(
        saved.employee_id,
      );

      setCreating(false);
      setEditing(false);

      if (creating) {
        setSuccess(
          form.invite_account
            ? 'Employee added and invitation sent.'
            : 'Employee added without a VISION-OS account.',
        );
      } else {
        setSuccess(
          'Employee details updated.',
        );
      }

      await reloadInvitation(
        saved.employee_id,
      );
    } catch (cause) {
      /*
       * If the employee was
       * created but the email
       * invitation failed, keep
       * the employee visible.
       * The owner can retry from
       * the account access panel.
       */
      if (saved) {
        await reloadEmployees()
          .catch(() => undefined);

        setSelectedId(
          saved.employee_id,
        );

        setCreating(false);
        setEditing(false);
      }

      setError(
        cause instanceof Error
          ? cause.message
          : 'Employee could not be saved.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function sendInvitation(
    role:
      EmployeeInvitationRole,
  ) {
    if (!selected) {
      return;
    }

    if (
      !selected.email
    ) {
      setError(
        'Add a work email before sending an invitation.',
      );

      return;
    }

    resetMessages();

    setInvitationBusy(
      true,
    );

    try {
      await createEmployeeInvitation(
        selected.employee_id,
        {
          role_name:
            isOwner
              ? role
              : 'Operations Staff',
          branch_ids: [],
        },
      );

      await reloadInvitation(
        selected.employee_id,
      );

      setSuccess(
        'Account invitation sent.',
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'The invitation could not be sent.',
      );
    } finally {
      setInvitationBusy(
        false,
      );
    }
  }

  async function revokeInvitation() {
    if (
      !selected ||
      !invitation ||
      invitation.status !==
        'pending'
    ) {
      return;
    }

    resetMessages();

    setInvitationBusy(
      true,
    );

    try {
      await revokeEmployeeInvitation(
        selected.employee_id,
        invitation
          .invitation_id,
      );

      await reloadInvitation(
        selected.employee_id,
      );

      setSuccess(
        'Invitation revoked.',
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'The invitation could not be revoked.',
      );
    } finally {
      setInvitationBusy(
        false,
      );
    }
  }

  async function uploadFile(
    file:
      | File
      | undefined,
  ) {
    if (
      !file ||
      !selected
    ) {
      return;
    }

    resetMessages();

    if (!fileType(file)) {
      setError(
        'Choose a PDF, DOCX, PNG, or JPEG file.',
      );

      return;
    }

    if (
      file.size >
      10 * 1024 * 1024
    ) {
      setError(
        'The file must be 10 MiB or smaller.',
      );

      return;
    }

    setUploading(true);

    try {
      await uploadEmployeeDocument(
        selected.employee_id,
        file,
      );

      await reloadDocuments(
        selected.employee_id,
      );

      setSuccess(
        'Document uploaded.',
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Upload failed.',
      );
    } finally {
      setUploading(false);

      if (
        inputRef.current
      ) {
        inputRef.current.value =
          '';
      }
    }
  }

  async function exportDirectory() {
    setExporting(true);
    resetMessages();

    try {
      const directory =
        await listEmployees(
          '',
        );

      downloadEmployeeCsv(
        directory,
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'The employee directory could not be exported.',
      );
    } finally {
      setExporting(false);
    }
  }

  async function download(
    document:
      EmployeeDocument,
  ) {
    if (!selected) {
      return;
    }

    resetMessages();

    try {
      await downloadEmployeeDocument(
        selected.employee_id,
        document,
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Download failed.',
      );
    }
  }

  const selectedAccountLabel =
    selected
      ? accountLabel(
          selected,
          invitation,
        )
      : '';

  return (
    <main className="employees">
      <header className="employees__header">
        <div>
          <p className="employees__eyebrow">
            Relationships
          </p>

          <h1>Employees</h1>

          <p className="employees__business">
            {businessName}
          </p>
        </div>

        {canManage ? (
          <div className="employees__header-actions">
            <button
              type="button"
              className="employees__secondary"
              disabled={
                loading ||
                exporting
              }
              onClick={() =>
                void exportDirectory()
              }
              title="Export the employees you are permitted to view"
            >
              {exporting
                ? 'Preparing…'
                : 'Export spreadsheet'}
            </button>

            <button
              type="button"
              className="employees__primary"
              onClick={
                startCreate
              }
            >
              Add employee
            </button>
          </div>
        ) : null}
      </header>

      <p className="employees__intro">
        Employee details,
        account access and
        securely stored
        employment documents.
      </p>

      {error ? (
        <p
          className="employees__error"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      {success ? (
        <p
          className="employees__success"
          role="status"
        >
          {success}
        </p>
      ) : null}

      <div className="employees__layout">
        <aside className="employees__list">
          <label
            className="employees__search-label"
            htmlFor="employee-search"
          >
            Find an employee
          </label>

          <input
            id="employee-search"
            className="employees__input"
            type="search"
            value={search}
            placeholder="Search by name or role"
            onChange={(
              event,
            ) =>
              setSearch(
                event.target
                  .value,
              )
            }
          />

          {loading ? (
            <p className="employees__empty">
              Loading employees…
            </p>
          ) : employees.length ===
            0 ? (
            <p className="employees__empty">
              {search
                ? 'No employees match that search.'
                : 'No employees have been added yet.'}
            </p>
          ) : (
            <ul className="employees__people">
              {employees.map(
                (employee) => {
                  const employeeInvitation =
                    selectedId ===
                    employee.employee_id
                      ? invitation
                      : undefined;

                  return (
                    <li
                      key={
                        employee
                          .employee_id
                      }
                    >
                      <button
                        type="button"
                        className={
                          `employees__person ${
                            selectedId ===
                            employee
                              .employee_id
                              ? 'is-selected'
                              : ''
                          }`
                        }
                        onClick={() => {
                          setCreating(
                            false,
                          );

                          setEditing(
                            false,
                          );

                          setSelectedId(
                            employee
                              .employee_id,
                          );

                          resetMessages();
                        }}
                      >
                        <span
                          className="employees__avatar"
                          aria-hidden="true"
                        >
                          {
                            employee
                              .first_name[0]
                          }
                          {
                            employee
                              .last_name[0]
                          }
                        </span>

                        <span className="employees__person-copy">
                          <strong>
                            {
                              employee
                                .first_name
                            }{' '}
                            {
                              employee
                                .last_name
                            }
                          </strong>

                          <small>
                            {employee
                              .job_title ||
                              'No role recorded'}
                          </small>

                          <span
                            className={
                              `employees__account ${accountTone(
                                employee,
                                employeeInvitation,
                              )}`
                            }
                          >
                            <span
                              className="employees__account-dot"
                              aria-hidden="true"
                            />

                            {accountLabel(
                              employee,
                              employeeInvitation,
                            )}
                          </span>
                        </span>

                        <span
                          className={
                            `employees__status employees__status--${
                              employee
                                .employment_status
                            }`
                          }
                        >
                          {statusLabel(
                            employee
                              .employment_status,
                          )}
                        </span>
                      </button>
                    </li>
                  );
                },
              )}
            </ul>
          )}
        </aside>

        <section
          className="employees__detail"
          aria-label="Employee details"
        >
          {creating ||
          editing ? (
            <form
              className="employees__form"
              onSubmit={(
                event,
              ) =>
                void saveEmployee(
                  event,
                )
              }
            >
              <div className="employees__detail-heading">
                <div>
                  <h2>
                    {creating
                      ? 'Add employee'
                      : 'Edit employee'}
                  </h2>

                  <p>
                    {creating
                      ? 'Add their work details and choose whether they need a VISION-OS account.'
                      : 'Update the employee’s work details.'}
                  </p>
                </div>

                <button
                  type="button"
                  className="employees__text-button"
                  onClick={
                    closeForm
                  }
                >
                  Cancel
                </button>
              </div>

              <div className="employees__fields">
                <label>
                  First name *
                  <input
                    className="employees__input"
                    required
                    maxLength={
                      100
                    }
                    value={
                      form.first_name
                    }
                    onChange={(
                      event,
                    ) =>
                      setForm({
                        ...form,
                        first_name:
                          event
                            .target
                            .value,
                      })
                    }
                  />
                </label>

                <label>
                  Last name *
                  <input
                    className="employees__input"
                    required
                    maxLength={
                      100
                    }
                    value={
                      form.last_name
                    }
                    onChange={(
                      event,
                    ) =>
                      setForm({
                        ...form,
                        last_name:
                          event
                            .target
                            .value,
                      })
                    }
                  />
                </label>

                <label>
                  Work email
                  <input
                    className="employees__input"
                    type="email"
                    required={
                      creating &&
                      form.invite_account
                    }
                    maxLength={
                      254
                    }
                    value={
                      form.email
                    }
                    onChange={(
                      event,
                    ) =>
                      setForm({
                        ...form,
                        email:
                          event
                            .target
                            .value,
                      })
                    }
                  />
                </label>

                <label>
                  Phone
                  <input
                    className="employees__input"
                    type="tel"
                    maxLength={
                      40
                    }
                    value={
                      form.phone
                    }
                    onChange={(
                      event,
                    ) =>
                      setForm({
                        ...form,
                        phone:
                          event
                            .target
                            .value,
                      })
                    }
                  />
                </label>

                <label>
                  Job title
                  <input
                    className="employees__input"
                    maxLength={
                      120
                    }
                    value={
                      form.job_title
                    }
                    onChange={(
                      event,
                    ) =>
                      setForm({
                        ...form,
                        job_title:
                          event
                            .target
                            .value,
                      })
                    }
                  />
                </label>

                <label>
                  Department
                  <input
                    className="employees__input"
                    maxLength={
                      120
                    }
                    value={
                      form.department
                    }
                    onChange={(
                      event,
                    ) =>
                      setForm({
                        ...form,
                        department:
                          event
                            .target
                            .value,
                      })
                    }
                  />
                </label>

                <label>
                  Start date
                  <input
                    className="employees__input"
                    type="date"
                    value={
                      form.start_date
                    }
                    onChange={(
                      event,
                    ) =>
                      setForm({
                        ...form,
                        start_date:
                          event
                            .target
                            .value,
                      })
                    }
                  />
                </label>

                <label>
                  Employment status
                  <select
                    className="employees__input"
                    value={
                      form
                        .employment_status
                    }
                    onChange={(
                      event,
                    ) =>
                      setForm({
                        ...form,
                        employment_status:
                          event
                            .target
                            .value as EmployeeFormValues[
                              'employment_status'
                            ],
                      })
                    }
                  >
                    <option value="active">
                      Active
                    </option>

                    <option value="on_leave">
                      On leave
                    </option>

                    <option value="terminated">
                      Former employee
                    </option>
                  </select>
                </label>

                {isOwner ? (
                  <label className="employees__field-wide">
                    Manager
                    <select
                      className="employees__input"
                      value={
                        form
                          .manager_user_id ??
                        ''
                      }
                      onChange={(
                        event,
                      ) =>
                        setForm({
                          ...form,
                          manager_user_id:
                            event
                              .target
                              .value
                              ? Number(
                                  event
                                    .target
                                    .value,
                                )
                              : null,
                        })
                      }
                    >
                      <option value="">
                        No manager assigned
                      </option>

                      {managers.map(
                        (
                          manager,
                        ) => (
                          <option
                            key={
                              manager
                                .user_id
                            }
                            value={
                              manager
                                .user_id
                            }
                          >
                            {
                              manager
                                .name
                            }
                          </option>
                        ),
                      )}
                    </select>
                  </label>
                ) : null}
              </div>

              {creating ? (
                <fieldset className="employees__access-choice">
                  <legend>
                    VISION-OS account
                  </legend>

                  <label className="employees__choice">
                    <input
                      type="radio"
                      name="employee-account-access"
                      checked={
                        form.invite_account
                      }
                      onChange={() =>
                        setForm({
                          ...form,
                          invite_account:
                            true,
                        })
                      }
                    />

                    <span>
                      <strong>
                        Send account invitation
                      </strong>

                      <small>
                        The employee receives an email to activate their VISION-OS account.
                      </small>
                    </span>
                  </label>

                  <label className="employees__choice">
                    <input
                      type="radio"
                      name="employee-account-access"
                      checked={
                        !form.invite_account
                      }
                      onChange={() =>
                        setForm({
                          ...form,
                          invite_account:
                            false,
                        })
                      }
                    />

                    <span>
                      <strong>
                        No account required
                      </strong>

                      <small>
                        Keep an employee record without providing platform access.
                      </small>
                    </span>
                  </label>

                  {form.invite_account ? (
                    <label className="employees__role-field">
                      Account role
                      <select
                        className="employees__input"
                        value={
                          isOwner
                            ? form.account_role
                            : 'Operations Staff'
                        }
                        disabled={
                          !isOwner
                        }
                        onChange={(
                          event,
                        ) =>
                          setForm({
                            ...form,
                            account_role:
                              event
                                .target
                                .value as EmployeeInvitationRole,
                          })
                        }
                      >
                        <option value="Operations Staff">
                          Operations Staff
                        </option>

                        {isOwner ? (
                          <option value="Manager">
                            Manager
                          </option>
                        ) : null}
                      </select>

                      <small>
                        {isOwner
                          ? 'Owners may add Managers or Operations Staff.'
                          : 'Managers may add Operations Staff assigned to their team.'}
                      </small>
                    </label>
                  ) : null}
                </fieldset>
              ) : null}

              <button
                className="employees__primary"
                disabled={busy}
                type="submit"
              >
                {busy
                  ? creating &&
                    form.invite_account
                    ? 'Adding and inviting…'
                    : 'Saving…'
                  : creating
                    ? form.invite_account
                      ? 'Add and invite employee'
                      : 'Add employee'
                    : 'Save changes'}
              </button>
            </form>
          ) : selected ? (
            <>
              <header className="employees__detail-heading">
                <div className="employees__identity">
                  <span
                    className="employees__avatar employees__avatar--large"
                    aria-hidden="true"
                  >
                    {
                      selected
                        .first_name[0]
                    }
                    {
                      selected
                        .last_name[0]
                    }
                  </span>

                  <div>
                    <div className="employees__identity-statuses">
                      <span
                        className={
                          `employees__status employees__status--${
                            selected
                              .employment_status
                          }`
                        }
                      >
                        {statusLabel(
                          selected
                            .employment_status,
                        )}
                      </span>

                      <span
                        className={
                          `employees__account employees__account--detail ${accountTone(
                            selected,
                            invitation,
                          )}`
                        }
                      >
                        <span
                          className="employees__account-dot"
                          aria-hidden="true"
                        />

                        {selectedAccountLabel}
                      </span>
                    </div>

                    <h2>
                      {
                        selected
                          .first_name
                      }{' '}
                      {
                        selected
                          .last_name
                      }
                    </h2>

                    <p>
                      {selected
                        .job_title ||
                        'Role not recorded'}
                    </p>
                  </div>
                </div>

                {canManage ? (
                  <button
                    type="button"
                    className="employees__secondary"
                    onClick={() =>
                      startEdit(
                        selected,
                      )
                    }
                  >
                    Edit details
                  </button>
                ) : null}
              </header>

              <dl className="employees__details">
                <div>
                  <dt>Email</dt>
                  <dd>
                    {selected.email ||
                      '—'}
                  </dd>
                </div>

                <div>
                  <dt>Phone</dt>
                  <dd>
                    {selected.phone ||
                      '—'}
                  </dd>
                </div>

                <div>
                  <dt>Department</dt>
                  <dd>
                    {selected.department ||
                      '—'}
                  </dd>
                </div>

                <div>
                  <dt>Start date</dt>
                  <dd>
                    {selected.start_date ||
                      '—'}
                  </dd>
                </div>

                <div>
                  <dt>Manager</dt>
                  <dd>
                    {selected
                      .manager_name ||
                      'Not assigned'}
                  </dd>
                </div>

                <div>
                  <dt>
                    VISION-OS access
                  </dt>
                  <dd>
                    {invitationLoading
                      ? 'Checking…'
                      : selectedAccountLabel}
                  </dd>
                </div>
              </dl>

              <section className="employees__account-panel">
                <div className="employees__account-panel-copy">
                  <p className="employees__section-label">
                    Account access
                  </p>

                  {selected
                    .linked_user_id !==
                  null ? (
                    <>
                      <h3>
                        Account active
                      </h3>

                      <p>
                        This employee has an active VISION-OS account. Their payslips and assigned work are connected to this employee profile.
                      </p>
                    </>
                  ) : invitation
                      ?.status ===
                    'pending' ? (
                    <>
                      <h3>
                        Invitation pending
                      </h3>

                      <p>
                        An invitation for{' '}
                        <strong>
                          {
                            invitation.email
                          }
                        </strong>{' '}
                        is awaiting acceptance.
                      </p>

                      <small>
                        Role:{' '}
                        {
                          invitation.role_name
                        }{' '}
                        · Expires{' '}
                        {formatDate(
                          invitation
                            .expires_at,
                        )}
                      </small>
                    </>
                  ) : (
                    <>
                      <h3>
                        {invitationStatusLabel(
                          invitation,
                        )}
                      </h3>

                      <p>
                        {invitation
                          ?.status ===
                        'expired'
                          ? 'The previous invitation expired. Send a new invitation to provide platform access.'
                          : invitation
                                ?.status ===
                              'revoked'
                            ? 'The previous invitation was revoked. This employee currently has no platform account.'
                            : 'This employee is recorded in the directory but does not currently need a VISION-OS login.'}
                      </p>
                    </>
                  )}
                </div>

                {canManage &&
                selected
                  .linked_user_id ===
                  null ? (
                  <div className="employees__account-panel-actions">
                    {invitation
                      ?.status ===
                    'pending' ? (
                      <button
                        type="button"
                        className="employees__secondary"
                        disabled={
                          invitationBusy
                        }
                        onClick={() =>
                          void revokeInvitation()
                        }
                      >
                        {invitationBusy
                          ? 'Revoking…'
                          : 'Revoke invitation'}
                      </button>
                    ) : (
                      <>
                        {isOwner ? (
                          <select
                            className="employees__compact-select"
                            aria-label="Invitation role"
                            value={
                              form.account_role
                            }
                            onChange={(
                              event,
                            ) =>
                              setForm({
                                ...form,
                                account_role:
                                  event
                                    .target
                                    .value as EmployeeInvitationRole,
                              })
                            }
                          >
                            <option value="Operations Staff">
                              Operations Staff
                            </option>

                            <option value="Manager">
                              Manager
                            </option>
                          </select>
                        ) : null}

                        <button
                          type="button"
                          className="employees__primary"
                          disabled={
                            invitationBusy ||
                            !selected.email ||
                            selected
                              .employment_status ===
                              'terminated'
                          }
                          onClick={() =>
                            void sendInvitation(
                              isOwner
                                ? form.account_role
                                : 'Operations Staff',
                            )
                          }
                        >
                          {invitationBusy
                            ? 'Sending…'
                            : invitation
                                  ?.status ===
                                'expired'
                              ? 'Send new invitation'
                              : 'Invite to VISION-OS'}
                        </button>
                      </>
                    )}
                  </div>
                ) : null}
              </section>

              {canManage ? (
                <section className="employees__documents">
                  <div className="employees__documents-heading">
                    <div>
                      <h3>
                        Employment documents
                      </h3>

                      <p>
                        Private contracts and supporting documents for this employee.
                      </p>
                    </div>

                    <button
                      type="button"
                      className="employees__secondary"
                      disabled={
                        uploading
                      }
                      onClick={() =>
                        inputRef
                          .current
                          ?.click()
                      }
                    >
                      {uploading
                        ? 'Uploading…'
                        : 'Add document'}
                    </button>

                    <input
                      ref={
                        inputRef
                      }
                      hidden
                      type="file"
                      accept=".pdf,.docx,.png,.jpg,.jpeg,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/png,image/jpeg"
                      onChange={(
                        event,
                      ) =>
                        void uploadFile(
                          event
                            .target
                            .files?.[0],
                        )
                      }
                    />
                  </div>

                  {documents.length ===
                  0 ? (
                    <p className="employees__empty">
                      No documents uploaded.
                    </p>
                  ) : (
                    <ul className="employees__documents-list">
                      {documents.map(
                        (
                          document,
                        ) => (
                          <li
                            key={
                              document
                                .employee_document_id
                            }
                          >
                            <span className="employees__file-type">
                              {document
                                .file_type ===
                              'application/pdf'
                                ? 'PDF'
                                : 'FILE'}
                            </span>

                            <span className="employees__file-copy">
                              <strong>
                                {
                                  document
                                    .file_name
                                }
                              </strong>

                              <small>
                                {Math.ceil(
                                  document
                                    .byte_size /
                                    1024,
                                )}{' '}
                                KB
                              </small>
                            </span>

                            <button
                              type="button"
                              className="employees__text-button"
                              onClick={() =>
                                void download(
                                  document,
                                )
                              }
                            >
                              Download
                            </button>
                          </li>
                        ),
                      )}
                    </ul>
                  )}
                </section>
              ) : null}
            </>
          ) : (
            <div className="employees__placeholder">
              <h2>
                {canManage
                  ? 'Your employee directory'
                  : 'Your team'}
              </h2>

              <p>
                {canManage
                  ? 'Add an employee to keep their work details, account access and private documents together.'
                  : 'Employees assigned to you will appear here.'}
              </p>

              {canManage ? (
                <button
                  type="button"
                  className="employees__primary"
                  onClick={
                    startCreate
                  }
                >
                  Add employee
                </button>
              ) : null}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}