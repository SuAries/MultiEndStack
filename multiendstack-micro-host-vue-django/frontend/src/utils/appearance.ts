/** Defaults chosen for WCAG AA contrast of white label text on the swatch. */
export const ACCENT_COLORS = ['#065f46', '#1d4ed8', '#5b21b6', '#9a3412', '#9f1239'] as const;

export interface AppearanceExtras {
  contentWidth: 'regular' | 'wide' | 'fluid';
  fontScale: 'sm' | 'md' | 'lg';
  radius: 'sharp' | 'soft' | 'round';
  colorWeak: boolean;
  grayMode: boolean;
}

const STORAGE_KEY = 'multiendstack.appearance.extras';
const DEFAULTS: AppearanceExtras = {
  contentWidth: 'regular',
  fontScale: 'md',
  radius: 'soft',
  colorWeak: false,
  grayMode: false,
};

const FONT_SCALE: Record<AppearanceExtras['fontScale'], string> = {
  sm: '0.92',
  md: '1',
  lg: '1.1',
};

const RADIUS: Record<AppearanceExtras['radius'], string> = {
  sharp: '2px',
  soft: '8px',
  round: '14px',
};

const CONTENT_MAX: Record<AppearanceExtras['contentWidth'], string> = {
  regular: '1100px',
  wide: '1400px',
  fluid: 'none',
};

export function readAppearanceExtras(): AppearanceExtras {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULTS };
    return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<AppearanceExtras>) };
  } catch {
    return { ...DEFAULTS };
  }
}

export function writeAppearanceExtras(extras: AppearanceExtras): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(extras));
}

export function applyAppearanceExtras(extras: AppearanceExtras): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const nextWidth = CONTENT_MAX[extras.contentWidth];
  const nextFont = FONT_SCALE[extras.fontScale];
  const nextRadius = RADIUS[extras.radius];
  // Skip no-op writes to avoid style recalc / layout jitter on every settings touch.
  if (root.dataset.contentWidth !== extras.contentWidth) root.dataset.contentWidth = extras.contentWidth;
  if (root.dataset.fontScale !== extras.fontScale) root.dataset.fontScale = extras.fontScale;
  if (root.dataset.radius !== extras.radius) root.dataset.radius = extras.radius;
  if (root.dataset.colorWeak !== String(extras.colorWeak)) root.dataset.colorWeak = String(extras.colorWeak);
  if (root.dataset.grayMode !== String(extras.grayMode)) root.dataset.grayMode = String(extras.grayMode);
  if (root.style.getPropertyValue('--font-scale') !== nextFont) root.style.setProperty('--font-scale', nextFont);
  if (root.style.getPropertyValue('--control-radius') !== nextRadius) {
    root.style.setProperty('--control-radius', nextRadius);
  }
  if (root.style.getPropertyValue('--content-max') !== nextWidth) {
    root.style.setProperty('--content-max', nextWidth);
  }
}
