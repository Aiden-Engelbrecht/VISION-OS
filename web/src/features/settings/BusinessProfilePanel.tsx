import {
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from 'react';

import {
  Button,
  Drawer,
  Field,
  Input,
  Panel,
  Select,
  StatusDot,
} from '../../components/ui';

import {
  settingsErrorMessage,
  updateBusinessSettings,
  type BusinessSettings,
  type UpdateBusinessSettingsInput,
} from '../../lib/settingsApi';

const currencies = [
  {
    code: 'ZAR',
    label: 'ZAR — South African Rand',
  },
  {
    code: 'USD',
    label: 'USD — US Dollar',
  },
  {
    code: 'EUR',
    label: 'EUR — Euro',
  },
  {
    code: 'GBP',
    label: 'GBP — British Pound',
  },
  {
    code: 'AUD',
    label: 'AUD — Australian Dollar',
  },
  {
    code: 'CAD',
    label: 'CAD — Canadian Dollar',
  },
  {
    code: 'BWP',
    label: 'BWP — Botswana Pula',
  },
  {
    code: 'NAD',
    label: 'NAD — Namibian Dollar',
  },
];

function toNullable(value: string): string | null {
  const cleaned = value.trim();

  return cleaned.length > 0 ? cleaned : null;
}

function formFrom(
  business: BusinessSettings,
): UpdateBusinessSettingsInput {
  return {
    business_name: business.business_name,
    registration_number: business.registration_number,
    vat_number: business.vat_number,
    industry: business.industry,
    email: business.email,
    phone: business.phone,
    address: business.address,
    timezone: business.timezone,
    currency: business.currency,
  };
}

function displayValue(value: string | null): string {
  return value ?? 'Not provided';
}

function currencyLabel(currency: string): string {
  return (
    currencies.find((item) => item.code === currency)
      ?.label ?? currency
  );
}

type BusinessProfilePanelProps = {
  business: BusinessSettings;
  canManageBusiness: boolean;
  onSaved: (business: BusinessSettings) => void;
};

export default function BusinessProfilePanel({
  business,
  canManageBusiness,
  onSaved,
}: BusinessProfilePanelProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [form, setForm] =
    useState<UpdateBusinessSettingsInput>(
      formFrom(business),
    );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setForm(formFrom(business));
  }, [business]);

  const hasChanges = useMemo(
    () =>
      JSON.stringify(form) !==
      JSON.stringify(formFrom(business)),
    [business, form],
  );

  function openDrawer() {
    setForm(formFrom(business));
    setError(null);
    setDrawerOpen(true);
  }

  function closeDrawer() {
    if (!saving) {
      setDrawerOpen(false);
      setError(null);
    }
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    setSaving(true);
    setError(null);

    try {
      const saved = await updateBusinessSettings(form);

      onSaved(saved);
      setDrawerOpen(false);
    } catch (saveError) {
      setError(settingsErrorMessage(saveError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Panel
        title="Business profile"
        subtitle="Your organisation’s legal and primary contact information."
        actions={
          canManageBusiness ? (
            <Button
              variant="primary"
              size="sm"
              onClick={openDrawer}
            >
              Edit business information
            </Button>
          ) : (
            <StatusDot tone="neutral">
              View only
            </StatusDot>
          )
        }
      >
        <dl className="settings-branch__details">
          <div>
            <dt>Business name</dt>
            <dd>{business.business_name}</dd>
          </div>

          <div>
            <dt>Industry</dt>
            <dd>{displayValue(business.industry)}</dd>
          </div>

          <div>
            <dt>Registration number</dt>
            <dd>
              {displayValue(business.registration_number)}
            </dd>
          </div>

          <div>
            <dt>VAT number</dt>
            <dd>{displayValue(business.vat_number)}</dd>
          </div>

          <div>
            <dt>Business email</dt>
            <dd>{displayValue(business.email)}</dd>
          </div>

          <div>
            <dt>Business phone</dt>
            <dd>{displayValue(business.phone)}</dd>
          </div>

          <div>
            <dt>Registered address</dt>
            <dd>{displayValue(business.address)}</dd>
          </div>

          <div>
            <dt>Currency</dt>
            <dd>{currencyLabel(business.currency)}</dd>
          </div>

          <div>
            <dt>Timezone</dt>
            <dd>{business.timezone}</dd>
          </div>
        </dl>
      </Panel>

      <Drawer
        open={drawerOpen}
        title="Edit business information"
        subtitle="Update the details shown in your business profile."
        locked={saving}
        onClose={closeDrawer}
        footer={
          <>
            <Button
              variant="ghost"
              disabled={saving}
              onClick={closeDrawer}
            >
              Cancel
            </Button>

            <Button
              variant="primary"
              loading={saving}
              disabled={!hasChanges}
              form="business-profile-form"
              type="submit"
            >
              Save changes
            </Button>
          </>
        }
      >
        <form
          id="business-profile-form"
          className="settings-form"
          onSubmit={(event) => {
            void handleSubmit(event);
          }}
        >
          {error ? (
            <p
              className="settings-feedback settings-feedback--error"
              role="alert"
            >
              {error}
            </p>
          ) : null}

          <Field
            label="Business name"
            htmlFor="settings-business-name"
          >
            <Input
              id="settings-business-name"
              value={form.business_name}
              maxLength={200}
              required
              autoFocus
              onChange={(event) => {
                setForm((current) => ({
                  ...current,
                  business_name: event.target.value,
                }));
              }}
            />
          </Field>

          <Field
            label="Industry"
            htmlFor="settings-industry"
          >
            <Input
              id="settings-industry"
              value={form.industry ?? ''}
              maxLength={150}
              onChange={(event) => {
                setForm((current) => ({
                  ...current,
                  industry: toNullable(event.target.value),
                }));
              }}
            />
          </Field>

          <Field
            label="Registration number"
            htmlFor="settings-registration-number"
          >
            <Input
              id="settings-registration-number"
              value={form.registration_number ?? ''}
              maxLength={100}
              onChange={(event) => {
                setForm((current) => ({
                  ...current,
                  registration_number: toNullable(
                    event.target.value,
                  ),
                }));
              }}
            />
          </Field>

          <Field
            label="VAT number"
            htmlFor="settings-vat-number"
          >
            <Input
              id="settings-vat-number"
              value={form.vat_number ?? ''}
              maxLength={50}
              onChange={(event) => {
                setForm((current) => ({
                  ...current,
                  vat_number: toNullable(event.target.value),
                }));
              }}
            />
          </Field>

          <Field
            label="Business email"
            htmlFor="settings-business-email"
          >
            <Input
              id="settings-business-email"
              type="email"
              value={form.email ?? ''}
              maxLength={254}
              onChange={(event) => {
                setForm((current) => ({
                  ...current,
                  email: toNullable(event.target.value),
                }));
              }}
            />
          </Field>

          <Field
            label="Business phone"
            htmlFor="settings-business-phone"
          >
            <Input
              id="settings-business-phone"
              type="tel"
              value={form.phone ?? ''}
              maxLength={50}
              onChange={(event) => {
                setForm((current) => ({
                  ...current,
                  phone: toNullable(event.target.value),
                }));
              }}
            />
          </Field>

          <Field
            label="Registered address"
            htmlFor="settings-business-address"
          >
            <Input
              id="settings-business-address"
              value={form.address ?? ''}
              maxLength={500}
              onChange={(event) => {
                setForm((current) => ({
                  ...current,
                  address: toNullable(event.target.value),
                }));
              }}
            />
          </Field>

          <Field
            label="Currency"
            htmlFor="settings-currency"
          >
            <Select
              id="settings-currency"
              value={form.currency}
              onChange={(event) => {
                setForm((current) => ({
                  ...current,
                  currency: event.target.value,
                }));
              }}
            >
              {currencies.map((currency) => (
                <option
                  key={currency.code}
                  value={currency.code}
                >
                  {currency.label}
                </option>
              ))}
            </Select>
          </Field>

          <Field
            label="Timezone"
            htmlFor="settings-timezone"
          >
            <Select
              id="settings-timezone"
              value={form.timezone}
              onChange={(event) => {
                setForm((current) => ({
                  ...current,
                  timezone: event.target.value,
                }));
              }}
            >
              <option value="Africa/Johannesburg">
                Africa/Johannesburg
              </option>
            </Select>
          </Field>
        </form>
      </Drawer>
    </>
  );
}