import { Icon } from './Icon';

export function ListChecks(props: Parameters<typeof Icon>[0]) {
  return (
    <Icon {...props}>
      <path d="M3 5h2l2 2" />
      <path d="M3 10h2l2 2" />
      <path d="M3 15h2l2 2" />
      <path d="M10 6h8" />
      <path d="M10 11h8" />
      <path d="M10 16h8" />
    </Icon>
  );
}
