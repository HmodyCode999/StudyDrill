import { Component, type ErrorInfo, type ReactNode } from 'react';
import { BrandInlineLoader } from '@/components/brand';
import {
  ActionPillButton,
  EmptyState,
  IconDatabase,
  IconRefresh,
  IconWarning,
} from '@/components/primitives';
import { useI18n } from '@/engine/i18n';
import { useCatalogStore, useUIStore } from '@/stores';
import { TrashArchiveView } from '@/views/archive';
import { ChapterView } from '@/views/chapter';
import { ExternalFileView } from '@/views/external';
import { HelpView } from '@/views/help';
import { LibraryView } from '@/views/library';
import { MockExamView } from '@/views/mock';
import { OrganizeView } from '@/views/organize';
import { SessionView } from '@/views/session';
import { SettingsView } from '@/views/settings';
import { ContentStudioView } from '@/views/studio';
import { SubjectView } from '@/views/subject';

interface StageBoundaryProps {
  resetKey: string;
  crashTitle: string;
  goHomeLabel: string;
  onGoHome: () => void;
  children: ReactNode;
}

interface StageBoundaryState {
  error: Error | null;
}

class StageErrorBoundary extends Component<StageBoundaryProps, StageBoundaryState> {
  state: StageBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): StageBoundaryState {
    return { error };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Error state is rendered cleanly below instead of crashing to a blank screen.
  }

  componentDidUpdate(prevProps: StageBoundaryProps): void {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error !== null) {
      this.setState({ error: null });
    }
  }

  render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
          <EmptyState
            icon={<IconWarning size={26} />}
            title={this.props.crashTitle}
            description={this.state.error.message}
            action={
              <ActionPillButton
                icon={<IconRefresh size={15} />}
                onClick={() => {
                  this.setState({ error: null });
                  this.props.onGoHome();
                }}
              >
                {this.props.goHomeLabel}
              </ActionPillButton>
            }
          />
        </div>
      );
    }
    return this.props.children;
  }
}

export interface WorkstationStageProps {
  onRetry?: () => Promise<void> | void;
}

export function WorkstationStage({ onRetry }: WorkstationStageProps = {}) {
  const { t } = useI18n();
  const hydrated = useCatalogStore((s) => s.hydrated);
  const syncStatus = useCatalogStore((s) => s.syncStatus);
  const error = useCatalogStore((s) => s.error);
  const hydrate = useCatalogStore((s) => s.hydrate);
  const route = useUIStore((s) => s.route);
  const navigate = useUIStore((s) => s.navigate);

  const handleRetry = () => {
    if (onRetry) {
      void onRetry();
    } else {
      void hydrate();
    }
  };

  if (!hydrated && syncStatus === 'pending') {
    return <BrandInlineLoader label={t('app.bootHydrating')} />;
  }

  if (!hydrated && syncStatus === 'error') {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <EmptyState
          icon={<IconDatabase size={26} />}
          title={t('layout.stageError.title')}
          description={error ?? t('layout.stageError.fallbackDesc')}
          action={
            <ActionPillButton
              icon={<IconRefresh size={15} />}
              onClick={handleRetry}
            >
              {t('common.retry')}
            </ActionPillButton>
          }
        />
      </div>
    );
  }

  const renderView = () => {
    switch (route.view) {
      case 'subject':
        return <SubjectView subjectId={route.subjectId} />;
      case 'chapter':
        return <ChapterView chapterId={route.chapterId} initialTopicId={route.topicId} />;
      case 'studio':
        return <ContentStudioView />;
      case 'external_file':
        return <ExternalFileView />;
      case 'organize':
        return <OrganizeView />;
      case 'trash_archive':
        return <TrashArchiveView section="archive" />;
      case 'backups':
        return <SettingsView initialTab="backup" />;
      case 'settings':
        return <SettingsView initialTab={route.settingsTab ?? 'general'} />;
      case 'help':
        return <HelpView />;
      case 'session':
        return <SessionView />;
      case 'mock':
        return <MockExamView />;
      case 'library':
      default:
        return <LibraryView />;
    }
  };

  const resetKey = `${route.view}:${route.subjectId ?? ''}:${route.chapterId ?? ''}:${route.organizeMode ?? ''}`;

  return (
    <StageErrorBoundary
      resetKey={resetKey}
      crashTitle={t('layout.stageError.renderCrashTitle')}
      goHomeLabel={t('layout.stageError.goHome')}
      onGoHome={() => navigate({ view: 'library' })}
    >
      {renderView()}
    </StageErrorBoundary>
  );
}
