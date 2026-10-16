import { useEffect, useState } from 'react';

import {
  downloadPayslip,
  linkEmployeeAccount,
  listPayslipAccounts,
  listPayslips,
  uploadPayslip,
} from '../../lib/employeePayslipsApi';

import type {
  EmployeePayslip,
  PayslipAccountData,
} from '../../lib/employeePayslipsApi';

import './payslips.css';

type Props = {
  permissions: string[];
};

function periodLabel(period: string): string {
  const date = new Date(`${period}T00:00:00`);
  return new Intl.DateTimeFormat(undefined, {
    month: 'long',
    year: 'numeric',
  }).format(date);
}

function dateLabel(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value));
}

export default function EmployeePayslipsPage({
  permissions,
}: Props) {
  const canManage = permissions.includes('payslips.manage');

  const [payslips, setPayslips] = useState<EmployeePayslip[]>([]);
  const [accountData, setAccountData] =
    useState<PayslipAccountData | null>(null);
  const [linkedValues, setLinkedValues] =
    useState<Record<number, string>>({});
  const [employeeId, setEmployeeId] = useState('');
  const [payPeriod, setPayPeriod] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function reload() {
    const rows = await listPayslips();
    setPayslips(rows);

    if (canManage) {
      const links = await listPayslipAccounts();
      setAccountData(links);
      setLinkedValues(
        Object.fromEntries(
          links.employees.map((employee) => [
            employee.employee_id,
            employee.linked_user_id
              ? String(employee.linked_user_id)
              : '',
          ]),
        ),
      );
    }
  }

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError(null);

      try {
        const rows = await listPayslips();

        if (!active) return;
        setPayslips(rows);

        if (canManage) {
          const links = await listPayslipAccounts();
          if (!active) return;

          setAccountData(links);
          setLinkedValues(
            Object.fromEntries(
              links.employees.map((employee) => [
                employee.employee_id,
                employee.linked_user_id
                  ? String(employee.linked_user_id)
                  : '',
              ]),
            ),
          );
        }
      } catch (cause) {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : 'Payslips could not be loaded.',
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [canManage]);

  async function handleUpload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!employeeId || !payPeriod || !file) {
      setError('Select an employee, pay month, and PDF file.');
      return;
    }

    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setError('Payslips must be PDF files.');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setError('Payslip files must be 10 MiB or smaller.');
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      await uploadPayslip(Number(employeeId), payPeriod, file);
      setFile(null);
      setEmployeeId('');
      setPayPeriod('');
      const input = document.getElementById('payslip-file') as HTMLInputElement | null;
      if (input) input.value = '';
      await reload();
      setNotice('Payslip uploaded and available to the permitted account(s).');
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'The payslip could not be uploaded.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function saveAccountLink(id: number) {
    const value = linkedValues[id] ?? '';

    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      await linkEmployeeAccount(id, value ? Number(value) : null);
      await reload();
      setNotice('Employee account link saved.');
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'The employee account could not be linked.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDownload(payslip: EmployeePayslip) {
    setError(null);

    try {
      await downloadPayslip(payslip);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'The payslip could not be downloaded.',
      );
    }
  }

  return (
    <main className="payslips">
      <header className="payslips__header">
        <div>
          <p className="payslips__eyebrow">Money</p>
          <h1>Payslips</h1>
          <p>
            {canManage
              ? 'Upload monthly payslips and connect employee login accounts.'
              : 'Payslips you are authorised to view.'}
          </p>
        </div>
      </header>

      {error && <p className="payslips__message payslips__message--error" role="alert">{error}</p>}
      {notice && <p className="payslips__message" role="status">{notice}</p>}

      {canManage && (
        <>
          <section className="payslips__panel">
            <div className="payslips__panel-heading">
              <div>
                <h2>Upload a payslip</h2>
                <p>Only the selected employee and authorised managers can access it.</p>
              </div>
            </div>

            <form className="payslips__upload" onSubmit={(event) => void handleUpload(event)}>
              <label>
                Employee
                <select
                  required
                  value={employeeId}
                  onChange={(event) => setEmployeeId(event.target.value)}
                >
                  <option value="">Select employee</option>
                  {accountData?.employees.map((employee) => (
                    <option key={employee.employee_id} value={employee.employee_id}>
                      {employee.name}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Pay month
                <input
                  required
                  type="month"
                  value={payPeriod}
                  onChange={(event) => setPayPeriod(event.target.value)}
                />
              </label>

              <label>
                Payslip PDF
                <input
                  id="payslip-file"
                  required
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                />
              </label>

              <button className="payslips__button" type="submit" disabled={busy}>
                {busy ? 'Uploading…' : 'Upload payslip'}
              </button>
            </form>
          </section>

          <section className="payslips__panel">
            <div className="payslips__panel-heading">
              <div>
                <h2>Employee account links</h2>
                <p>
                  Link each directory record to the employee’s sign-in account.
                  Matching emails were linked automatically where possible.
                </p>
              </div>
            </div>

            {!accountData || accountData.employees.length === 0 ? (
              <p className="payslips__empty">No employee records are available.</p>
            ) : (
              <div className="payslips__links">
                {accountData.employees.map((employee) => (
                  <div className="payslips__link-row" key={employee.employee_id}>
                    <div>
                      <strong>{employee.name}</strong>
                      <small>
                        {employee.linked_user_email
                          ? `Linked to ${employee.linked_user_email}`
                          : 'No login account linked'}
                      </small>
                    </div>
                    <select
                      aria-label={`Login account for ${employee.name}`}
                      value={linkedValues[employee.employee_id] ?? ''}
                      onChange={(event) =>
                        setLinkedValues((current) => ({
                          ...current,
                          [employee.employee_id]: event.target.value,
                        }))
                      }
                    >
                      <option value="">No account linked</option>
                      {accountData.accounts.map((account) => (
                        <option key={account.user_id} value={account.user_id}>
                          {account.name} — {account.email}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="payslips__button payslips__button--secondary"
                      disabled={busy}
                      onClick={() => void saveAccountLink(employee.employee_id)}
                    >
                      Save link
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      <section className="payslips__panel">
        <div className="payslips__panel-heading">
          <div>
            <h2>{canManage ? 'Employee payslips' : 'Available payslips'}</h2>
            <p>Download a payslip to view the original PDF.</p>
          </div>
          <span className="payslips__count">{payslips.length}</span>
        </div>

        {loading ? (
          <p className="payslips__empty">Loading payslips…</p>
        ) : payslips.length === 0 ? (
          <p className="payslips__empty">
            No payslips are available for your account.
          </p>
        ) : (
          <div className="payslips__table-wrap">
            <table className="payslips__table">
              <thead>
                <tr>
                  {canManage && <th>Employee</th>}
                  <th>Pay period</th>
                  <th>File</th>
                  <th>Uploaded</th>
                  <th><span className="sr-only">Download</span></th>
                </tr>
              </thead>
              <tbody>
                {payslips.map((payslip) => (
                  <tr key={payslip.payslip_id}>
                    {canManage && <td>{payslip.employee_name}</td>}
                    <td>{periodLabel(payslip.pay_period)}</td>
                    <td>{payslip.file_name}</td>
                    <td>{dateLabel(payslip.uploaded_at)}</td>
                    <td>
                      <button
                        className="payslips__text-button"
                        type="button"
                        onClick={() => void handleDownload(payslip)}
                      >
                        Download PDF
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}