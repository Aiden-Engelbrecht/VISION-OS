import { Icon } from './Icon';

export function ScrollText(props: Parameters<typeof Icon>[0]) {
  return (
    <Icon {...props}>
      <path d="M5 4h10a1 1 0 0 1 1 1v11a2 2 0 0 0 2 2H6a2 2 0 0 1-2-2V5a1 1 0 0 1 1-1Z" />
      <path d="M16 16.5h1.5" />
      <path d="M7 8h7" />
      <path d="M7 11h7" />
      <path d="M7 14h4" />
    </Icon>
  );
}
