import { useEffect } from 'react';

const APP_NAME = 'TinkerShape';

/** Names the open design in the title bar or browser tab, and only the app once it is closed. */
export function useWindowTitle(design?: string): void {
  useEffect(() => {
    document.title = design ? `${design} – ${APP_NAME}` : APP_NAME;
    return () => {
      document.title = APP_NAME;
    };
  }, [design]);
}
