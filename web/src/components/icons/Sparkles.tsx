import { Icon } from './Icon';

export function Sparkles(props: Parameters<typeof Icon>[0]) {
  return (
    <Icon {...props}>
      <path d="M10 3v3" />
      <path d="M10 14v3" />
      <path d="M3 10h3" />
      <path d="M14 10h3" />
      <path d="m5 5 1.5 1.5" />
      <path d="m13.5 13.5 1.5 1.5" />
      <path d="M5 15l1.5-1.5" />
      <path d="M13.5 6.5 15 5" />
    </Icon>
  );
}
