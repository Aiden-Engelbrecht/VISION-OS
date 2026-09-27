import './Tabs.css';

export type TabItem = {
  value: string;
  label: string;
  count?: number;
};

export function Tabs({
  value,
  items,
  onChange,
}: {
  value: string;
  items: TabItem[];
  onChange: (value: string) => void;
}) {
  return (
    <nav className="tabs" aria-label="Section tabs">
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          role="tab"
          aria-selected={value === item.value}
          className={
            value === item.value
              ? 'tabs__tab is-active'
              : 'tabs__tab'
          }
          onClick={() => onChange(item.value)}
        >
          {item.label}
          {typeof item.count === 'number' && (
            <span className="tabs__count">{item.count}</span>
          )}
        </button>
      ))}
    </nav>
  );
}
