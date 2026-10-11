export function validateReportRange(
  from: string,
  to: string,
) {
  if (Boolean(from) !== Boolean(to)) {
    return 'Supply both dates or leave both dates empty.';
  }

  if (from && from > to) {
    return 'The start date must be before the end date.';
  }

  if (
    from &&
    (Date.parse(to) - Date.parse(from)) /
      86400000 >
      366
  ) {
    return 'The reporting period cannot exceed 367 days.';
  }

  return '';
}