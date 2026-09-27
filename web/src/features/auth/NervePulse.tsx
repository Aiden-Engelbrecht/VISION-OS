import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';

type NervePulseValue = {
  active: string | null;
  pulse: (moduleId: string, durationMs?: number) => void;
};

const NervePulseContext = createContext<NervePulseValue>({
  active: null,
  pulse: () => undefined,
});

export function NervePulseProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [active, setActive] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  const pulse = useCallback((moduleId: string, durationMs = 900) => {
    setActive(moduleId);

    if (timer.current !== null) {
      window.clearTimeout(timer.current);
    }

    timer.current = window.setTimeout(() => {
      setActive((current) => (current === moduleId ? null : current));
    }, durationMs);
  }, []);

  useEffect(() => {
    return () => {
      if (timer.current !== null) {
        window.clearTimeout(timer.current);
      }
    };
  }, []);

  const value = useMemo(() => ({ active, pulse }), [active, pulse]);

  return (
    <NervePulseContext.Provider value={value}>
      {children}
    </NervePulseContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useNervePulse() {
  return useContext(NervePulseContext);
}