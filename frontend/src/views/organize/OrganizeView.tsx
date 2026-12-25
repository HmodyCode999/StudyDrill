import { EmptyState, IconFolder } from '@/components/primitives';
import { useI18n } from '@/engine/i18n';
import { useViewEntranceLoader } from '@/hooks';
import { useCatalogStore, useUIStore } from '@/stores';
import { OrganizeExplorerPane } from './OrganizeExplorerPane';

export function OrganizeView() {
  useViewEntranceLoader(400);

  const { t } = useI18n();
  const route = useUIStore((s) => s.route);
  const subjects = useCatalogStore((s) => s.subjects);

  if (subjects.length === 0) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <EmptyState
          icon={<IconFolder size={24} />}
          title={t('organize.noSubjects')}
          description={t('organize.subtitle')}
        />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden">
      <OrganizeExplorerPane
        initialSubjectId={route.subjectId ?? ''}
        initialChapterId={route.chapterId ?? ''}
        initialTopicId={route.topicId ?? null}
      />
    </div>
  );
}
