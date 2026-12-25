import { useEffect, useState, type ReactNode } from 'react';
import { BrandLoaderOverlay } from '@/components/brand';
import {
  Button,
  DialogContent,
  DialogRoot,
  DrawerContent,
  DrawerRoot,
  IconSave,
  IconWarning,
} from '@/components/primitives';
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
  const unsavedGuard = useUIStore((s) => s.unsavedGuard);
  const pendingExitAction = useUIStore((s) => s.pendingExitAction);
  const requestAppClose = useUIStore((s) => s.requestAppClose);
  const cancelPendingExit = useUIStore((s) => s.cancelPendingExit);
  const resolvePendingExitDiscard = useUIStore((s) => s.resolvePendingExitDiscard);
  const resolvePendingExitSave = useUIStore((s) => s.resolvePendingExitSave);
  const [savingBeforeExit, setSavingBeforeExit] = useState(false);
  const effectiveCollapsed = sidebarCollapsed;

  useEffect(() => {
    const onNativeCloseRequest = () => {
      requestAppClose();
    };
    window.addEventListener('studydrill:close-requested', onNativeCloseRequest);
    return () => {
      window.removeEventListener('studydrill:close-requested', onNativeCloseRequest);
    };
  }, [requestAppClose]);

  useEffect(() => {
    if (!unsavedGuard) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [unsavedGuard]);

  const handleSaveAndExit = async () => {
    setSavingBeforeExit(true);
    try {
      await resolvePendingExitSave();
    } finally {
      setSavingBeforeExit(false);
    }
  };

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-canvas text-ink">
      {/* Keyboard Skip Link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-[var(--z-toast)] focus:rounded-full focus:bg-accent focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-accent-fg"
      >
        {t('app.skipToContent')}
      </a>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Persistent Desktop Sidebar Rail — fixed-height above status bar, hidden in Zen mode */}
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
      </div>

      {/* Full-width Grounded Status Footer (runs flush beneath both sidebar & main workspace) */}
      {!zenFocusActive ? (
        <footer
          data-testid="app-bottom-statusbar"
          aria-hidden="true"
          className="h-5 shrink-0 border-t border-hairline bg-surface-subtle/85"
        />
      ) : null}

      {/* Global Overlays */}
      <CommandPalette />
      <ToastStack />
      <BrandLoaderOverlay visible={globalLoader.visible} label={globalLoader.label} />

      {/* Unsaved Changes Confirmation Dialog (External .sdtf / Quick Editor / Pending Sync) */}
      <DialogRoot
        open={pendingExitAction !== null && unsavedGuard !== null}
        onOpenChange={(open) => {
          if (!open && !savingBeforeExit) {
            cancelPendingExit();
          }
        }}
      >
        <DialogContent
          title={unsavedGuard?.title ?? t('studio.external.unsavedTitle')}
          description={unsavedGuard?.description}
          size="sm"
          footer={
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <Button
                variant="danger"
                size="sm"
                disabled={savingBeforeExit}
                onClick={resolvePendingExitDiscard}
              >
                {t('studio.external.unsavedDiscardBtn')}
              </Button>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={savingBeforeExit}
                  onClick={cancelPendingExit}
                >
                  {t('studio.external.unsavedCancelBtn')}
                </Button>
                {unsavedGuard?.canSave ? (
                  <Button
                    variant="primary"
                    size="sm"
                    leadingIcon={<IconSave size={14} />}
                    disabled={savingBeforeExit}
                    onClick={() => void handleSaveAndExit()}
                  >
                    {savingBeforeExit
                      ? t('studio.external.statusSaving')
                      : t('studio.external.unsavedSaveBtn')}
                  </Button>
                ) : null}
              </div>
            </div>
          }
        >
          <div className="flex items-start gap-2.5 rounded-[10px] border border-warning/30 bg-warning/10 px-3 py-2.5 text-xs text-ink-secondary">
            <IconWarning size={16} className="mt-0.5 shrink-0 text-warning" />
            <span>{unsavedGuard?.description}</span>
          </div>
        </DialogContent>
      </DialogRoot>
    </div>
  );
}
