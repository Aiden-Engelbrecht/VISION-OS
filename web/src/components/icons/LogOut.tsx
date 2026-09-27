import { Icon } from './Icon';

export function LogOut(props: Parameters<typeof Icon>[0]) {
  return (
    <Icon {...props}>
      <path d="M12 15v3a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v3" />
      <path d="M10 10h7" />
      <path d="m14 7 3 3-3 3" />
    </Icon>
  );
}
