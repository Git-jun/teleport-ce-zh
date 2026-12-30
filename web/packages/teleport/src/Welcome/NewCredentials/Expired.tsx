/**
 * Teleport
 * Copyright (C) 2023  Gravitational, Inc.
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program.  If not, see <http://www.gnu.org/licenses/>.
 */

import { uiLabel } from 'design/uiLabel';
import { H2, Link, P1 } from 'design';

import { OnboardCard } from 'teleport/components/Onboard';

export function Expired({ resetMode = false }) {
  const titleCodeTxt = resetMode ? 'Reset' : 'Invitation';
  const paraCodeTxt = resetMode ? 'reset' : 'invite';

  return (
    <OnboardCard>
      <H2 textAlign="center" mb={3}>
        {titleCodeTxt} {uiLabel('Code Expired')}
      </H2>
      <P1>
        {uiLabel('It appears that your')} {paraCodeTxt}{' '}
        {uiLabel(
          "code isn't valid anymore. Please contact your account administrator and request another"
        )}{' '}
        {paraCodeTxt} {uiLabel('link or open a')}{' '}
        <Link href="https://support.goteleport.com">
          {uiLabel('support ticket')}
        </Link>
        .
      </P1>
    </OnboardCard>
  );
}
