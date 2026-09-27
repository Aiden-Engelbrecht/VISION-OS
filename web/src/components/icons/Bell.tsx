import { Icon } from './Icon';

export function Bell(props: Parameters<typeof Icon>[0]) {
  return (
    <Icon {...props}>
      <path d="M5 8a5 5 0 0 1 10 0c0 3 1 5 2 6H3c1-1 2-3 2-6Z" />
      <path d="M8 17a2 2 0 0 0 4 0" />
    </Icon>
  );
}
