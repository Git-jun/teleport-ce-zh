// SPDX-License-Identifier: AGPL-3.0-only
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import { initialLanguage, preference, translate } from 'design/uiLabel';

import { UiText, WebLanguageProvider, WebLanguageSwitch } from './webLocale';

afterEach(() => {
  localStorage.removeItem(preference);
  jest.restoreAllMocks();
});

test('uses a saved language before the browser language', () => {
  jest.spyOn(navigator, 'language', 'get').mockReturnValue('zh-CN');
  expect(initialLanguage()).toBe('zh-CN');
  localStorage.setItem(preference, 'en');
  expect(initialLanguage()).toBe('en');
});

test('keeps protocol identifiers and unknown text unchanged', () => {
  for (const text of [
    'root',
    'OIDC',
    'tctl tokens ls',
    'env: prod',
    '未知字段',
  ]) {
    expect(translate('zh-CN', text)).toBe(text);
  }
  expect(translate('en', 'Delete User?')).toBe('Delete User?');
  expect(translate('zh-CN', 'Delete User?')).toBe('确认删除用户？');
});

test('does not change language or preferences when reload is cancelled', () => {
  localStorage.setItem(preference, 'en');
  const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
  render(
    <div id="app">
      <WebLanguageProvider>
        <WebLanguageSwitch />
        <UiText text="Connect" />
      </WebLanguageProvider>
    </div>
  );
  fireEvent.click(screen.getByRole('button', { name: '切换到简体中文' }));
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem(preference)).toBe('en');
  expect(screen.getByText('Connect')).toBeInTheDocument();
});

test('switches the management UI without changing raw content', () => {
  const key = 'teleport.web.ui.language';
  localStorage.removeItem(key);
  const view = (
    <WebLanguageProvider>
      <WebLanguageSwitch />
      <UiText text="Connect" />
      <span>ops-headscale</span>
    </WebLanguageProvider>
  );
  const first = render(view);
  fireEvent.click(screen.getByRole('button', { name: '切换到简体中文' }));
  expect(first.container.textContent).toContain('连接ops-headscale');
  first.unmount();
  const second = render(view);
  expect(second.container.textContent).toContain('连接ops-headscale');
  fireEvent.click(screen.getByRole('button', { name: 'Switch to English' }));
  expect(second.container.textContent).toContain('Connectops-headscale');
  localStorage.removeItem(key);
});
