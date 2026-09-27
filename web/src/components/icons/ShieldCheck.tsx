import { Icon } from './Icon';

export function ShieldCheck(props: Parameters<typeof Icon>[0]) {
  return (
    <Icon {...props}>
      <path d="M10 2.5 4 5v5c0 3.5 2.5 6.4 6 7.5 3.5-1.1 6-4 6-7.5V5Z" />
      <path d="m7.5 9.5 2 2 4-4" />
    </Icon>
  );
}
