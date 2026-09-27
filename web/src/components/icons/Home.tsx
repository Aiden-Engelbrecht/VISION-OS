import { Icon } from './Icon';

export function Home(props: Parameters<typeof Icon>[0]) {
  return (
    <Icon {...props}>
      <path d="M3 8.5 10 3l7 5.5V16a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 16Z" />
      <path d="M8 17.5v-5h4v5" />
    </Icon>
  );
}
