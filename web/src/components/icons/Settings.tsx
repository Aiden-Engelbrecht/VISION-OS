import { Icon } from './Icon';

export function Settings(props: Parameters<typeof Icon>[0]) {
  return (
    <Icon {...props}>
      <circle cx="10" cy="10" r="2.5" />
      <path d="M10 2v2" />
      <path d="M10 16v2" />
      <path d="m4.3 4.3 1.4 1.4" />
      <path d="m14.3 14.3 1.4 1.4" />
      <path d="M2 10h2" />
      <path d="M16 10h2" />
      <path d="m4.3 15.7 1.4-1.4" />
      <path d="m14.3 5.7 1.4-1.4" />
    </Icon>
  );
}
