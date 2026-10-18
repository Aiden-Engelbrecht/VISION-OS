import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  createEmployee,
  downloadEmployeeDocument,
  listEmployeeDocuments,
  listEmployees,
  listManagers,
  updateEmployee,
  uploadEmployeeDocument,
} from '../../lib/employeesApi';

import type {
  Employee,
  EmployeeDocument,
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
  manager_user_id: number | null;
};

const emptyForm: EmployeeFormValues = {
  first_name: '',
  last_name: '',
  email: '',
  phone: '',
  job_title: '',
  department: '',
  employment_status: 'active',
  start_date: '',
  manager_user_id: null,
};

const acceptedTypes = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/png',
  'image/jpeg',
]);

function fileType(
  file: File,
): string | null {
  if (acceptedTypes.has(file.type)) {
    return file.type;
  }

  const name = file.name.toLowerCase();

  if (name.endsWith('.pdf')) {
    return 'application/pdf';
  }

  if (name.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }

  if (name.endsWith('.png')) {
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
  value: string | null | undefined,
): string {
  let text = value ?? '';

  if (/^[\t\r ]*[=+\-@]/.test(text)) {
    text = `'${text}`;
  }

  return `"${text.replaceAll(
    '"',
    '""',
  )}"`;
}

function statusLabel(
  status: Employee['employment_status'],
): string {
  if (status === 'on_leave') {
    return 'On leave';
  }

  if (status === 'terminated') {
    return 'Former';
  }

  return 'Active';
}

function accountLabel(
  employee: Employee,
): string {
  return employee.linked_user_id === null
    ? 'No account linked'
    : 'Account linked';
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

  const rows = employees.map(
    (employee) => [
      employee.first_name,
      employee.last_name,
      employee.email ?? '',
      employee.phone ?? '',
      employee.job_title ?? '',
      employee.department ?? '',
      statusLabel(
        employee.employment_status,
      ),
      employee.start_date ?? '',
      employee.manager_name ?? '',
      accountLabel(employee),
    ],
  );

  const csv = [
    headers.map(csvCell).join(','),
    ...rows.map((row) =>
      row.map(csvCell).join(','),
    ),
  ].join('\r\n');

  const blob = new Blob(
    [`\uFEFF${csv}`],
    {
      type: 'text/csv;charset=utf-8',
    },
  );

  const url =
    URL.createObjectURL(blob);

  const link =
    window.document.createElement('a');

  link.href = url;
  link.download =
    `employee-directory-${
      new Date()
        .toISOString()
        .slice(0, 10)
    }.csv`;

  window.document.body.appendChild(
    link,
  );

  link.click();
  link.remove();

  window.setTimeout(
    () => URL.revokeObjectURL(url),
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
  ] = useState<Employee[]>([]);

  const [
    managers,
    setManagers,
  ] = useState<
    Array<{
      user_id: number;
      name: string;
    }>
  >([]);

  const [
    selectedId,
    setSelectedId,
  ] = useState<number | null>(null);

  const [
    documents,
    setDocuments,
  ] = useState<EmployeeDocument[]>([]);

  const [
    search,
    setSearch,
  ] = useState('');

  const [
    editing,
    setEditing,
  ] = useState(false);

  const [
    creating,
    setCreating,
  ] = useState(false);

  const [
    form,
    setForm,
  ] = useState<EmployeeFormValues>(
    emptyForm,
  );

  const [
    busy,
    setBusy,
  ] = useState(false);

  const [
    exporting,
    setExporting,
  ] = useState(false);

  const [
    uploading,
    setUploading,
  ] = useState(false);

  const [
    loading,
    setLoading,
  ] = useState(true);

  const [
    error,
    setError,
  ] = useState<string | null>(null);

  const inputRef =
    useRef<HTMLInputElement>(null);

  const selected = useMemo(
    () =>
      employees.find(
        (employee) =>
          employee.employee_id ===
          selectedId,
      ) ?? null,
    [employees, selectedId],
  );

  async function reloadEmployees() {
    const result =
      await listEmployees(search);

    setEmployees(result);

    if (
      selectedId === null ||
      !result.some(
        (employee) =>
          employee.employee_id ===
          selectedId,
      )
    ) {
      setSelectedId(
        result[0]?.employee_id ?? null,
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

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError(null);

      try {
        const [
          people,
          managerList,
        ] = await Promise.all([
          listEmployees(search),
          isOwner
            ? listManagers()
            : Promise.resolve([]),
        ]);

        if (!active) {
          return;
        }

        setEmployees(people);
        setManagers(managerList);

        setSelectedId((current) =>
          current &&
          people.some(
            (person) =>
              person.employee_id ===
              current,
          )
            ? current
            : people[0]
                ?.employee_id ?? null,
        );
      } catch (cause) {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : 'Could not load employees.',
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [isOwner, search]);

  useEffect(() => {
    if (!selected) {
      setDocuments([]);
      return;
    }

    let active = true;

    void reloadDocuments(
      selected.employee_id,
    ).catch((cause: unknown) => {
      if (active) {
        setError(
          cause instanceof Error
            ? cause.message
            : 'Could not load documents.',
        );
      }
    });

    return () => {
      active = false;
    };
  }, [
    selected?.employee_id,
    canManage,
  ]);

  function startCreate() {
    setSelectedId(null);
    setCreating(true);
    setEditing(false);
    setForm(emptyForm);
    setError(null);
  }

  function startEdit(
    employee: Employee,
  ) {
    setCreating(false);
    setEditing(true);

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
        employee.job_title ?? '',
      department:
        employee.department ?? '',
      employment_status:
        employee.employment_status,
      start_date:
        employee.start_date ?? '',
      manager_user_id:
        employee.manager_user_id,
    });
  }

  async function saveEmployee(
    event:
      React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    setBusy(true);
    setError(null);

    try {
      const saved = creating
        ? await createEmployee(form)
        : selected
          ? await updateEmployee(
              selected,
              form,
            )
          : null;

      if (!saved) {
        return;
      }

      await reloadEmployees();

      setSelectedId(
        saved.employee_id,
      );

      setCreating(false);
      setEditing(false);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Employee could not be saved.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function uploadFile(
    file: File | undefined,
  ) {
    if (!file || !selected) {
      return;
    }

    setError(null);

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
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Upload failed.',
      );
    } finally {
      setUploading(false);

      if (inputRef.current) {
        inputRef.current.value = '';
      }
    }
  }

  async function exportDirectory() {
    setExporting(true);
    setError(null);

    try {
      const directory =
        await listEmployees('');

      downloadEmployeeCsv(directory);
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
    document: EmployeeDocument,
  ) {
    if (!selected) {
      return;
    }

    setError(null);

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
                loading || exporting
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
              onClick={startCreate}
            >
              Add employee
            </button>
          </div>
        ) : null}
      </header>

      <p className="employees__intro">
        Employee details, account
        access and securely stored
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
            onChange={(event) =>
              setSearch(
                event.target.value,
              )
            }
          />

          {loading ? (
            <p className="employees__empty">
              Loading employees…
            </p>
          ) : employees.length === 0 ? (
            <p className="employees__empty">
              {search
                ? 'No employees match that search.'
                : 'No employees have been added yet.'}
            </p>
          ) : (
            <ul className="employees__people">
              {employees.map(
                (employee) => (
                  <li
                    key={
                      employee.employee_id
                    }
                  >
                    <button
                      type="button"
                      className={
                        `employees__person ${
                          selectedId ===
                          employee.employee_id
                            ? 'is-selected'
                            : ''
                        }`
                      }
                      onClick={() => {
                        setCreating(false);
                        setEditing(false);
                        setSelectedId(
                          employee.employee_id,
                        );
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
                            employee.first_name
                          }{' '}
                          {
                            employee.last_name
                          }
                        </strong>

                        <small>
                          {employee.job_title ||
                            'No role recorded'}
                        </small>

                        <span
                          className={
                            `employees__account ${
                              employee.linked_user_id
                                ? 'is-linked'
                                : 'is-unlinked'
                            }`
                          }
                        >
                          <span
                            className="employees__account-dot"
                            aria-hidden="true"
                          />

                          {accountLabel(
                            employee,
                          )}
                        </span>
                      </span>

                      <span
                        className={
                          `employees__status employees__status--${
                            employee.employment_status
                          }`
                        }
                      >
                        {statusLabel(
                          employee.employment_status,
                        )}
                      </span>
                    </button>
                  </li>
                ),
              )}
            </ul>
          )}
        </aside>

        <section
          className="employees__detail"
          aria-label="Employee details"
        >
          {creating || editing ? (
            <form
              className="employees__form"
              onSubmit={(event) =>
                void saveEmployee(event)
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
                    Record the employee’s
                    basic work details.
                  </p>
                </div>

                <button
                  type="button"
                  className="employees__text-button"
                  onClick={() => {
                    setCreating(false);
                    setEditing(false);
                  }}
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
                    maxLength={100}
                    value={
                      form.first_name
                    }
                    onChange={(
                      event,
                    ) =>
                      setForm({
                        ...form,
                        first_name:
                          event.target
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
                    maxLength={100}
                    value={
                      form.last_name
                    }
                    onChange={(
                      event,
                    ) =>
                      setForm({
                        ...form,
                        last_name:
                          event.target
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
                    maxLength={254}
                    value={form.email}
                    onChange={(
                      event,
                    ) =>
                      setForm({
                        ...form,
                        email:
                          event.target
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
                    maxLength={40}
                    value={form.phone}
                    onChange={(
                      event,
                    ) =>
                      setForm({
                        ...form,
                        phone:
                          event.target
                            .value,
                      })
                    }
                  />
                </label>

                <label>
                  Job title
                  <input
                    className="employees__input"
                    maxLength={120}
                    value={
                      form.job_title
                    }
                    onChange={(
                      event,
                    ) =>
                      setForm({
                        ...form,
                        job_title:
                          event.target
                            .value,
                      })
                    }
                  />
                </label>

                <label>
                  Department
                  <input
                    className="employees__input"
                    maxLength={120}
                    value={
                      form.department
                    }
                    onChange={(
                      event,
                    ) =>
                      setForm({
                        ...form,
                        department:
                          event.target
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
                          event.target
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
                      form.employment_status
                    }
                    onChange={(
                      event,
                    ) =>
                      setForm({
                        ...form,
                        employment_status:
                          event.target
                            .value as EmployeeFormValues['employment_status'],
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
                        form.manager_user_id ??
                        ''
                      }
                      onChange={(
                        event,
                      ) =>
                        setForm({
                          ...form,
                          manager_user_id:
                            event.target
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
                        (manager) => (
                          <option
                            key={
                              manager.user_id
                            }
                            value={
                              manager.user_id
                            }
                          >
                            {
                              manager.name
                            }
                          </option>
                        ),
                      )}
                    </select>
                  </label>
                ) : null}
              </div>

              <button
                className="employees__primary"
                disabled={busy}
                type="submit"
              >
                {busy
                  ? 'Saving…'
                  : creating
                    ? 'Save employee'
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
                            selected.employment_status
                          }`
                        }
                      >
                        {statusLabel(
                          selected.employment_status,
                        )}
                      </span>

                      <span
                        className={
                          `employees__account employees__account--detail ${
                            selected.linked_user_id
                              ? 'is-linked'
                              : 'is-unlinked'
                          }`
                        }
                      >
                        <span
                          className="employees__account-dot"
                          aria-hidden="true"
                        />

                        {accountLabel(
                          selected,
                        )}
                      </span>
                    </div>

                    <h2>
                      {
                        selected.first_name
                      }{' '}
                      {
                        selected.last_name
                      }
                    </h2>

                    <p>
                      {selected.job_title ||
                        'Role not recorded'}
                    </p>
                  </div>
                </div>

                {canManage ? (
                  <button
                    type="button"
                    className="employees__secondary"
                    onClick={() =>
                      startEdit(selected)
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
                    {selected.manager_name ||
                      'Not assigned'}
                  </dd>
                </div>

                <div>
                  <dt>VISION-OS access</dt>
                  <dd>
                    {accountLabel(
                      selected,
                    )}
                  </dd>
                </div>
              </dl>

              {selected.linked_user_id ===
              null ? (
                <div className="employees__account-note">
                  <strong>
                    No login account is
                    linked
                  </strong>

                  <p>
                    This employee record
                    can store documents and
                    payslips, but the
                    employee cannot access
                    them until they accept a
                    Manager or Operations
                    Staff invitation using
                    the same email address.
                  </p>
                </div>
              ) : (
                <div className="employees__account-note employees__account-note--linked">
                  <strong>
                    Employee account linked
                  </strong>

                  <p>
                    Payslips assigned to
                    this employee record
                    are available only to
                    the linked employee and
                    the business owner.
                  </p>
                </div>
              )}

              {canManage ? (
                <section className="employees__documents">
                  <div className="employees__documents-heading">
                    <div>
                      <h3>
                        Employment documents
                      </h3>

                      <p>
                        Private contracts
                        and supporting
                        documents for this
                        employee.
                      </p>
                    </div>

                    <button
                      type="button"
                      className="employees__secondary"
                      disabled={uploading}
                      onClick={() =>
                        inputRef.current?.click()
                      }
                    >
                      {uploading
                        ? 'Uploading…'
                        : 'Add document'}
                    </button>

                    <input
                      ref={inputRef}
                      hidden
                      type="file"
                      accept=".pdf,.docx,.png,.jpg,.jpeg,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/png,image/jpeg"
                      onChange={(
                        event,
                      ) =>
                        void uploadFile(
                          event.target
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
                        (document) => (
                          <li
                            key={
                              document.employee_document_id
                            }
                          >
                            <span className="employees__file-type">
                              {document.file_type ===
                              'application/pdf'
                                ? 'PDF'
                                : 'FILE'}
                            </span>

                            <span className="employees__file-copy">
                              <strong>
                                {
                                  document.file_name
                                }
                              </strong>

                              <small>
                                {Math.ceil(
                                  document.byte_size /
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
                  ? 'Add an employee to keep their contact details, account access and documents together.'
                  : 'Employees assigned to you will appear here.'}
              </p>

              {canManage ? (
                <button
                  type="button"
                  className="employees__primary"
                  onClick={startCreate}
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