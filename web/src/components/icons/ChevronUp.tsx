import { Icon } from './Icon';

export function ChevronUp(props: Parameters<typeof Icon>[0]) {
  return (
    <Icon {...props}>
      <path d="m5 12 5-5 5 5" />
    </Icon>
  );
}
