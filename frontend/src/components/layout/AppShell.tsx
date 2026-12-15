import type { ReactNode } from 'react';
import { BrandLoaderOverlay } from '@/components/brand';
import { DrawerContent, DrawerRoot } from '@/components/primitives';
import { useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import { useUIStore } from '@/stores';
import { CommandPalette } from './CommandPalette';
import { SidebarRail } from './SidebarRail';
import { ToastStack } from './ToastStack';
import { TopBar } from './TopBar';
import { WorkstationStage } from './WorkstationStage';

export interface AppShellProps {
  children?: ReactNode;
  onRetryBootstrap?: () => Promise<void> | void;
}

export function AppShell({ children, onRetryBootstrap }: AppShellProps) {
  const { t } = useI18n();
  const sidebarCollapsed = useUIStore((s) => s.sidebarCollapsed);
  const zenFocusActive = useUIStore((s) => s.zenFocusActive);
  const toggleSidebar = useUIStore((s) => s.toggleSidebar);
  const mobileDrawerOpen = useUIStore((s) => s.mobileDrawerOpen);
  const setMobileDrawerOpen = useUIStore((s) => s.setMobileDrawerOpen);
  const globalLoader = useUIStore((s) => s.globalLoader);
  const effectiveCollapsed = sidebarCollapsed;

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-canvas text-ink">
      {/* Keyboard Skip Link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-[var(--z-toast)] focus:rounded-full focus:bg-accent focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-accent-fg"
      >
        {t('app.skipToContent')}
      </a>

      {/* Persistent Desktop Sidebar Rail — fixed-height inside app-frame, hidden in Zen mode */}
      {!zenFocusActive ? (
        <aside
          aria-label={t('app.sidebarAria')}
          className={cn(
            'hidden h-full shrink-0 border-e border-hairline transition-[width] duration-200 lg:block',
            effectiveCollapsed ? 'w-[72px]' : 'w-[276px]'
          )}
        >
          <SidebarRail
            collapsed={effectiveCollapsed}
            onToggleCollapse={toggleSidebar}
          />
        </aside>
      ) : null}

      {/* Mobile / Narrow Viewport Drawer */}
      <DrawerRoot open={mobileDrawerOpen} onOpenChange={setMobileDrawerOpen}>
        <DrawerContent
          title="StudyDrill"
          description={t('app.mobileNavDescription')}
          side="start"
          className="p-0"
        >
          <div className="-m-4 h-full">
            <SidebarRail collapsed={false} inDrawer />
          </div>
        </DrawerContent>
      </DrawerRoot>

      {/* Primary Column: Pinned TopBar + Dedicated Scrolling Main Workspace */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {!zenFocusActive ? <TopBar /> : null}
        <main
          id="main-content"
          className="min-h-0 flex-1 overflow-y-auto overflow-x-clip"
        >
          {children ?? <WorkstationStage onRetry={onRetryBootstrap} />}
        </main>
      </div>

      {/* Global Overlays */}
      <CommandPalette />
      <ToastStack />
      <BrandLoaderOverlay visible={globalLoader.visible} label={globalLoader.label} />
    </div>
  );
}
