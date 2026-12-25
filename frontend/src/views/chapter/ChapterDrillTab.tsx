import { useState } from 'react';
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { DragonFlag } from '@/components/brand';
import {
  ActionPillButton,
  Badge,
  BidiText,
  Button,
  DialogContent,
  DialogRoot,
  DoubleBezelPlate,
  EmptyState,
  IconBook,
  IconDotsMore,
  IconDragHandle,
  IconFileCode,
  IconFlame,
  IconFolder,
  IconPlay,
  IconPlus,
  IconSliders,
  IconTarget,
  IconTrash,
  MasteryBar,
  PopoverClose,
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
  SegmentedControl,
} from '@/components/primitives';
import { useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import { useUIStore } from '@/stores';
import type { ActiveSession, ChapterDetail, TopicWithDetails } from '@/types';

export type PoolTypeFilter = 'all' | 'obj' | 'flash';

const SESSION_SIZES = [10, 20, 30, 0] as const;
const SECONDS_PER_QUESTION = 30;

/** Rough duration estimate (~30s per question) for the chapter hero subtitle. */
function estimateMinutes(count: number): number {
  return Math.max(1, Math.round((count * SECONDS_PER_QUESTION) / 60));
}

const MENU_ITEM_CLASS =
  'flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 text-start text-sm text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-accent';

export interface ChapterDrillTabProps {
  chapter: ChapterDetail;
  topics: TopicWithDetails[];
  topicIds: string[];
  activeDrillSession: ActiveSession | null;
  hasResumeForChapter: boolean;
  sessionSize: number;
  onSessionSizeChange: (sz: number) => void;
  typeFilter: PoolTypeFilter;
  onTypeFilterChange: (tf: PoolTypeFilter) => void;
  launching: boolean;
  onResumeSession: () => void;
  onOpenMock?: () => void;
  onLaunchChapterDrill: (mode: 'smart' | 'weak' | 'cram') => void;
  onLaunchTopicDrill: (topic: TopicWithDetails) => void;
  onEditTopicSdtf: (topicId?: string) => void;
  onTrashTopic: (topic: TopicWithDetails) => void;
  onTopicDragEnd: (event: DragEndEvent) => void;
}

export function ChapterDrillTab({
  chapter,
  topics,
  topicIds,
  activeDrillSession,
  hasResumeForChapter,
  sessionSize,
  onSessionSizeChange,
  typeFilter,
  onTypeFilterChange,
  launching,
  onResumeSession,
  onLaunchChapterDrill,
  onLaunchTopicDrill,
  onEditTopicSdtf,
  onTrashTopic,
  onTopicDragEnd,
}: ChapterDrillTabProps) {
  const { t } = useI18n();
  const heraldicThemeEnabled = useUIStore((s) => s.heraldicThemeEnabled);
  const visualEffectsEnabled = useUIStore((s) => s.visualEffectsEnabled);
  const [activePrimerTopic, setActivePrimerTopic] = useState<TopicWithDetails | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const total = chapter.mastery.total;
  const plannedCount = sessionSize === 0 ? total : Math.min(sessionSize, total);
  const resumeAvailable = !launching && hasResumeForChapter && activeDrillSession !== null;

  const typeOptions: ReadonlyArray<{ value: PoolTypeFilter; label: string }> = [
    { value: 'all', label: t('common.all') },
    { value: 'obj', label: t('chapter.filterObjective') },
    { value: 'flash', label: t('chapter.filterFlash') },
  ];

  return (
    <div className="space-y-6">
      {/* Compact Balanced Hero Card: Next Step + Mastery + Chapter-Scoped Modes */}
      <DoubleBezelPlate
        padding="none"
        className={cn('relative overflow-hidden', heraldicThemeEnabled && 'sd-heraldic-plate')}
      >
        {heraldicThemeEnabled ? (
          <div
            aria-hidden="true"
            dir="ltr"
            className="sd-heraldic-watermark pointer-events-none absolute -end-2 -bottom-2 z-0 hidden select-none md:block"
          >
            <DragonFlag
              height={96}
              animated={visualEffectsEnabled}
              initialWind="breeze"
              interactive={false}
            />
          </div>
        ) : null}
        <section
          aria-labelledby="chapter-hero-title"
          className="relative z-10 grid gap-4 p-4 sm:px-5 sm:py-4 md:grid-cols-[minmax(0,1fr)_minmax(280px,360px)] md:items-center"
        >
          <div className="space-y-3 text-start">
            <div className="space-y-0.5">
              <h2 id="chapter-hero-title" className="text-lg font-bold text-ink">
                {t('chapter.hero.title')}
              </h2>
              <p className="text-xs leading-relaxed text-ink-secondary">
                {t('chapter.hero.subtitle', {
                  count: plannedCount,
                  minutes: estimateMinutes(plannedCount),
                })}
              </p>
            </div>

            {resumeAvailable ? (
              <div
                data-testid="chapter-resume-strip"
                className="flex flex-wrap items-center justify-between gap-2.5 rounded-[11px] border border-warning/40 bg-warning/[0.08] px-3 py-2"
              >
                <div className="min-w-0 flex-1 text-start">
                  <div className="text-xs font-bold text-ink">
                    {t('chapter.hero.resumeTitle')}
                  </div>
                  <p className="truncate text-[11.5px] text-ink-secondary">
                    <BidiText>
                      {t('chapter.resumeBanner', { title: activeDrillSession?.title ?? '' })}
                    </BidiText>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onResumeSession}
                  className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-[9px] border border-warning/55 bg-warning/18 px-3 text-xs font-bold text-ink transition-colors hover:bg-warning/28 focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <IconPlay size={13} className="text-warning" />
                  <span>{t('chapter.resumeBtn')}</span>
                </button>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <Button
                key="smart-drill-primary"
                variant="primary"
                size="md"
                leadingIcon={<IconPlay size={15} />}
                disabled={launching || total === 0}
                onClick={() => onLaunchChapterDrill('smart')}
              >
                {t('chapter.hero.startBtn')}
              </Button>

              <Button
                variant="secondary"
                size="md"
                leadingIcon={<IconFlame size={15} className="text-warning" />}
                disabled={launching || total === 0}
                onClick={() => onLaunchChapterDrill('cram')}
              >
                {t('chapter.cramBtn')}
              </Button>

              {chapter.mastery.weak > 0 ? (
                <Button
                  variant="secondary"
                  size="md"
                  leadingIcon={<IconTarget size={15} className="text-danger" />}
                  disabled={launching}
                  onClick={() => onLaunchChapterDrill('weak')}
                >
                  {t('chapter.weakOnlyBtn', { count: chapter.mastery.weak })}
                </Button>
              ) : null}

              <PopoverRoot>
                <PopoverTrigger asChild>
                  <Button variant="ghost" size="md" leadingIcon={<IconSliders size={15} />}>
                    {t('common.customize')}
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-80 space-y-4 p-4">
                  <div className="space-y-2">
                    <div className="text-sm font-semibold text-ink">
                      {t('chapter.customize.sizeLabel')}
                    </div>
                    <SegmentedControl
                      ariaLabel={t('chapter.customize.sizeLabel')}
                      value={sessionSize}
                      onChange={onSessionSizeChange}
                      options={SESSION_SIZES.map((sz) => ({
                        value: sz,
                        label: sz === 0 ? t('common.all') : sz,
                      }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <div className="text-sm font-semibold text-ink">
                      {t('chapter.customize.typeLabel')}
                    </div>
                    <SegmentedControl
                      ariaLabel={t('chapter.customize.typeLabel')}
                      value={typeFilter}
                      onChange={onTypeFilterChange}
                      options={typeOptions}
                    />
                  </div>
                </PopoverContent>
              </PopoverRoot>
            </div>
          </div>

          <div className="space-y-2 rounded-[11px] border border-hairline bg-surface-subtle/60 px-3.5 py-3 text-start">
            <div className="flex items-baseline justify-between gap-2 text-xs text-ink-secondary">
              <span className="flex items-baseline gap-1.5">
                <b className="text-xl font-bold tabular-nums text-ink">{chapter.mastery.mastered}</b>
                <span>{t('chapter.hero.masteredOf', { total })}</span>
              </span>
              <span className="font-mono text-xs font-semibold tabular-nums text-accent">
                {total > 0 ? Math.round((chapter.mastery.mastered / total) * 100) : 0}%
              </span>
            </div>
            <MasteryBar mastery={chapter.mastery} showLegend />
          </div>
        </section>
      </DoubleBezelPlate>

      {/* Sortable topics */}
      <section aria-labelledby="chapter-topics-heading" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="chapter-topics-heading" className="text-base font-bold text-ink">
            {t('chapter.topicsHeading', { count: topics.length })}
          </h2>
          {topics.length > 1 ? (
            <p className="text-xs text-ink-muted">{t('chapter.topicCard.reorderHint')}</p>
          ) : null}
        </div>

        {topics.length === 0 ? (
          <EmptyState
            icon={<IconFolder size={24} />}
            title={t('chapter.emptyTopicsTitle')}
            description={t('chapter.emptyTopicsDesc')}
            action={
              <ActionPillButton icon={<IconPlus size={15} />} onClick={() => onEditTopicSdtf()}>
                {t('chapter.emptyTopicsAction')}
              </ActionPillButton>
            }
          />
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={onTopicDragEnd}
          >
            <SortableContext items={topicIds} strategy={verticalListSortingStrategy}>
              <ul className="sd-surface-plate divide-y divide-hairline rounded-[14px]">
                {topics.map((topic) => (
                  <SortableTopicRow
                    key={topic.id}
                    topic={topic}
                    disabled={launching}
                    onOpenPrimer={() => setActivePrimerTopic(topic)}
                    onDrill={() => onLaunchTopicDrill(topic)}
                    onEditSdtf={() => onEditTopicSdtf(topic.id)}
                    onTrash={() => onTrashTopic(topic)}
                  />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
        )}
      </section>

      {/* Topic Primer Reading Dialog (replaces inline downward accordion) */}
      <DialogRoot
        open={activePrimerTopic !== null}
        onOpenChange={(next) => {
          if (!next) setActivePrimerTopic(null);
        }}
      >
        <DialogContent
          title={activePrimerTopic?.title ?? t('chapter.topicCard.primerBtn')}
          description={
            activePrimerTopic
              ? t('chapter.topicCard.primerDialogSubtitle', {
                  count: activePrimerTopic.mastery.total,
                })
              : undefined
          }
          size="lg"
        >
          {activePrimerTopic?.primer ? (
            <div className="space-y-5 text-start">
              {activePrimerTopic.primer.summary ? (
                <div className="rounded-[12px] border border-accent/25 bg-accent/8 p-4">
                  <BidiText as="p" className="text-sm font-medium leading-relaxed text-ink">
                    {activePrimerTopic.primer.summary}
                  </BidiText>
                </div>
              ) : null}

              {activePrimerTopic.primer.points.length > 0 ? (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    {t('session.primerPointsHeading')}
                  </h3>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {activePrimerTopic.primer.points.map((pt, idx) => (
                      <div
                        key={idx}
                        className="rounded-[12px] border border-hairline bg-surface-subtle/70 p-3.5"
                      >
                        <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-ink">
                          <bdi dir="ltr">{pt.term}</bdi>
                          {pt.ar ? (
                            <span className="font-normal text-accent">({pt.ar})</span>
                          ) : null}
                        </div>
                        {pt.def ? (
                          <BidiText
                            as="p"
                            className="mt-1.5 text-xs leading-relaxed text-ink-secondary"
                          >
                            {pt.def}
                          </BidiText>
                        ) : null}
                        {pt.example ? (
                          <BidiText
                            as="p"
                            className="mt-1.5 rounded-[8px] bg-surface-card px-2.5 py-1.5 text-xs text-ink-muted"
                          >
                            {pt.example}
                          </BidiText>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {activePrimerTopic.primer.compare.length > 0 ? (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    {t('session.primerCompareHeading')}
                  </h3>
                  <div className="space-y-2">
                    {activePrimerTopic.primer.compare.map((cp, idx) => (
                      <div
                        key={`cmp-${idx}`}
                        className="rounded-[12px] border border-hairline bg-surface-subtle/70 px-4 py-3"
                      >
                        <div dir="ltr" className="text-start text-sm font-semibold text-accent">
                          {cp.a} vs {cp.b}
                        </div>
                        <BidiText
                          as="p"
                          className="mt-1 text-xs leading-relaxed text-ink-secondary"
                        >
                          {cp.diff}
                        </BidiText>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="flex items-center justify-end gap-2 border-t border-hairline pt-4">
                <Button variant="ghost" size="md" onClick={() => setActivePrimerTopic(null)}>
                  {t('common.close')}
                </Button>
                <Button
                  variant="primary"
                  size="md"
                  leadingIcon={<IconPlay size={15} />}
                  disabled={launching || activePrimerTopic.mastery.total === 0}
                  onClick={() => {
                    const chosen = activePrimerTopic;
                    setActivePrimerTopic(null);
                    onLaunchTopicDrill(chosen);
                  }}
                >
                  {t('chapter.topicCard.primerStartDrill')}
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </DialogRoot>
    </div>
  );
}

interface SortableTopicRowProps {
  topic: TopicWithDetails;
  disabled: boolean;
  onOpenPrimer: () => void;
  onDrill: () => void;
  onEditSdtf: () => void;
  onTrash: () => void;
}

function SortableTopicRow({
  topic,
  disabled,
  onOpenPrimer,
  onDrill,
  onEditSdtf,
  onTrash,
}: SortableTopicRowProps) {
  const { t } = useI18n();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: topic.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 30 : undefined,
  };

  const m = topic.mastery;
  const started = m.mastered + m.learning + m.weak > 0;
  const primer = topic.primer;
  const hasPrimerDetails =
    Boolean(primer) && ((primer?.points?.length ?? 0) > 0 || (primer?.compare?.length ?? 0) > 0);
  const hasPrimerContent = Boolean(primer?.summary) || hasPrimerDetails;

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={cn(
        'relative first:rounded-t-[13px] last:rounded-b-[13px]',
        isDragging && 'rounded-[13px] bg-surface-float ring-2 ring-accent'
      )}
    >
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 px-4 py-3.5 md:grid-cols-[auto_minmax(0,1fr)_220px_auto]">
        <button
          type="button"
          aria-label={t('chapter.topicCard.dragAria', { title: topic.title })}
          className="inline-flex h-9 w-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-[8px] text-ink-muted hover:bg-surface-subtle hover:text-ink active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-accent"
          {...attributes}
          {...listeners}
        >
          <IconDragHandle size={17} />
        </button>

        <div className="min-w-0 text-start">
          <h3 className="text-[15px] font-semibold leading-snug text-ink">
            <BidiText>{topic.title}</BidiText>
          </h3>
          <p className="mt-0.5 text-xs tabular-nums text-ink-secondary">
            {t('common.questionsCount', { count: m.total })}
            {m.total > 0
              ? ` · ${
                  started
                    ? t('chapter.topicCard.masteredCount', { count: m.mastered })
                    : t('chapter.topicCard.notStarted')
                }`
              : ''}
          </p>
        </div>

        <div className="order-last col-span-full md:order-none md:col-span-1">
          <div className="mb-1.5 flex min-h-5 items-center justify-between gap-2 text-xs">
            <span>
              {m.weak > 0 ? (
                <Badge tone="danger">
                  {m.weak} {t('mastery.weak')}
                </Badge>
              ) : null}
            </span>
            <span className="tabular-nums text-ink-secondary">
              {m.mastered}/{m.total}
            </span>
          </div>
          <MasteryBar mastery={m} barClassName="h-1.5" />
        </div>

        <div className="flex items-center justify-end gap-1.5 md:min-w-[196px]">
          {hasPrimerContent ? (
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<IconBook size={15} />}
              aria-label={t('chapter.topicCard.showPrimer', {
                points: primer?.points.length ?? 0,
                compare: primer?.compare.length ?? 0,
              })}
              onClick={onOpenPrimer}
            >
              {t('chapter.topicCard.primerBtn')}
            </Button>
          ) : null}

          <Button
            variant="secondary"
            size="sm"
            leadingIcon={<IconPlay size={14} />}
            disabled={disabled || m.total === 0}
            onClick={onDrill}
          >
            {t('common.drill')}
          </Button>

          <PopoverRoot>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9"
                aria-label={t('common.moreActions')}
              >
                <IconDotsMore size={18} />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-56 p-1.5">
              <PopoverClose asChild>
                <button type="button" className={MENU_ITEM_CLASS} onClick={onEditSdtf}>
                  <IconFileCode size={17} className="text-ink-muted" />
                  {t('chapter.topicCard.editSource')}
                </button>
              </PopoverClose>
              <div className="my-1 h-px bg-hairline" />
              <PopoverClose asChild>
                <button
                  type="button"
                  onClick={onTrash}
                  className="flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 text-start text-sm text-danger transition-colors hover:bg-danger/10 focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <IconTrash size={17} />
                  {t('chapter.topicCard.trashTopic')}
                </button>
              </PopoverClose>
            </PopoverContent>
          </PopoverRoot>
        </div>
      </div>
    </li>
  );
}
