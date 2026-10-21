import {
  useCallback,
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

import {
  firstValidationError,
  normalizeEmail,
  normalizePhone,
  normalizeText,
  validateEmail,
  validateOptionalText,
  validatePersonName,
  validatePhone,
} from '../../lib/inputValidation';

import './employees.css';

type Props = {
  businessName: string;
  permissions: string[];
};

type DrawerMode =
  | 'create'
  | 'edit'
  | null;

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
  invite_account: boolean;
  account_role: EmployeeInvitationRole;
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
  invite_account: true,
  account_role: 'Operations Staff',
};

const acceptedTypes = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/png',
  'image/jpeg',
]);

function employeePayload(
  form: EmployeeFormValues,
) {
  return {
    first_name: normalizeText(
      form.first_name,
    ),
    last_name: normalizeText(
      form.last_name,
    ),
    email: normalizeEmail(form.email),
    phone: normalizePhone(form.phone),
    job_title: normalizeText(
      form.job_title,
    ),
    department: normalizeText(
      form.department,
    ),
    employment_status:
      form.employment_status,
    start_date: form.start_date,
    manager_user_id:
      form.manager_user_id,
  };
}

function statusLabel(
  status:
    Employee['employment_status'],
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
  invitation:
    EmployeeInvitation | null = null,
): string {
  if (
    employee.linked_user_id !== null
  ) {
    return 'Account active';
  }

  if (
    invitation?.status === 'pending'
  ) {
    return 'Invitation pending';
  }

  if (
    invitation?.status === 'expired'
  ) {
    return 'Invitation expired';
  }

  return 'No account linked';
}

function accountTone(
  employee: Employee,
  invitation:
    EmployeeInvitation | null = null,
): string {
  if (
    employee.linked_user_id !== null
  ) {
    return 'is-linked';
  }

  if (
    invitation?.status === 'pending'
  ) {
    return 'is-pending';
  }

  if (
    invitation?.status === 'expired'
  ) {
    return 'is-expired';
  }

  return 'is-unlinked';
}

function invitationLabel(
  invitation: EmployeeInvitation,
): string {
  if (
    invitation.status === 'pending'
  ) {
    return 'Invitation pending';
  }

  if (
    invitation.status === 'accepted'
  ) {
    return 'Invitation accepted';
  }

  if (
    invitation.status === 'expired'
  ) {
    return 'Invitation expired';
  }

  return 'Invitation revoked';
}

function formatDate(
  value: string,
): string {
  const date = new Date(value);

  if (
    Number.isNaN(date.getTime())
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

function formatBytes(
  bytes: number,
): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${Math.round(
      bytes / 1024,
    )} KB`;
  }

  return `${(
    bytes /
    (1024 * 1024)
  ).toFixed(1)} MB`;
}

function detectFileType(
  file: File,
): string | null {
  if (
    acceptedTypes.has(file.type)
  ) {
    return file.type;
  }

  const name =
    file.name.toLowerCase();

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
  value:
    | string
    | null
    | undefined,
): string {
  let text = value ?? '';

  if (
    /^[\t\r ]*[=+\-@]/.test(text)
  ) {
    text = `'${text}`;
  }

  return `"${text.replaceAll(
    '"',
    '""',
  )}"`;
}

function exportEmployeeCsv(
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
    'VISION-OS account',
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
      employee.linked_user_id
        ? 'Account active'
        : 'No active account',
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
      type:
        'text/csv;charset=utf-8',
    },
  );

  const url =
    URL.createObjectURL(blob);

  const link =
    document.createElement('a');

  link.href = url;
  link.download =
    `employee-directory-${
      new Date()
        .toISOString()
        .slice(0, 10)
    }.csv`;

  document.body.appendChild(link);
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
  ] = useState<
    EmployeeDocument[]
  >([]);

  const [
    invitation,
    setInvitation,
  ] = useState<
    EmployeeInvitation | null
  >(null);

  const [
    drawerMode,
    setDrawerMode,
  ] = useState<DrawerMode>(null);

  const [
    form,
    setForm,
  ] = useState<EmployeeFormValues>(
    emptyForm,
  );

  const [
    search,
    setSearch,
  ] = useState('');

  const [
    loading,
    setLoading,
  ] = useState(true);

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
    invitationBusy,
    setInvitationBusy,
  ] = useState(false);

  const [
    invitationLoading,
    setInvitationLoading,
  ] = useState(false);

  const [
    error,
    setError,
  ] = useState<string | null>(null);

  const [
    formError,
    setFormError,
  ] = useState<string | null>(null);

  const [
    success,
    setSuccess,
  ] = useState<string | null>(null);

  const [
    formerEmployeesOpen,
    setFormerEmployeesOpen,
  ] = useState(false);

  const fileInputRef =
    useRef<HTMLInputElement>(null);

  const closeButtonRef =
    useRef<HTMLButtonElement>(null);

  const selected = useMemo(
    () =>
      employees.find(
        (employee) =>
          employee.employee_id ===
          selectedId,
      ) ?? null,
    [employees, selectedId],
  );

  const currentEmployees = useMemo(
    () =>
      employees.filter(
        (employee) =>
          employee.employment_status !==
          'terminated',
      ),
    [employees],
  );

  const formerEmployees = useMemo(
    () =>
      employees.filter(
        (employee) =>
          employee.employment_status ===
          'terminated',
      ),
    [employees],
  );

  const formerSectionOpen =
    formerEmployeesOpen ||
    search.trim().length > 0 ||
    selected?.employment_status ===
      'terminated';

  function resetMessages() {
    setError(null);
    setFormError(null);
    setSuccess(null);
  }

  function errorMessage(
    cause: unknown,
    fallback: string,
  ): string {
    if (!(cause instanceof Error)) {
      return fallback;
    }

    const message =
      cause.message.toLowerCase();

    if (
      message.includes(
        'conflicts with existing data',
      ) ||
      message.includes(
        'duplicate',
      ) ||
      message.includes(
        'already exists',
      )
    ) {
      return (
        'An employee with this work email ' +
        'already exists. Open their existing ' +
        'profile to manage their account access.'
      );
    }

    return cause.message;
  }

  async function loadEmployees(
    query = search,
  ): Promise<Employee[]> {
    const result =
      await listEmployees(query);

    setEmployees(result);

    setSelectedId((current) => {
      if (
        current !== null &&
        result.some(
          (employee) =>
            employee.employee_id ===
            current,
        )
      ) {
        return current;
      }

      return (
        result[0]?.employee_id ??
        null
      );
    });

    return result;
  }

 const loadDocuments =
  useCallback(
    async (
      employeeId: number,
    ) => {
      if (!canManage) {
        setDocuments([]);
        return;
      }

      setDocuments(
        await listEmployeeDocuments(
          employeeId,
        ),
      );
    },
    [canManage],
  );

const loadInvitation =
  useCallback(
    async (
      employeeId: number,
    ) => {
      setInvitationLoading(true);

      try {
        const result =
          await getEmployeeInvitation(
            employeeId,
          );

        setInvitation(
          result.invitation,
        );
      } finally {
        setInvitationLoading(false);
      }
    },
    [],
  );

const closeDrawer =
  useCallback(() => {
    if (busy) {
      return;
    }

    setDrawerMode(null);
  }, [busy]);

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError(null);

      try {
        const [
          employeeList,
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

        setEmployees(employeeList);
        setManagers(managerList);

        setSelectedId((current) => {
          if (
            current !== null &&
            employeeList.some(
              (employee) =>
                employee.employee_id ===
                current,
            )
          ) {
            return current;
          }

          return (
            employeeList[0]
              ?.employee_id ?? null
          );
        });
      } catch (cause) {
        if (active) {
          setError(
            errorMessage(
              cause,
              'Could not load employees.',
            ),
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
      setInvitation(null);
      return;
    }

    let active = true;

    Promise.all([
      loadDocuments(
        selected.employee_id,
      ),
      loadInvitation(
        selected.employee_id,
      ),
    ]).catch((cause: unknown) => {
      if (active) {
        setError(
          errorMessage(
            cause,
            'Could not load employee details.',
          ),
        );
      }
    });

    return () => {
      active = false;
    };
 }, [
  selected,
  loadDocuments,
  loadInvitation,
]);

  useEffect(() => {
    if (!drawerMode) {
      return;
    }

    const previousOverflow =
      document.body.style.overflow;

    document.body.style.overflow =
      'hidden';

    closeButtonRef.current?.focus();

    function handleKeyDown(
      event: KeyboardEvent,
    ) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeDrawer();
      }
    }

    document.addEventListener(
      'keydown',
      handleKeyDown,
    );

    return () => {
      document.removeEventListener(
        'keydown',
        handleKeyDown,
      );

      document.body.style.overflow =
        previousOverflow;
    };
  }, [
  drawerMode,
  closeDrawer,
]);

  function openCreateDrawer() {
    resetMessages();

    setForm({
      ...emptyForm,
      account_role:
        'Operations Staff',
    });

    setDrawerMode('create');
  }

  function openEditDrawer(
    employee: Employee,
  ) {
    resetMessages();

    setForm({
      first_name:
        employee.first_name,
      last_name:
        employee.last_name,
      email: employee.email ?? '',
      phone: employee.phone ?? '',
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
      invite_account: false,
      account_role:
        'Operations Staff',
    });

    setDrawerMode('edit');
  }

  
  async function saveEmployee(
    event:
      React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    resetMessages();

    const isCreating =
      drawerMode === 'create';

    const validationError =
      firstValidationError([
        validatePersonName(
          form.first_name,
          'First name',
        ),
        validatePersonName(
          form.last_name,
          'Last name',
        ),
        validateEmail(
          form.email,
          {
            required:
              isCreating &&
              form.invite_account,
          },
        ),
        validatePhone(form.phone),
        validateOptionalText(
          form.job_title,
          'Job title',
          { maxLength: 120 },
        ),
        validateOptionalText(
          form.department,
          'Department',
          { maxLength: 120 },
        ),
      ]);

    if (validationError) {
      setFormError(validationError);
      return;
    }

    if (
      !isCreating &&
      !selected
    ) {
      setError(
        'Select an employee before saving changes.',
      );

      return;
    }

    setBusy(true);

    let saved: Employee | null =
      null;

    try {
      if (isCreating) {
        saved = await createEmployee(
          employeePayload(form),
        );
      } else if (selected) {
        saved = await updateEmployee(
          selected,
          employeePayload(form),
        );
      }

   if (!saved) {
  return;
}

/*
 * Store the narrowed value in a constant.
 * TypeScript can then safely use it inside
 * the state callback.
 */
const savedEmployee: Employee =
  saved;

setEmployees((current) => {
  const exists = current.some(
    (employee) =>
      employee.employee_id ===
      savedEmployee.employee_id,
  );

  if (exists) {
    return current.map(
      (employee) =>
        employee.employee_id ===
        savedEmployee.employee_id
          ? savedEmployee
          : employee,
    );
  }

  return [
    savedEmployee,
    ...current,
  ];
});

setSelectedId(
  savedEmployee.employee_id,
);

      if (
        isCreating &&
        form.invite_account
      ) {
        await createEmployeeInvitation(
          savedEmployee.employee_id,
          {
            role_name: isOwner
              ? form.account_role
              : 'Operations Staff',
            branch_ids: [],
          },
        );
      }

      setDrawerMode(null);

      await loadEmployees()
        .catch(() => undefined);

      await loadInvitation(
        savedEmployee.employee_id,
      ).catch(() => undefined);

      setSuccess(
        isCreating
          ? form.invite_account
            ? 'Employee added and invitation sent.'
            : 'Employee added without a VISION-OS account.'
          : form.employment_status ===
              'terminated'
            ? 'Employee moved to former employees.'
            : 'Employee details updated.',
      );
    } catch (cause) {
      /*
       * Keep a successfully created employee
       * visible when only the invitation email
       * fails. The invitation can be retried
       * from the employee profile.
       */
      if (
        isCreating &&
        saved
      ) {
        setSelectedId(
          saved.employee_id,
        );

        setEmployees((current) => {
          if (
            current.some(
              (employee) =>
                employee.employee_id ===
                saved?.employee_id,
            )
          ) {
            return current;
          }

          return [
            saved as Employee,
            ...current,
          ];
        });

        setDrawerMode(null);

        await loadEmployees()
          .catch(() => undefined);
      }

      setError(
        errorMessage(
          cause,
          'Employee could not be saved.',
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  async function sendInvitation(
    role: EmployeeInvitationRole,
  ) {
    if (!selected) {
      return;
    }

    if (!selected.email) {
      setError(
        'Add a work email before sending an invitation.',
      );
      return;
    }

    resetMessages();
    setInvitationBusy(true);

    try {
      await createEmployeeInvitation(
        selected.employee_id,
        {
          role_name: isOwner
            ? role
            : 'Operations Staff',
          branch_ids: [],
        },
      );

      await loadInvitation(
        selected.employee_id,
      );

      setSuccess(
        'Account invitation sent.',
      );
    } catch (cause) {
      setError(
        errorMessage(
          cause,
          'The invitation could not be sent.',
        ),
      );
    } finally {
      setInvitationBusy(false);
    }
  }

  async function revokeInvitation() {
    if (
      !selected ||
      !invitation ||
      invitation.status !== 'pending'
    ) {
      return;
    }

    resetMessages();
    setInvitationBusy(true);

    try {
      await revokeEmployeeInvitation(
        selected.employee_id,
        invitation.invitation_id,
      );

      await loadInvitation(
        selected.employee_id,
      );

      setSuccess(
        'Invitation revoked.',
      );
    } catch (cause) {
      setError(
        errorMessage(
          cause,
          'The invitation could not be revoked.',
        ),
      );
    } finally {
      setInvitationBusy(false);
    }
  }

  async function uploadFile(
    file: File | undefined,
  ) {
    if (!file || !selected) {
      return;
    }

    resetMessages();

    if (!detectFileType(file)) {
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

      await loadDocuments(
        selected.employee_id,
      );

      setSuccess(
        'Employee document uploaded.',
      );
    } catch (cause) {
      setError(
        errorMessage(
          cause,
          'The document could not be uploaded.',
        ),
      );
    } finally {
      setUploading(false);

      if (fileInputRef.current) {
        fileInputRef.current.value =
          '';
      }
    }
  }

  async function downloadDocument(
    employeeDocument:
      EmployeeDocument,
  ) {
    if (!selected) {
      return;
    }

    resetMessages();

    try {
      await downloadEmployeeDocument(
        selected.employee_id,
        employeeDocument,
      );
    } catch (cause) {
      setError(
        errorMessage(
          cause,
          'The document could not be downloaded.',
        ),
      );
    }
  }

  async function exportDirectory() {
    resetMessages();
    setExporting(true);

    try {
      const directory =
        await listEmployees('');

      exportEmployeeCsv(directory);
    } catch (cause) {
      setError(
        errorMessage(
          cause,
          'The employee directory could not be exported.',
        ),
      );
    } finally {
      setExporting(false);
    }
  }

  function employeeList(
    records: Employee[],
  ) {
    return (
      <ul className="employees__people">
        {records.map((employee) => {
          const currentInvitation =
            selectedId === employee.employee_id
              ? invitation
              : null;

          return (
            <li key={employee.employee_id}>
              <button
                type="button"
                className={`employees__person ${
                  selectedId === employee.employee_id
                    ? 'is-selected'
                    : ''
                }`}
                onClick={() => {
                  setSelectedId(employee.employee_id);
                  resetMessages();
                }}
              >
                <span
                  className="employees__avatar"
                  aria-hidden="true"
                >
                  {employee.first_name[0]}
                  {employee.last_name[0]}
                </span>

                <span className="employees__person-copy">
                  <strong>
                    {employee.first_name}{' '}
                    {employee.last_name}
                  </strong>

                  <small>
                    {employee.job_title ||
                      'No role recorded'}
                  </small>

                  <span
                    className={`employees__account ${accountTone(
                      employee,
                      currentInvitation,
                    )}`}
                  >
                    <span
                      className="employees__account-dot"
                      aria-hidden="true"
                    />

                    {accountLabel(
                      employee,
                      currentInvitation,
                    )}
                  </span>
                </span>

                <span
                  className={`employees__status employees__status--${employee.employment_status}`}
                >
                  {statusLabel(
                    employee.employment_status,
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    );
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
                loading ||
                exporting
              }
              onClick={() =>
                void exportDirectory()
              }
            >
              {exporting
                ? 'Preparing…'
                : 'Export spreadsheet'}
            </button>

            <button
              type="button"
              className="employees__primary"
              onClick={
                openCreateDrawer
              }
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
            <>
              {currentEmployees.length > 0
                ? employeeList(currentEmployees)
                : (
                    <p className="employees__empty">
                      No current employees.
                    </p>
                  )}

              {formerEmployees.length > 0 ? (
                <section className="employees__archive">
                  <button
                    type="button"
                    className="employees__archive-toggle"
                    aria-expanded={formerSectionOpen}
                    aria-controls="former-employees-list"
                    onClick={() =>
                      setFormerEmployeesOpen(
                        (open) => !open,
                      )
                    }
                  >
                    <span>
                      Former employees
                      <small>
                        {formerEmployees.length}
                      </small>
                    </span>

                    <span
                      className="employees__archive-chevron"
                      aria-hidden="true"
                    >
                      {formerSectionOpen ? '−' : '+'}
                    </span>
                  </button>

                  {formerSectionOpen ? (
                    <div id="former-employees-list">
                      {employeeList(formerEmployees)}
                    </div>
                  ) : null}
                </section>
              ) : null}
            </>
          )}
        </aside>

        <section
          className="employees__detail"
          aria-label="Employee details"
        >
          {!selected ? (
            <div className="employees__placeholder">
              <h2>
                {employees.length === 0
                  ? 'Add your first employee'
                  : 'Select an employee'}
              </h2>

              <p>
                {employees.length === 0
                  ? 'Create an employee record to start managing work details and documents.'
                  : 'Choose an employee from the directory to view their details.'}
              </p>

              {canManage &&
              employees.length === 0 ? (
                <button
                  type="button"
                  className="employees__primary"
                  onClick={
                    openCreateDrawer
                  }
                >
                  Add employee
                </button>
              ) : null}
            </div>
          ) : (
            <>
              <div className="employees__detail-heading">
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
                    <h2>
                      {
                        selected.first_name
                      }{' '}
                      {
                        selected.last_name
                      }
                    </h2>

                    <div className="employees__identity-statuses">
                      <span
                        className={`employees__status employees__status--${selected.employment_status}`}
                      >
                        {statusLabel(
                          selected.employment_status,
                        )}
                      </span>

                      <span
                        className={`employees__account employees__account--detail ${accountTone(
                          selected,
                          invitation,
                        )}`}
                      >
                        <span
                          className="employees__account-dot"
                          aria-hidden="true"
                        />

                        {accountLabel(
                          selected,
                          invitation,
                        )}
                      </span>
                    </div>
                  </div>
                </div>

                {canManage ? (
                  <button
                    type="button"
                    className="employees__secondary"
                    onClick={() =>
                      openEditDrawer(
                        selected,
                      )
                    }
                  >
                    Edit employee
                  </button>
                ) : null}
              </div>

              <dl className="employees__details">
                <div>
                  <dt>Job title</dt>
                  <dd>
                    {selected.job_title ||
                      'Not recorded'}
                  </dd>
                </div>

                <div>
                  <dt>Department</dt>
                  <dd>
                    {selected.department ||
                      'Not recorded'}
                  </dd>
                </div>

                <div>
                  <dt>Work email</dt>
                  <dd>
                    {selected.email ||
                      'Not recorded'}
                  </dd>
                </div>

                <div>
                  <dt>Phone</dt>
                  <dd>
                    {selected.phone ||
                      'Not recorded'}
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
                  <dt>Start date</dt>
                  <dd>
                    {selected.start_date
                      ? formatDate(
                          selected.start_date,
                        )
                      : 'Not recorded'}
                  </dd>
                </div>
              </dl>

              <section className="employees__account-panel">
                <div className="employees__account-panel-copy">
                  <p className="employees__section-label">
                    VISION-OS access
                  </p>

                  <h3>
                    {invitationLoading
                      ? 'Checking account access…'
                      : accountLabel(
                          selected,
                          invitation,
                        )}
                  </h3>

                  {selected.linked_user_id ? (
                    <p>
                      This employee is linked
                      to an active VISION-OS
                      user account.
                    </p>
                  ) : invitation ? (
                    <>
                      <p>
                        {invitationLabel(
                          invitation,
                        )}{' '}
                        for{' '}
                        <strong>
                          {
                            invitation.role_name
                          }
                        </strong>
                        .
                      </p>

                      <small>
                        Sent to{' '}
                        {invitation.email}.{' '}
                        {invitation.status ===
                        'pending'
                          ? `Expires ${formatDate(
                              invitation.expires_at,
                            )}.`
                          : ''}
                      </small>
                    </>
                  ) : (
                    <p>
                      This employee does not
                      currently have a linked
                      account or invitation.
                    </p>
                  )}
                </div>

                {canManage &&
                !selected.linked_user_id &&
                selected.employment_status !==
                  'terminated' ? (
                  <div className="employees__account-panel-actions">
                    {invitation?.status ===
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
                          ? 'Working…'
                          : 'Revoke invitation'}
                      </button>
                    ) : (
                      <>
                        {isOwner ? (
                          <select
                            className="employees__compact-select"
                            value={
                              form.account_role
                            }
                            onChange={(event) =>
                              setForm({
                                ...form,
                                account_role:
                                  event.target
                                    .value as EmployeeInvitationRole,
                              })
                            }
                            aria-label="Invitation role"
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
                            !selected.email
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
                        Contracts and supporting
                        employee records.
                      </p>
                    </div>

                    <label className="employees__upload">
                      <input
                        ref={
                          fileInputRef
                        }
                        type="file"
                        accept=".pdf,.docx,.png,.jpg,.jpeg"
                        disabled={
                          uploading
                        }
                        onChange={(event) =>
                          void uploadFile(
                            event.target
                              .files?.[0],
                          )
                        }
                      />

                      <span className="employees__secondary">
                        {uploading
                          ? 'Uploading…'
                          : 'Add document'}
                      </span>
                    </label>
                  </div>

                  {documents.length === 0 ? (
                    <p className="employees__empty">
                      No employee documents have
                      been uploaded.
                    </p>
                  ) : (
                    <ul className="employees__documents-list">
                      {documents.map(
                        (
                          employeeDocument,
                        ) => (
                          <li
                            key={
                              employeeDocument.employee_document_id
                            }
                          >
                            <span className="employees__file-type">
                              FILE
                            </span>

                            <span className="employees__file-copy">
                              <strong>
                                {
                                  employeeDocument.file_name
                                }
                              </strong>

                              <small>
                                {formatBytes(
                                  employeeDocument.byte_size,
                                )}
                                {' · '}
                                {employeeDocument.uploaded_at
                                  ? formatDate(
                                      employeeDocument.uploaded_at,
                                    )
                                  : 'Ready'}
                              </small>
                            </span>

                            <button
                              type="button"
                              className="employees__text-button"
                              onClick={() =>
                                void downloadDocument(
                                  employeeDocument,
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
          )}
        </section>
      </div>

      {drawerMode ? (
        <div className="employees__drawer-layer">
          <button
            type="button"
            className="employees__drawer-backdrop"
            aria-label="Close employee form"
            onClick={closeDrawer}
          />

          <aside
            className="employees__drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="employee-drawer-title"
          >
            <header className="employees__drawer-header">
              <div>
                <p className="employees__eyebrow">
                  Employee record
                </p>

                <h2 id="employee-drawer-title">
                  {drawerMode === 'create'
                    ? 'Add employee'
                    : 'Edit employee'}
                </h2>

                <p>
                  {drawerMode === 'create'
                    ? 'Record their work details and choose whether to send account access.'
                    : 'Update the employee’s work details and employment status.'}
                </p>
              </div>

              <button
                ref={closeButtonRef}
                type="button"
                className="employees__drawer-close"
                aria-label="Close employee form"
                title="Close"
                disabled={busy}
                onClick={closeDrawer}
              >
                ×
              </button>
            </header>

            <form
              className="employees__form"
              onSubmit={(event) =>
                void saveEmployee(event)
              }
            >
              <div className="employees__drawer-body">
                {formError ? (
                  <p
                    className="employees__error"
                    role="alert"
                  >
                    {formError}
                  </p>
                ) : null}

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
                      onChange={(event) =>
                        setForm({
                          ...form,
                          first_name:
                            event.target
                              .value,
                        })
                      }
                      onBlur={() =>
                        setForm((current) => ({
                          ...current,
                          first_name:
                            normalizeText(
                              current.first_name,
                            ),
                        }))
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
                      onChange={(event) =>
                        setForm({
                          ...form,
                          last_name:
                            event.target
                              .value,
                        })
                      }
                      onBlur={() =>
                        setForm((current) => ({
                          ...current,
                          last_name:
                            normalizeText(
                              current.last_name,
                            ),
                        }))
                      }
                    />
                  </label>

                  <label className="employees__field-wide">
                    Work email
                    <input
                      className="employees__input"
                      type="email"
                      required={
                        drawerMode ===
                          'create' &&
                        form.invite_account
                      }
                      maxLength={254}
                      value={form.email}
                      onChange={(event) =>
                        setForm({
                          ...form,
                          email:
                            event.target
                              .value,
                        })
                      }
                      onBlur={() =>
                        setForm((current) => ({
                          ...current,
                          email:
                            normalizeEmail(
                              current.email,
                            ),
                        }))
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
                      onChange={(event) =>
                        setForm({
                          ...form,
                          phone:
                            event.target
                              .value,
                        })
                      }
                      onBlur={() =>
                        setForm((current) => ({
                          ...current,
                          phone:
                            normalizePhone(
                              current.phone,
                            ),
                        }))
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
                      onChange={(event) =>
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
                    Job title
                    <input
                      className="employees__input"
                      maxLength={120}
                      value={
                        form.job_title
                      }
                      onChange={(event) =>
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
                      onChange={(event) =>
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
                    Employment status
                    <select
                      className="employees__input"
                      value={
                        form.employment_status
                      }
                      onChange={(event) =>
                        setForm({
                          ...form,
                          employment_status:
                            event.target
                              .value as Employee['employment_status'],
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
                    <label>
                      Manager
                      <select
                        className="employees__input"
                        value={
                          form.manager_user_id ??
                          ''
                        }
                        onChange={(event) =>
                          setForm({
                            ...form,
                            manager_user_id:
                              event.target
                                .value
                                ? Number(
                                    event.target
                                      .value,
                                  )
                                : null,
                          })
                        }
                      >
                        <option value="">
                          Not assigned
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
                              {manager.name}
                            </option>
                          ),
                        )}
                      </select>
                    </label>
                  ) : null}
                </div>

                {drawerMode ===
                'create' ? (
                  <fieldset className="employees__access-choice">
                    <legend>
                      VISION-OS account
                    </legend>

                    <label className="employees__choice">
                      <input
                        type="radio"
                        name="account-choice"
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
                          Create the employee record
                          and email an invitation to
                          access VISION-OS.
                        </small>
                      </span>
                    </label>

                    <label className="employees__choice">
                      <input
                        type="radio"
                        name="account-choice"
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
                          Add the employee directory
                          record without sending an
                          invitation.
                        </small>
                      </span>
                    </label>

                    {form.invite_account ? (
                      <label className="employees__role-field">
                        Account role

                        {isOwner ? (
                          <select
                            className="employees__input"
                            value={
                              form.account_role
                            }
                            onChange={(
                              event,
                            ) =>
                              setForm({
                                ...form,
                                account_role:
                                  event.target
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
                        ) : (
                          <input
                            className="employees__input"
                            value="Operations Staff"
                            disabled
                          />
                        )}

                        <small>
                          {isOwner
                            ? 'Owners may invite Managers or Operations Staff.'
                            : 'Managers may invite Operations Staff assigned to their team.'}
                        </small>
                      </label>
                    ) : null}
                  </fieldset>
                ) : null}
              </div>

              <footer className="employees__drawer-footer">
                <button
                  type="button"
                  className="employees__secondary"
                  disabled={busy}
                  onClick={closeDrawer}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="employees__primary"
                  disabled={busy}
                >
                  {busy
                    ? drawerMode ===
                      'create'
                      ? 'Adding employee…'
                      : 'Saving changes…'
                    : drawerMode ===
                        'create'
                      ? form.invite_account
                        ? 'Add and send invitation'
                        : 'Add employee'
                      : 'Save changes'}
                </button>
              </footer>
            </form>
          </aside>
        </div>
      ) : null}
    </main>
  );
}

