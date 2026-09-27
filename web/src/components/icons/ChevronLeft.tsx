import { Icon } from './Icon';

export function ChevronLeft(props: Parameters<typeof Icon>[0]) {
  return (
    <Icon {...props}>
      <path d="m12 5-5 5 5 5" />
    </Icon>
  );
}
