// SPDX-License-Identifier: AGPL-3.0-only
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import { UiText, WebLanguageProvider, WebLanguageSwitch } from './webLocale';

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
