begin;

do $$
begin
  if to_regclass(
    'public.verification_submission'
  ) is null then
    raise exception
      'Missing public.verification_submission.';
  end if;

  if to_regprocedure(
    'vision_private.verification_hub_context(text)'
  ) is null then
    raise exception
      'Missing vision_private.verification_hub_context(text).';
  end if;
end;
$$;

create or replace function
  public.verification_withdrawal_metadata(
    p_submission_id integer
  )
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_context jsonb;
  v_business_id integer;
  v_submission public.verification_submission%rowtype;
begin
  if auth.uid() is null then
    raise sqlstate 'PT401'
      using message = 'Please sign in.';
  end if;

  if p_submission_id is null
     or p_submission_id < 1 then
    raise sqlstate 'PT400'
      using message =
        'A valid verification submission ID is required.';
  end if;

  v_context :=
    vision_private.verification_hub_context(
      'verification_hub.manage'
    );

  v_business_id :=
    (v_context ->> 'business_id')::integer;

  select s.*
  into v_submission
  from public.verification_submission s
  where s.verification_submission_id =
      p_submission_id
    and s.business_id = v_business_id;

  if not found then
    raise sqlstate 'PT404'
      using message =
        'Verification submission not found.';
  end if;

  return jsonb_build_object(
    'withdrawn_at',
      v_submission.withdrawn_at,
    'withdrawn_by',
      v_submission.withdrawn_by,
    'withdrawal_reason',
      v_submission.withdrawal_reason
  );
end;
$$;

revoke all on function
  public.verification_withdrawal_metadata(integer)
from public, anon, authenticated;

grant execute on function
  public.verification_withdrawal_metadata(integer)
to authenticated;

select pg_notify(
  'pgrst',
  'reload schema'
);

commit;