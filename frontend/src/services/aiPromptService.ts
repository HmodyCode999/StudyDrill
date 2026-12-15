import { bridge, bridgeClient } from '@/engine/platform/bridgeClient';
import { copyToClipboard } from '@/engine/platform/nativeFileIO';
import type { PromptBuildOptions, PromptMode } from '@/types';

export const DEFAULT_EXAM_LANGUAGE = 'English';
export const DEFAULT_EXPLANATION_LANGUAGE = 'Arabic';

export const aiPromptService = {
  getAiGuide: () => bridge.getAiGuide(),

  getAppHelpDoc: async () => {
    try {
      return await bridge.getAppHelpDoc();
    } catch {
      return bridge.getAiGuide();
    }
  },

  buildAiPrompt: (
    mode: PromptMode = 'add_content',
    subjectId: string | null = null,
    chapterId: string | null = null,
    topicId: string | null = null,
    options?: PromptBuildOptions | null
  ) => bridge.buildAiPrompt(mode, subjectId, chapterId, topicId, options),

  persistPromptLanguages: async (
    examLanguage: string,
    explanationLanguage: string
  ): Promise<void> => {
    if (!bridgeClient.isBridgePresent()) return;
    await Promise.allSettled([
      bridge.setPreference('ai_exam_language', examLanguage),
      bridge.setPreference('ai_explanation_language', explanationLanguage),
    ]);
  },

  copyToClipboard,
};
