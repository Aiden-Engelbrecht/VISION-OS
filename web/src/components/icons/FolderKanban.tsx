import { Icon } from './Icon';

export function FolderKanban(props: Parameters<typeof Icon>[0]) {
  return (
    <Icon {...props}>
      <path d="M3 6a2 2 0 0 1 2-2h3l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
      <path d="M8 10v5" />
      <path d="M12 10v3" />
    </Icon>
  );
}
