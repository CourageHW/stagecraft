import type {
  AspectRatioPreset,
  BackgroundPresetId,
  CameraKeyframe,
  CursorKeyframe,
  DeviceFrameStyle,
  HookOverlayItem,
  HookOverlayKind,
  LivingMotionKind,
  OverlayIconId,
  SceneDocument,
  SpringPresetId,
  TemplateId,
} from '../core/types';

export type DirectorProviderId = 'local' | 'openai' | 'anthropic' | 'gemini' | 'ollama';

export interface DirectorProviderConfig {
  provider: DirectorProviderId;
  apiKey: string;
  model: string;
  baseUrl?: string;
  includeVision: boolean;
}

export type SceneOperation =
  | {
      type: 'switch_template';
      templateId: TemplateId;
      preserveMedia?: boolean;
    }
  | {
      type: 'set_title';
      title: string;
    }
  | {
      type: 'set_aspect_ratio';
      aspectRatio: AspectRatioPreset;
    }
  | {
      type: 'set_device_frame';
      deviceFrame: DeviceFrameStyle;
      browserUrl?: string;
    }
  | {
      type: 'set_backdrop';
      preset: BackgroundPresetId;
      primaryColor?: string;
      secondaryColor?: string;
      accentColor?: string;
      paddingRatio?: number;
    }
  | {
      type: 'set_timing';
      durationSec?: number;
      fps?: 30 | 60;
    }
  | {
      type: 'set_polish';
      shadowIntensity?: number;
      glassReflection?: number;
      motionBlur?: number;
      watermarkEnabled?: boolean;
      watermarkText?: string;
    }
  | {
      type: 'add_camera_keyframe';
      timeSec: number;
      zoom: number;
      focusX: number;
      focusY: number;
      rotateXDeg?: number;
      rotateYDeg?: number;
      rotateZDeg?: number;
      springPreset?: Exclude<SpringPresetId, 'custom'>;
    }
  | {
      type: 'add_cursor_click';
      timeSec: number;
      x: number;
      y: number;
      clicked?: boolean;
      style?: 'pointer' | 'hand';
    }
  | {
      type: 'add_overlay';
      kind: HookOverlayKind;
      startSec: number;
      endSec: number;
      position: { x: number; y: number };
      title: string;
      subtitle?: string;
      appName?: string;
      badgeText?: string;
      accentColor?: string;
      icon?: OverlayIconId;
      typingQuery?: string;
      metricValue?: number;
      metricPrefix?: string;
      metricSuffix?: string;
      comparisonRatio?: number;
    }
  | {
      type: 'clear_overlays';
      kind?: HookOverlayKind;
    }
  | {
      type: 'set_all_springs';
      springPreset: Exclude<SpringPresetId, 'custom'>;
    }
  | {
      type: 'set_living_motion';
      kind: LivingMotionKind;
      intensity?: number;
    }
  | {
      type: 'apply_storyboard';
      cameraTrack: Omit<CameraKeyframe, 'id'>[];
      cursorTrack?: Omit<CursorKeyframe, 'id'>[];
      overlayTrack?: Omit<HookOverlayItem, 'id'>[];
    };

export interface ApplyOperationsResult {
  doc: SceneDocument;
  appliedLabels: string[];
  warnings: string[];
}

export interface DirectorResponse {
  doc: SceneDocument;
  operations: SceneOperation[];
  appliedLabels: string[];
  reply: string;
  suggestions: string[];
  providerUsed: DirectorProviderId;
  usedVision: boolean;
  videoMotionSuggestion?: {
    prompt: string;
    livingKind: LivingMotionKind;
  };
}

export interface DirectorMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  appliedLabels?: string[];
  suggestions?: string[];
  providerUsed?: DirectorProviderId;
  usedVision?: boolean;
  error?: boolean;
  timestamp: number;
}

export interface QuickPromptPreset {
  id: string;
  label: string;
  prompt: string;
  badge: string;
}
