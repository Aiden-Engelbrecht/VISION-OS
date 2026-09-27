import { Icon } from './Icon';

export function BarChart(props: Parameters<typeof Icon>[0]) {
  return (
    <Icon {...props}>
      <path d="M4 17V9" />
      <path d="M10 17V4" />
      <path d="M16 17v-6" />
      <path d="M3 17h14" />
    </Icon>
  );
}
