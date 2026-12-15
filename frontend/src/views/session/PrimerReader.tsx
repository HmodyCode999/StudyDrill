import {
  BidiText,
  Button,
  IconArrowLeft,
  IconArrowRight,
  IconInfo,
  detectDir,
} from '@/components/primitives';
import { useI18n } from '@/engine/i18n';
import type { TopicWithDetails } from '@/types';

export interface PrimerReaderProps {
  topic: TopicWithDetails;
  questionCount: number;
  onStart: () => void;
  onBack: () => void;
}

export function PrimerReader({ topic, questionCount, onStart, onBack }: PrimerReaderProps) {
  const { t, isRTL } = useI18n();
  const uiDir = isRTL ? 'rtl' : 'ltr';
  const BackIcon = isRTL ? IconArrowRight : IconArrowLeft;
  const primer = topic.primer;

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-[var(--z-sticky)] border-b border-hairline bg-canvas">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center px-4 sm:px-6">
          <Button variant="ghost" size="sm" leadingIcon={<BackIcon size={16} />} onClick={onBack}>
            {t('session.primerReader.back')}
          </Button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-36 pt-6 text-start sm:px-6">
        <p className="text-sm font-semibold text-accent">{t('session.primerReader.kicker')}</p>
        <h1 className="mt-2 text-2xl font-bold leading-snug text-ink">
          <BidiText>{topic.title}</BidiText>
        </h1>
        <p className="mt-3 text-lg leading-loose text-ink">
          {t('session.primerReader.lead', { count: questionCount })}
        </p>
        {primer?.summary ? (
          <BidiText as="p" className="mt-2 block text-base leading-loose text-ink-secondary">
            {primer.summary}
          </BidiText>
        ) : null}
        <p className="mt-4 flex items-start gap-2.5 text-base text-ink-secondary">
          <IconInfo size={20} className="mt-1 text-accent" />
          <span>{t('session.primerReader.tip')}</span>
        </p>

        {primer && primer.points.length > 0 ? (
          <section aria-labelledby="primer-points-heading" className="mt-9">
            <h2 id="primer-points-heading" className="text-lg font-bold text-ink">
              {t('session.primerPointsHeading')}
            </h2>
            <ul className="mt-3 divide-y divide-hairline border-y border-hairline">
              {primer.points.map((pt, idx) => (
                <li
                  key={`${pt.term}-${idx}`}
                  dir={detectDir(pt.def || pt.term, uiDir)}
                  className="py-3.5 text-start"
                >
                  <div className="flex flex-wrap items-center gap-2 font-bold text-ink">
                    <bdi dir="ltr">{pt.term}</bdi>
                    {pt.ar ? <span className="font-normal text-accent">({pt.ar})</span> : null}
                  </div>
                  {pt.def ? (
                    <p className="mt-0.5 text-base leading-relaxed text-ink-secondary">
                      <BidiText>{pt.def}</BidiText>
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {primer && primer.compare.length > 0 ? (
          <section aria-labelledby="primer-compare-heading" className="mt-9">
            <h2 id="primer-compare-heading" className="text-lg font-bold text-ink">
              {t('session.primerCompareHeading')}
            </h2>
            <ul className="mt-3 divide-y divide-hairline border-y border-hairline">
              {primer.compare.map((cp, idx) => (
                <li key={idx} dir={detectDir(cp.diff, uiDir)} className="py-3.5 text-start">
                  <div dir="ltr" className="font-bold text-accent">
                    {cp.a} vs {cp.b}
                  </div>
                  <p className="mt-0.5 text-base leading-relaxed text-ink-secondary">
                    <BidiText>{cp.diff}</BidiText>
                  </p>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </main>

      <div className="fixed inset-x-0 bottom-0 z-[var(--z-sticky)] border-t border-hairline bg-canvas px-4 py-3 sm:px-6">
        <div className="mx-auto max-w-3xl">
          <Button variant="primary" size="lg" className="w-full" onClick={onStart}>
            {t('session.primerReader.start', { count: questionCount })}
          </Button>
        </div>
      </div>
    </div>
  );
}
