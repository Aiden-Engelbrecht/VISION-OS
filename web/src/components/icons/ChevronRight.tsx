import { Icon } from './Icon';

export function ChevronRight(props: Parameters<typeof Icon>[0]) {
  return (
    <Icon {...props}>
      <path d="m8 5 5 5-5 5" />
    </Icon>
  );
}
