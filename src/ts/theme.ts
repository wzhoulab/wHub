/**
 * @author Nicolas CARPi / Deltablot
 * @author Moustapha Camara / Deltablot
 * @copyright 2026 Nicolas CARPi
 * @see https://www.elabftw.net Official website
 * @license AGPL-3.0
 * @package elabftw
*/

export enum ThemeVariant {
  Auto = 0,
  Light = 1,
  Dark = 2,
  Midnight = 3,
}

export enum AppTheme {
  Light = 'light',
  Dark = 'dark',
}

export type SupportedThemeVariant = ThemeVariant.Auto | ThemeVariant.Light | ThemeVariant.Dark;

/** Persisted Midnight (3) is a legacy preference; treat it as Dark. */
export const normalizeThemeVariant = (variant: ThemeVariant): SupportedThemeVariant => {
  switch (variant) {
  case ThemeVariant.Midnight:
  case ThemeVariant.Dark:
    return ThemeVariant.Dark;
  case ThemeVariant.Light:
    return ThemeVariant.Light;
  default:
    return ThemeVariant.Auto;
  }
};

const themeClasses = ['dark-mode', 'midnight'] as const;

export const isThemeVariant = (value: number): value is ThemeVariant => {
  return Object.values(ThemeVariant).includes(value);
};

export const applyTheme = (themeVariant: ThemeVariant): void => {
  const normalized = normalizeThemeVariant(themeVariant);
  document.documentElement.classList.remove(...themeClasses);
  if (normalized === ThemeVariant.Dark) {
    document.documentElement.classList.add('dark-mode');
  }
};

export const updateThemeControls = (themeVariant: ThemeVariant): void => {
  const normalized = normalizeThemeVariant(themeVariant);
  document.querySelectorAll<HTMLElement>('[data-current-theme]')
    .forEach(control => {
      control.dataset.currentTheme = String(normalized);
    });
};

export const getAppTheme = (): AppTheme => {
  const classes = document.documentElement.classList;
  // Midnight is legacy-only; normalize any stale class to Dark.
  if (classes.contains('midnight') || classes.contains('dark-mode')) {
    return AppTheme.Dark;
  }
  return AppTheme.Light;
};

// for components like tinymce that have either light / dark only
export const isDarkTheme = (): boolean => {
  return getAppTheme() !== AppTheme.Light;
};

export const getAgGridTheme = (): string => {
  switch (getAppTheme()) {
  case AppTheme.Dark:
    return 'ag-theme-alpine-dark';
  case AppTheme.Light:
    return 'ag-theme-alpine';
  }
};
