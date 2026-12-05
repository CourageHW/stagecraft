export * from './types';
import type { SceneDocument } from '../core/types';
import { PROVIDER_DEFAULTS, runByokDirector } from './llmDirector';
import { runLocalDirector } from './localDirector';
import type { DirectorProviderConfig, DirectorResponse, QuickPromptPreset } from './types';

export { applySceneOperations, cloneScene, DIRECTOR_LIMITS } from './operations';
export { runLocalDirector } from './localDirector';
export {
  VIDEO_GEN_PROVIDERS,
  craftImageToVideoPrompt,
  extractVideoPosterAndMeta,
  generateVideoFromActiveSlide,
  type VideoGenConfig,
  type VideoGenProgress,
  type VideoGenProviderId,
  type VideoGenResult,
} from './videoGenerator';
export {
  PROVIDER_DEFAULTS,
  runByokDirector,
  buildSystemPrompt,
  summarizeScene,
  extractDirectorJson,
  parseRasterDataUrl,
} from './llmDirector';

export const DIRECTOR_QUICK_PROMPTS: QuickPromptPreset[] = [
  {
    id: 'keynote',
    label: 'Apple Keynote Auto-Direct',
    prompt: 'Auto-direct an Apple Keynote 3D zoom tour with silky springs and a highlight callout',
    badge: '3D',
  },
  {
    id: 'reels',
    label: '9:16 Reels + Stripe Hook',
    prompt: 'Switch to 9:16 Reels with iPhone frame, warm sunset backdrop, and add a Stripe $2,480 payout notification at 1.2s',
    badge: 'Reels',
  },
  {
    id: 'search',
    label: 'Spotlight Search Opener',
    prompt: 'Add a Spotlight search bar typing "How to turn screenshots into 3D video" from 0.4s to 3.4s and zoom 1.8x into center',
    badge: 'Hook',
  },
  {
    id: 'readme',
    label: 'GitHub README Hero',
    prompt: 'Optimize for README 2:1 hero with obsidian aurora backdrop, 1.7x zoom at 2.2s, and +340% faster metric badge',
    badge: 'SVG',
  },
  {
    id: 'ko-viral',
    label: '릴스 바이럴 자동 연출',
    prompt: '릴스 바이럴 자동 연출해줘',
    badge: 'KO',
  },
  {
    id: 'ko-coffee',
    label: '커피 추출 & 스팀 영상화',
    prompt: '커피가 천천히 추출되며 김이 올라오는 영상으로 만들고 2초에 컵으로 1.9배 줌인해줘',
    badge: 'I2V',
  },
  {
    id: 'ko-zoom',
    label: '우측 상단 줌 + 결제 알림',
    prompt: '2초에 우측 상단 2배 줌인하고 3초에 Stripe 50만원 결제 알림 추가해줘',
    badge: 'KO',
  },
];

/**
 * Single entry point for the studio: routes to the free local engine, or to a
 * bring-your-own-key LLM provider when one is configured.
 */
export async function directScene(
  doc: SceneDocument,
  prompt: string,
  config?: Partial<DirectorProviderConfig>,
  signal?: AbortSignal,
): Promise<DirectorResponse> {
  if (!config || !config.provider || config.provider === 'local') {
    return runLocalDirector(doc, prompt);
  }
  const defaults = PROVIDER_DEFAULTS[config.provider];
  return runByokDirector(
    doc,
    prompt,
    {
      provider: config.provider,
      apiKey: config.apiKey ?? '',
      model: config.model || defaults.defaultModel,
      baseUrl: config.baseUrl || defaults.defaultBaseUrl,
      includeVision: config.includeVision ?? true,
    },
    signal,
  );
}
