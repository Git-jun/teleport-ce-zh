/**
 * Teleport
 * Copyright (C) 2025 Gravitational, Inc.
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
import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useHistory } from 'react-router';
import { styled } from 'styled-components';

import {
  Box,
  ButtonPrimary,
  ButtonSecondary,
  ButtonWarning,
  Flex,
  H2,
  Link,
  P2,
} from 'design';
import { Warning } from 'design/Alert';
import Dialog, {
  DialogContent,
  DialogHeader,
  DialogTitle,
} from 'design/Dialog';
import { FieldSelectCreatableAsync } from 'shared/components/FieldSelect/FieldSelectCreatable';
import { Rule } from 'shared/components/Validation/rules';
import Validator, { Validation } from 'shared/components/Validation/Validation';

import cfg from 'teleport/config';
import { Kube } from 'teleport/services/kube/types';
import {
  IntegrationEnrollField,
  IntegrationEnrollStatusCode,
  IntegrationEnrollStep,
} from 'teleport/services/userEvent';
import useTeleport from 'teleport/useTeleport';

import { FlowStepProps } from '../Shared/GuidedFlow';
import { makeKubernetesAccessChecker } from '../Shared/kubernetes';
import { useTracking } from '../Shared/useTracking';
import { CodePanel } from './CodePanel';
import { useGitHubK8sFlow } from './useGitHubK8sFlow';

export function Finish(props: FlowStepProps) {
  const { prevStep } = props;

  const { dispatch, state } = useGitHubK8sFlow();

  const [showCloseCheck, setShowCloseCheck] = useState(false);
  const [kubernetesClusters, setKubernetesClusters] = useState<Kube[]>([]);

  const history = useHistory();
  const tracking = useTracking();

  const ctx = useTeleport();
  const flags = ctx.getFeatureFlags();
  const hasKubernetesListPermission = flags.kubernetes;

  const queryClient = useQueryClient();

  const fetchClusters = async (search: string) => {
    if (!hasKubernetesListPermission) {
      return [];
    }

    // Use an imperative query instead of `useQuery` (reactive). Results need to
    // be returned from this function.
    const result = await queryClient.fetchQuery({
      queryKey: [
        'list',
        'unified_resources',
        cfg.proxyCluster,
        ['kube_cluster'],
        search,
      ],
      queryFn: ({ signal }) =>
        ctx.resourceService.fetchUnifiedResources(
          cfg.proxyCluster,
          {
            kinds: ['kube_cluster'],
            limit: 32,
            search,
          },
          signal
        ),
      staleTime: 30_000,
    });

    const clusters = result.agents.filter(
      (resource): resource is Kube => resource.kind === 'kube_cluster'
    );

    setKubernetesClusters(clusters);

    const options = clusters.map(cluster => ({
      label: cluster.name,
      value: cluster.name,
    }));

    return options ?? [];
  };

  const handleClose = (validator: Validator) => {
    if (!validator.validate()) {
      tracking.error(
        IntegrationEnrollStep.MWIGHAK8SSetupWorkflow,
        'validation error'
      );
      return;
    }

    setShowCloseCheck(true);
  };

  const handleConfirmClose = () => {
    tracking.step(
      IntegrationEnrollStep.MWIGHAK8SSetupWorkflow,
      IntegrationEnrollStatusCode.Success
    );

    history.replace(cfg.getBotsRoute());
  };

  const accessChecker = useMemo(
    () => makeKubernetesAccessChecker(state.kubernetesLabels),
    [state.kubernetesLabels]
  );

  const selectedCluster = kubernetesClusters.find(
    c => c.name === state.kubernetesCluster
  );
  const showSelectedClusterAccessWarning = selectedCluster
    ? !accessChecker.check(selectedCluster.labels)
    : false;

  return (
    <Container>
      <CodeContainer>
        <CodePanel
          trackingStep={IntegrationEnrollStep.MWIGHAK8SSetupWorkflow}
          inProgress={!state.kubernetesCluster}
        />
      </CodeContainer>

      <Validation>
        {({ validator }) => (
          <Box flex={4}>
            <H2 mb={3} mt={3}>
              {uiLabel('Set Up Workflow')}
            </H2>

            <FieldSelectCreatableAsync
              label={uiLabel('Select a cluster to access')}
              mt={2}
              isClearable
              isSearchable
              defaultOptions
              loadOptions={fetchClusters}
              rule={kubernetesClusterRule}
              value={
                state.kubernetesCluster
                  ? {
                      label: state.kubernetesCluster,
                      value: state.kubernetesCluster,
                    }
                  : null
              }
              onChange={option => {
                dispatch({
                  type: 'kubernetes-cluster-changed',
                  value: option?.value ?? '',
                });
                tracking.field(
                  IntegrationEnrollStep.MWIGHAK8SSetupWorkflow,
                  IntegrationEnrollField.MWIGHAK8SKubernetesClusterName
                );
              }}
              noOptionsMessage={() => {
                return 'Enter a cluster name manually';
              }}
              formatCreateLabel={input => `Use cluster "${input}"`}
            />

            {showSelectedClusterAccessWarning && (
              <Warning
                alignItems="flex-start"
                mt={4}
                details={
                  <>
                    {uiLabel(
                      'Based on the labels configured, the workflow will not have access to the selected cluster. Amend the labels, or select another cluster.'
                    )}
                  </>
                }
              >
                {uiLabel('Cluster is inaccessible')}
              </Warning>
            )}

            <P2>
              <strong>{uiLabel('To complete the setup:')}</strong>
            </P2>
            <ol>
              <li>
                {uiLabel(
                  'Use the Infrastructure as Code templates to create resources'
                )}
              </li>
              <li>
                {uiLabel(
                  'Copy the workflow template and add it to your repository'
                )}
              </li>
              <li>{uiLabel('Run the workflow')}</li>
            </ol>

            <P2>
              {uiLabel('See the')}{' '}
              <Link
                target="_blank"
                href={IAC_LINK}
                onClick={() => {
                  tracking.link(
                    IntegrationEnrollStep.MWIGHAK8SSetupWorkflow,
                    IAC_LINK
                  );
                }}
              >
                {uiLabel('Infrastructure as Code')}
              </Link>{' '}
              {uiLabel(
                'docs for information about setting up and using IaC with Teleport.'
              )}
            </P2>

            <P2>
              {uiLabel('See the')}{' '}
              <Link
                target="_blank"
                href={TBOT_GHA_LINK}
                onClick={() => {
                  tracking.link(
                    IntegrationEnrollStep.MWIGHAK8SSetupWorkflow,
                    TBOT_GHA_LINK
                  );
                }}
              >
                {uiLabel('Deploying tbot on GitHub Actions')}
              </Link>{' '}
              {uiLabel(
                'docs for information about running tbot in a GitHub Actions workflow.'
              )}
            </P2>

            <Flex gap={2} pt={5}>
              <ButtonPrimary onClick={() => handleClose(validator)}>
                {uiLabel('Close')}
              </ButtonPrimary>
              <ButtonSecondary onClick={prevStep}>
                {uiLabel('Back')}
              </ButtonSecondary>
            </Flex>
          </Box>
        )}
      </Validation>

      <Dialog open={showCloseCheck} onClose={() => setShowCloseCheck(false)}>
        <DialogHeader mb={4}>
          <DialogTitle>
            {uiLabel('Are you sure you would like to complete the guide?')}
          </DialogTitle>
        </DialogHeader>
        <DialogContent mb={3} maxWidth={480}>
          <P2>
            {uiLabel(
              'Once the guide is completed, you will not longer have access to the Infrastructure as Code and GitHub workflow templates.'
            )}
          </P2>
        </DialogContent>
        <Flex gap={3}>
          <ButtonWarning block size="large" onClick={handleConfirmClose}>
            {uiLabel('Confirm')}
          </ButtonWarning>
          <ButtonSecondary
            block
            size="large"
            autoFocus
            onClick={() => setShowCloseCheck(false)}
          >
            {uiLabel('Cancel')}
          </ButtonSecondary>
        </Flex>
      </Dialog>
    </Container>
  );
}

const Container = styled(Flex)`
  flex: 1;
  overflow: auto;
  gap: ${({ theme }) => theme.space[5]}px;
`;

const CodeContainer = styled(Flex)`
  flex: 6;
  flex-direction: column;
  overflow: auto;
`;

const IAC_LINK =
  'https://goteleport.com/docs/zero-trust-access/infrastructure-as-code/';
const TBOT_GHA_LINK =
  'https://goteleport.com/docs/machine-workload-identity/deployment/github-actions/';

const kubernetesClusterRule: Rule<{ label: string; value: string } | null> =
  value => () => {
    const valid = Boolean(value?.value);
    return {
      valid,
      message: valid ? '' : 'A Kubernetes cluster is required',
    };
  };
