import { Icon } from './Icon';

export function Menu(props: Parameters<typeof Icon>[0]) {
  return (
    <Icon {...props}>
      <path d="M3 6h14" />
      <path d="M3 10h14" />
      <path d="M3 14h14" />
    </Icon>
  );
}
