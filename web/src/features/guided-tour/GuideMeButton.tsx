import { Sparkles } from '../../components/icons';

type GuideMeButtonProps = {
  onClick: () => void;
};

export function GuideMeButton({
  onClick,
}: GuideMeButtonProps) {
  return (
    <button
      type="button"
      className="guided-tour-trigger"
      data-tour="guide-me-button"
      onClick={onClick}
      aria-label="Start the VISION-OS guided tour"
      title="Guide me through VISION-OS"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '36px',
        height: '36px',
        flexShrink: 0,
        borderRadius: '8px',
        background: 'transparent',
        border: 'none',
        color: 'var(--text-muted, #687168)',
        cursor: 'pointer',
        transition: 'background 0.2s ease, color 0.2s ease',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.background = 'var(--surface-2, #f4f1e7)';
        e.currentTarget.style.color = 'var(--text, #1d2a20)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = 'transparent';
        e.currentTarget.style.color = 'var(--text-muted, #687168)';
      }}
    >
      <Sparkles size={20} />
    </button>
  );
}