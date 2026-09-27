import { Icon } from './Icon';

export function ChevronDown(props: Parameters<typeof Icon>[0]) {
  return (
    <Icon {...props}>
      <path d="m5 8 5 5 5-5" />
    </Icon>
  );
}
