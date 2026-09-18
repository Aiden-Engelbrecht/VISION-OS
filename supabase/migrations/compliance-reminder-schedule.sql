-- Create or update the hourly reminder schedule.
select cron.schedule(
  'vision-compliance-reminders',
  '0 * * * *',
  $$select vision_private.generate_compliance_reminders();$$
);

-- Verify that the job exists and is active.
select
  jobid,
  jobname,
  schedule,
  active
from cron.job
where jobname = 'vision-compliance-reminders';

-- Check execution history.
-- No rows is normal before the first scheduled run.
select
  j.jobname,
  d.status,
  d.return_message,
  d.start_time,
  d.end_time
from cron.job_run_details d
join cron.job j using (jobid)
where j.jobname = 'vision-compliance-reminders'
order by d.start_time desc
limit 5;