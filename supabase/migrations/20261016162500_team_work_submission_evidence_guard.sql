create or replace function vision_private.require_task_completion_evidence()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if old.status = 'draft'
     and new.status = 'submitted'
  then
    if new.completion_note is null
       or length(btrim(new.completion_note)) = 0
    then
      raise sqlstate 'PT400'
        using message =
          'Add a completion note before submitting this work.';
    end if;

    if not exists (
      select 1
      from public.task_completion_evidence evidence
      where evidence.business_id = new.business_id
        and evidence.task_completion_submission_id =
          new.task_completion_submission_id
        and evidence.upload_state = 'ready'
    )
    then
      raise sqlstate 'PT400'
        using message =
          'Upload at least one evidence file before submitting this work.';
    end if;
  end if;

  return new;
end;
$function$;

drop trigger if exists
  require_task_completion_evidence_before_submit
on public.task_completion_submission;

create trigger
  require_task_completion_evidence_before_submit
before update of status
on public.task_completion_submission
for each row
execute function
  vision_private.require_task_completion_evidence();