import {
  Badge,
  BidiText,
  Button,
  DoubleBezelPlate,
  IconCalendar,
  IconDotsMore,
  IconDownload,
  IconEdit,
  IconExam,
  IconFlame,
  IconMerge,
  IconPin,
  IconPlay,
  IconPlus,
  IconUpload,
  MasteryBar,
  PopoverClose,
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
  SubjectGlyph,
} from '@/components/primitives';
import { useI18n, type TranslationKey } from '@/engine/i18n';
import type { ExamCountdown } from '@/engine/theme';
import type { SubjectDetail } from '@/types';

const MENU_ITEM_CLASS =
  'flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 text-start text-sm text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink disabled:cursor-not-allowed disabled:opacity-50';

export interface SubjectHeaderCardProps {
  subject: SubjectDetail;
  chaptersCount: number;
  subjectMasteryPct: number;
  countdown: ExamCountdown | null;
  importing: boolean;
  exporting: boolean;
  pinned?: boolean;
  onTogglePin?: () => void;
  onEditSubject: () => void;
  onStartReview: () => void;
  onStartCram: () => void;
  onStartMock: () => void;
  onOpenMerge: () => void;
  onImportPackage: () => void;
  onExportSubject: () => void;
  onAddChapter: () => void;
}

export function SubjectHeaderCard({
  subject,
  chaptersCount,
  subjectMasteryPct,
  countdown,
  importing,
  exporting,
  pinned = false,
  onTogglePin,
  onEditSubject,
  onStartReview,
  onStartCram,
  onStartMock,
  onOpenMerge,
  onImportPackage,
  onExportSubject,
  onAddChapter,
}: SubjectHeaderCardProps) {
  const { t } = useI18n();

  return (
    <DoubleBezelPlate padding="none" className="overflow-hidden">
      <div className="space-y-5 p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 items-start gap-3.5">
            <span
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px]"
              style={{
                backgroundColor: `${subject.color}1E`,
                color: subject.color,
              }}
            >
              <SubjectGlyph icon={subject.icon} subjectId={subject.id} size={25} />
            </span>

            <div className="min-w-0 flex-1 text-start">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-ink">
                  <BidiText>{subject.name}</BidiText>
                </h1>
                {subject.code ? (
                  <Badge tone="accent">
                    <bdi dir="ltr">{subject.code}</bdi>
                  </Badge>
                ) : null}
                <Badge tone="neutral" className="tabular-nums">
                  {t('common.masteryPct', { pct: subjectMasteryPct })}
                </Badge>
              </div>
              {subject.name_en ? (
                <p className="mt-0.5 text-sm text-ink-muted">
                  <bdi dir="ltr">{subject.name_en}</bdi>
                </p>
              ) : null}
              <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-secondary">
                {subject.description ? (
                  <BidiText>{subject.description}</BidiText>
                ) : (
                  t('subject.descriptionFallback', {
                    chapters: chaptersCount,
                    total: subject.mastery.total,
                    mastered: subject.mastery.mastered,
                    weak: subject.mastery.weak,
                  })
                )}
              </p>
            </div>
          </div>

          {/* Exam Countdown & Edit Controls */}
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {countdown ? (
              <div className="flex items-center gap-2.5 rounded-[10px] border border-hairline bg-surface-subtle px-3.5 py-2">
                <IconCalendar size={17} className="text-accent" />
                <div className="text-start">
                  <div className="text-[11px] text-ink-muted">
                    {t('subject.examCountdownLabel')}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-ink">
                      {t(countdown.messageKey as TranslationKey, countdown.params)}
                    </span>
                    <span dir="ltr" className="font-mono text-[11px] text-ink-muted">
                      {countdown.formattedDate}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                leadingIcon={<IconCalendar size={15} />}
                onClick={onEditSubject}
              >
                {t('subject.setExamDate')}
              </Button>
            )}

            {onTogglePin ? (
              <Button
                variant={pinned ? 'secondary' : 'ghost'}
                size="sm"
                leadingIcon={
                  <IconPin
                    size={15}
                    filled={pinned}
                    className={pinned ? 'text-accent' : undefined}
                  />
                }
                aria-pressed={pinned}
                onClick={onTogglePin}
              >
                {pinned ? t('subject.pinnedSubject') : t('subject.pinSubject')}
              </Button>
            ) : null}

            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<IconEdit size={15} />}
              onClick={onEditSubject}
            >
              {t('subject.editSubject')}
            </Button>
          </div>
        </div>

        {/* Mastery Progress Bar */}
        <MasteryBar mastery={subject.mastery} showLegend />
      </div>

      {/* Grounded Footer Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline bg-surface-subtle/60 px-5 py-3.5 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            size="md"
            leadingIcon={<IconPlay size={15} />}
            disabled={subject.mastery.total === 0}
            onClick={onStartReview}
          >
            {t('subject.comprehensiveReview', { count: subject.mastery.total })}
          </Button>

          <Button
            variant="secondary"
            size="md"
            leadingIcon={<IconFlame size={15} className="text-warning" />}
            disabled={subject.mastery.total === 0}
            onClick={onStartCram}
          >
            {t('subject.cramReview')}
          </Button>

          <Button
            variant="secondary"
            size="md"
            leadingIcon={<IconExam size={15} className="text-accent" />}
            disabled={subject.mastery.total === 0}
            onClick={onStartMock}
          >
            {t('subject.mockExam')}
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            leadingIcon={<IconPlus size={14} />}
            onClick={onAddChapter}
          >
            {t('subject.addChapter')}
          </Button>

          <PopoverRoot>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                leadingIcon={<IconDotsMore size={16} />}
                aria-label={t('subject.moreTools')}
              >
                {t('subject.moreTools')}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-56 p-1.5">
              <PopoverClose asChild>
                <button
                  type="button"
                  disabled={chaptersCount < 2}
                  onClick={onOpenMerge}
                  className={MENU_ITEM_CLASS}
                >
                  <IconMerge size={16} className="text-ink-muted" />
                  <span>{t('subject.mergeChapters')}</span>
                </button>
              </PopoverClose>
              <PopoverClose asChild>
                <button
                  type="button"
                  disabled={importing}
                  onClick={onImportPackage}
                  className={MENU_ITEM_CLASS}
                >
                  <IconUpload size={16} className="text-ink-muted" />
                  <span>{importing ? t('subject.importing') : t('subject.importPackage')}</span>
                </button>
              </PopoverClose>
              <PopoverClose asChild>
                <button
                  type="button"
                  disabled={exporting || chaptersCount === 0}
                  onClick={onExportSubject}
                  className={MENU_ITEM_CLASS}
                >
                  <IconDownload size={16} className="text-ink-muted" />
                  <span>{exporting ? t('subject.exporting') : t('subject.exportSubject')}</span>
                </button>
              </PopoverClose>
            </PopoverContent>
          </PopoverRoot>
        </div>
      </div>
    </DoubleBezelPlate>
  );
}
