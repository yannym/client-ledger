export const UI_SCALE_STORAGE_KEY = 'AtelierLedger_UiScale_v1';
export const UI_SCALE_MIN = 80;
export const UI_SCALE_MAX = 125;
export const UI_SCALE_STEP = 5;
export const UI_SCALE_DEFAULT = 100;
export const UI_SCALE_PRESETS = [85, 95, 100, 110, 120] as const;

export function clampUiScale(value: number): number {
  if (!Number.isFinite(value)) return UI_SCALE_DEFAULT;
  const clamped = Math.max(UI_SCALE_MIN, Math.min(UI_SCALE_MAX, value));
  return Math.round(clamped / UI_SCALE_STEP) * UI_SCALE_STEP;
}

export function loadSavedUiScale(): number {
  try {
    const raw = localStorage.getItem(UI_SCALE_STORAGE_KEY);
    if (!raw) return UI_SCALE_DEFAULT;
    return clampUiScale(Number(raw));
  } catch {
    return UI_SCALE_DEFAULT;
  }
}

export function applyUiScaleToDocument(scalePercent: number): number {
  const safe = clampUiScale(scalePercent);
  const root = document.documentElement;
  root.style.fontSize = `${safe}%`;
  root.style.setProperty('--ui-scale', String(safe / 100));
  try {
    localStorage.setItem(UI_SCALE_STORAGE_KEY, String(safe));
  } catch {
    // Ignore storage quota errors
  }
  return safe;
}
