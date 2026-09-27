import { Icon } from './Icon';

export function X(props: Parameters<typeof Icon>[0]) {
  return (
    <Icon {...props}>
      <path d="m5 5 10 10" />
      <path d="M15 5 5 15" />
    </Icon>
  );
}
