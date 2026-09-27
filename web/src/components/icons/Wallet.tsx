import { Icon } from './Icon';

export function Wallet(props: Parameters<typeof Icon>[0]) {
  return (
    <Icon {...props}>
      <path d="M3 7a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v.5" />
      <path d="M3 7v8a2 2 0 0 0 2 2h11a1 1 0 0 0 1-1v-2" />
      <path d="M16 11h2a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-2a2 2 0 0 1 0-4Z" />
    </Icon>
  );
}
