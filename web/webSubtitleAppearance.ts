export type WebSubtitlePreset = 'cinema' | 'glass' | 'contrast';
export type WebSubtitleSize = 'small' | 'medium' | 'large';
export type WebSubtitleStyle = { preset: WebSubtitlePreset; size: WebSubtitleSize };

const STORAGE_KEY = 'kathrine.web.subtitleStyle.v1';
export const DEFAULT_WEB_SUBTITLE_STYLE: WebSubtitleStyle = { preset: 'cinema', size: 'medium' };

export const WEB_SUBTITLE_PRESETS: { id: WebSubtitlePreset; label: string; description: string }[] = [
  { id: 'cinema', label: 'Cinema', description: 'Crisp white with soft drop shadow' },
  { id: 'glass', label: 'Soft glass', description: 'Translucent dark backdrop' },
  { id: 'contrast', label: 'High contrast', description: 'Warm yellow on solid dark bar' },
];

export const WEB_SUBTITLE_SIZES: { id: WebSubtitleSize; label: string }[] = [
  { id: 'small', label: 'Compact' },
  { id: 'medium', label: 'Standard' },
  { id: 'large', label: 'Large' },
];

export function loadWebSubtitleStyle(): WebSubtitleStyle {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_WEB_SUBTITLE_STYLE;
    const parsed = JSON.parse(raw) as Partial<WebSubtitleStyle>;
    const preset: WebSubtitlePreset = parsed.preset === 'glass' || parsed.preset === 'contrast' ? parsed.preset : 'cinema';
    const size: WebSubtitleSize = parsed.size === 'small' || parsed.size === 'large' ? parsed.size : 'medium';
    return { preset, size };
  } catch {
    return DEFAULT_WEB_SUBTITLE_STYLE;
  }
}

export function saveWebSubtitleStyle(style: WebSubtitleStyle): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(style));
  } catch {
    // Ignore storage quota / private mode failures.
  }
}
