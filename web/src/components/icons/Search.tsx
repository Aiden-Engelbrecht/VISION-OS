import { Icon } from './Icon';

export function Search(props: Parameters<typeof Icon>[0]) {
  return (
    <Icon {...props}>
      <circle cx="9" cy="9" r="5.5" />
      <path d="m13 13 4 4" />
    </Icon>
  );
}
