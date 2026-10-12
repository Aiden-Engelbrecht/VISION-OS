begin;

alter table public.business
  drop constraint if exists business_currency_check;

alter table public.business
  add constraint business_currency_check
  check (
    currency in (
      'ZAR',
      'USD',
      'EUR',
      'GBP',
      'AUD',
      'CAD',
      'BWP',
      'NAD'
    )
  );

create or replace function public.update_business_settings(
  p_business_name text,
  p_registration_number text default null,
  p_vat_number text default null,
  p_industry text default null,
  p_email text default null,
  p_phone text default null,
  p_address text default null,
  p_timezone text default 'Africa/Johannesburg',
  p_currency text default 'ZAR'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_user public.system_user%rowtype;
  v_business public.business%rowtype;

  v_business_name text;
  v_registration_number text;
  v_vat_number text;
  v_industry text;
  v_email text;
  v_phone text;
  v_address text;
  v_timezone text;
  v_currency text;
begin
  v_current_user :=
    vision_private.settings_current_user();

  if not vision_private.settings_has_permission(
    v_current_user.user_id,
    'settings.business.manage'
  ) then
    raise exception using
      errcode = 'PT403',
      message =
        'You do not have permission to update the business profile.';
  end if;

  v_business_name := nullif(trim(p_business_name), '');
  v_registration_number :=
    nullif(trim(p_registration_number), '');
  v_vat_number := nullif(trim(p_vat_number), '');
  v_industry := nullif(trim(p_industry), '');
  v_email := nullif(lower(trim(p_email)), '');
  v_phone := nullif(trim(p_phone), '');
  v_address := nullif(trim(p_address), '');
  v_timezone := nullif(trim(p_timezone), '');
  v_currency := nullif(upper(trim(p_currency)), '');

  if v_business_name is null
     or length(v_business_name) > 200 then
    raise exception using
      errcode = 'PT400',
      message =
        'Business name is required and must not exceed 200 characters.';
  end if;

  if v_registration_number is not null
     and length(v_registration_number) > 100 then
    raise exception using
      errcode = 'PT400',
      message =
        'Registration number must not exceed 100 characters.';
  end if;

  if v_vat_number is not null
     and length(v_vat_number) > 50 then
    raise exception using
      errcode = 'PT400',
      message = 'VAT number must not exceed 50 characters.';
  end if;

  if v_industry is not null
     and length(v_industry) > 150 then
    raise exception using
      errcode = 'PT400',
      message = 'Industry must not exceed 150 characters.';
  end if;

  if v_email is not null
     and (
       length(v_email) > 254
       or v_email not like '%_@_%._%'
     ) then
    raise exception using
      errcode = 'PT400',
      message = 'Provide a valid business email address.';
  end if;

  if v_phone is not null
     and length(v_phone) > 50 then
    raise exception using
      errcode = 'PT400',
      message =
        'Phone number must not exceed 50 characters.';
  end if;

  if v_address is not null
     and length(v_address) > 500 then
    raise exception using
      errcode = 'PT400',
      message = 'Address must not exceed 500 characters.';
  end if;

  if v_timezone <> 'Africa/Johannesburg' then
    raise exception using
      errcode = 'PT400',
      message =
        'Africa/Johannesburg is currently the supported timezone.';
  end if;

  if v_currency not in (
    'ZAR',
    'USD',
    'EUR',
    'GBP',
    'AUD',
    'CAD',
    'BWP',
    'NAD'
  ) then
    raise exception using
      errcode = 'PT400',
      message = 'Select a supported currency.';
  end if;

  update public.business
  set
    business_name = v_business_name,
    registration_number = v_registration_number,
    vat_number = v_vat_number,
    industry = v_industry,
    email = v_email,
    phone = v_phone,
    address = v_address,
    timezone = v_timezone,
    currency = v_currency
  where business_id = v_current_user.business_id
  returning *
  into v_business;

  return jsonb_build_object(
    'business_id', v_business.business_id,
    'business_name', v_business.business_name,
    'registration_number', v_business.registration_number,
    'vat_number', v_business.vat_number,
    'industry', v_business.industry,
    'email', v_business.email,
    'phone', v_business.phone,
    'address', v_business.address,
    'timezone', v_business.timezone,
    'currency', v_business.currency
  );
exception
  when unique_violation then
    raise exception using
      errcode = 'PT409',
      message = 'That registration number is already in use.';
end;
$$;

revoke all
on function public.update_business_settings(
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text
)
from public, anon, authenticated;

grant execute
on function public.update_business_settings(
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text
)
to authenticated;

commit;