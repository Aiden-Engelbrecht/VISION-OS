import { Icon } from './Icon';

export function Users(props: Parameters<typeof Icon>[0]) {
  return (
    <Icon {...props}>
      <circle cx="8" cy="7" r="3" />
      <path d="M2.5 16.5a5.5 5.5 0 0 1 11 0" />
      <path d="M14 5.5a2.5 2.5 0 0 1 0 5" />
      <path d="M17.5 16.5a5 5 0 0 0-3-4.6" />
    </Icon>
  );
}
