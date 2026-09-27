import { Icon } from './Icon';

export function ArrowLeftRight(props: Parameters<typeof Icon>[0]) {
  return (
    <Icon {...props}>
      <path d="M6 5 3 8l3 3" />
      <path d="M3 8h11" />
      <path d="m14 15 3-3-3-3" />
      <path d="M17 12H6" />
    </Icon>
  );
}
