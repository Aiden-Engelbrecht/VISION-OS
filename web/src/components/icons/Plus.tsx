import { Icon } from './Icon';

export function Plus(props: Parameters<typeof Icon>[0]) {
  return (
    <Icon {...props}>
      <path d="M10 4v12" />
      <path d="M4 10h12" />
    </Icon>
  );
}
