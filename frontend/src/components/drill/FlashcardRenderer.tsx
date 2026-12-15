import { BidiText, Button } from '@/components/primitives';
import type { UserQuestionResponse } from '@/engine/drill';
import { useI18n } from '@/engine/i18n';
import type { FlashPayload, Question } from '@/types';

export interface FlashcardRendererProps {
  question: Question;
  locked: boolean;
  revealed: boolean;
  onReveal: () => void;
  onSubmit: (response: UserQuestionResponse) => void;
}

export function FlashcardRenderer({
  question,
  locked,
  revealed,
  onReveal,
  onSubmit,
}: FlashcardRendererProps) {
  const { t } = useI18n();
  const flashPayload = question.payload as FlashPayload;
  const bullets = flashPayload.bullets ?? [];

  return (
    <div className="space-y-4">
      {!revealed && !locked ? (
        <Button variant="primary" size="lg" className="w-full" onClick={onReveal}>
          {t('drill.revealFlashcard')}
        </Button>
      ) : (
        <>
          <ul className="sd-surface-plate divide-y divide-hairline rounded-[14px] px-4 text-base">
            {bullets.map((bullet, idx) => {
              const colonIdx = bullet.indexOf(':');
              return (
                <li key={idx} className="py-3 leading-relaxed text-ink">
                  {colonIdx > 0 && colonIdx < 48 ? (
                    <>
                      <strong className="font-semibold text-accent">
                        <BidiText>{bullet.slice(0, colonIdx + 1)}</BidiText>
                      </strong>{' '}
                      <BidiText>{bullet.slice(colonIdx + 1).trimStart()}</BidiText>
                    </>
                  ) : (
                    <BidiText>{bullet}</BidiText>
                  )}
                </li>
              );
            })}
          </ul>

          {!locked ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Button
                variant="primary"
                size="lg"
                onClick={() => onSubmit({ kind: 'flash', selfCorrect: true })}
              >
                {t('drill.knewIt')}
              </Button>
              <Button
                variant="danger"
                size="lg"
                onClick={() => onSubmit({ kind: 'flash', selfCorrect: false })}
              >
                {t('drill.notSolidYet')}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
