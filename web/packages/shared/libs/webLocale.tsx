// SPDX-License-Identifier: AGPL-3.0-only
import React, { createContext, useContext, useState } from 'react';

import {
  type Language,
  initialLanguage,
  preference,
  setUiLanguage,
  translate,
} from 'design/uiLabel';
export { translate } from 'design/uiLabel';
const Locale = createContext<{
  language: Language;
  switchLanguage?: () => void;
}>({ language: 'en' });
export function WebLanguageProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [language, setLanguage] = useState(initialLanguage);
  React.useEffect(() => {
    document.documentElement.lang = language;
    setUiLanguage(language);
  }, [language]);
  function switchLanguage() {
    const next = language === 'en' ? 'zh-CN' : 'en';
    const inConsole = !!document.querySelector(
      '#app [data-web-language-switch]'
    );
    if (
      inConsole &&
      !window.confirm(
        translate(
          language,
          'Switching languages will reload the page. Save your changes first.'
        )
      )
    )
      return;
    setUiLanguage(next);
    setLanguage(next);
    try {
      window.localStorage.setItem(preference, next);
      if (inConsole) window.location.reload();
    } catch {
      /* Use memory only when browser storage is blocked. */
    }
  }
  return (
    <Locale.Provider value={{ language, switchLanguage }}>
      {children}
    </Locale.Provider>
  );
}
export function useWebText() {
  const { language } = useContext(Locale);
  return (text: string) => translate(language, text);
}
export function UiText({ text }: { text: string }) {
  const t = useWebText();
  return <>{t(text)}</>;
}
export function WebLanguageSwitch() {
  const { language, switchLanguage } = useContext(Locale);
  if (!switchLanguage) return null;
  const english = language === 'en';
  const hint = english ? '切换到简体中文' : 'Switch to English';
  return (
    <button
      type="button"
      data-web-language-switch="true"
      lang={english ? 'zh-CN' : 'en'}
      title={hint}
      aria-label={hint}
      style={{
        background: 'transparent',
        border: '1px solid currentColor',
        borderRadius: 6,
        color: 'inherit',
        cursor: 'pointer',
        fontSize: 13,
        padding: '4px 10px',
        marginInlineEnd: 12,
        whiteSpace: 'nowrap',
      }}
      onClick={switchLanguage}
    >
      {english ? '中文' : 'EN'}
    </button>
  );
}
