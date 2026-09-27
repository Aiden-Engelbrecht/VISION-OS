import { Icon } from './Icon';

export function FileText(props: Parameters<typeof Icon>[0]) {
  return (
    <Icon {...props}>
      <path d="M5 3h7l4 4v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" />
      <path d="M12 3v4h4" />
      <path d="M7 12h6" />
      <path d="M7 15h4" />
    </Icon>
  );
}
