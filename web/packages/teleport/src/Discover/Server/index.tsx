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
import React from 'react';

import cfg from 'teleport/config';
import { ResourceViewConfig } from 'teleport/Discover/flow';
import { DownloadScript } from 'teleport/Discover/Server/DownloadScript';
import { SetupAccess } from 'teleport/Discover/Server/SetupAccess';
import { TestConnection } from 'teleport/Discover/Server/TestConnection';
import { AwsAccount, Finished, ResourceKind } from 'teleport/Discover/Shared';
import {
  DiscoverDiscoveryConfigMethod,
  DiscoverEvent,
} from 'teleport/services/userEvent';

import { ResourceSpec, ServerLocation } from '../SelectResource';
import { ConfigureDiscoveryService } from '../Shared/ConfigureDiscoveryService';
import { DiscoveryConfigSsm } from './DiscoveryConfigSsm/DiscoveryConfigSsm';
import { ServerWrapper } from './ServerWrapper';

export const ServerResource: ResourceViewConfig<ResourceSpec> = {
  kind: ResourceKind.Server,
  wrapper: (component: React.ReactNode) => (
    <ServerWrapper>{component}</ServerWrapper>
  ),
  shouldPrompt(currentStep, currentView, resourceSpec) {
    if (resourceSpec?.nodeMeta?.location === ServerLocation.Aws) {
      // Allow user to bypass prompting on this step (Connect AWS Connect)
      // on exit because users might need to change route to setup an
      // integration.
      if (currentStep === 0) {
        return false;
      }
    }
    return currentView?.eventName !== DiscoverEvent.Completed;
  },

  views(resource) {
    let configureResourceViews;
    const { nodeMeta } = resource;
    if (
      nodeMeta?.location === ServerLocation.Aws &&
      nodeMeta.discoveryConfigMethod === DiscoverDiscoveryConfigMethod.AwsEc2Ssm
    ) {
      configureResourceViews = [
        {
          title: uiLabel('Connect AWS Account'),
          component: AwsAccount,
          eventName: DiscoverEvent.IntegrationAWSOIDCConnectEvent,
        },
        // Self hosted requires user to manually install a discovery service.
        // Cloud already has a discovery service running, so this step is not required.
        ...(!cfg.isCloud
          ? [
              {
                title: uiLabel('Configure Discovery Service'),
                component: ConfigureDiscoveryService,
                eventName: DiscoverEvent.DeployService,
              },
            ]
          : []),
        {
          title: cfg.isCloud
            ? uiLabel('Configure Auto Discovery Service')
            : uiLabel('Create Discovery Config'),
          component: DiscoveryConfigSsm,
          eventName: DiscoverEvent.CreateDiscoveryConfig,
        },
      ];
    } else {
      configureResourceViews = [
        {
          title: uiLabel('Configure Resource'),
          component: DownloadScript,
          eventName: DiscoverEvent.DeployService,
        },
      ];
    }

    return [
      {
        title: uiLabel('Configure Resource'),
        views: configureResourceViews,
      },
      {
        title: uiLabel('Set Up Access'),
        component: SetupAccess,
        eventName: DiscoverEvent.PrincipalsConfigure,
      },
      {
        title: uiLabel('Test Connection'),
        component: TestConnection,
        eventName: DiscoverEvent.TestConnection,
        manuallyEmitSuccessEvent: true,
      },
      {
        title: uiLabel('Finished'),
        component: Finished,
        hide: true,
        eventName: DiscoverEvent.Completed,
      },
    ];
  },
};
