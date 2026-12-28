import type { ReactNode } from 'react';

interface AppShellProps {
  sidebar: ReactNode;
  mobileHeader: ReactNode;
  children: ReactNode;
}

export function AppShell({ sidebar, mobileHeader, children }: AppShellProps) {
  return (
    <div className="flex h-dvh w-full overflow-hidden bg-canvas text-fg">
      {sidebar}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden anya-canvas-bg">
        {mobileHeader}
        <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden">{children}</main>
      </div>
    </div>
  );
}
