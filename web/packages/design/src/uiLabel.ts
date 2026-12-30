// SPDX-License-Identifier: AGPL-3.0-only
// Only call on UI text. Never pass credentials, command output or resource identifiers.
import { zh } from './zhCN';
export type Language = 'en' | 'zh-CN';
export const preference = 'teleport.web.ui.language';
export function initialLanguage(): Language {
  if (typeof window === 'undefined') return 'en';
  try {
    const value = window.localStorage.getItem(preference);
    if (value === 'zh-CN' || value === 'en') return value;
  } catch {
    return 'en';
  }
  return /^zh(?:-|$)/i.test(window.navigator.language) ? 'zh-CN' : 'en';
}
let active = initialLanguage();
export function setUiLanguage(language: Language) {
  active = language;
}
export function translate(language: Language, text: string): string {
  return language === 'zh-CN' && Object.prototype.hasOwnProperty.call(zh, text)
    ? zh[text]
    : text;
}
export function uiLabel(text: string, contextual?: string) {
  return active === 'zh-CN' && contextual
    ? contextual
    : translate(active, text);
}

export function isChineseUI() {
  return active === 'zh-CN';
}
