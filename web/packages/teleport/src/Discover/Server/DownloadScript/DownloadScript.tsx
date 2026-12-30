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
import { Suspense, useEffect, useState } from 'react';

import { Alert, Box, ButtonSecondary, Flex, Mark, Text } from 'design';
import * as Icons from 'design/Icon';
import { H3, Subtitle3 } from 'design/Text/Text';
import Validation, { Validator } from 'shared/components/Validation';

import { CatchError } from 'teleport/components/CatchError';
import { TextSelectCopyMulti } from 'teleport/components/TextSelectCopy';
import cfg from 'teleport/config';
import { usePingTeleport } from 'teleport/Discover/Shared/PingTeleportContext';
import { ResourceLabelTooltip } from 'teleport/Discover/Shared/ResourceLabelTooltip/ResourceLabelTooltip';
import {
  clearCachedJoinTokenResult,
  useJoinTokenSuspender,
} from 'teleport/Discover/Shared/useJoinTokenSuspender';
import { ResourceLabel } from 'teleport/services/agents';
import { Node } from 'teleport/services/nodes';
import { inventory, inventoryError } from 'teleport/UnifiedResources/AssetBook';
import styled from 'styled-components';
const EnrollmentFields = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 20px;
  align-items: start;
  label {
    display: grid;
    gap: 8px;
    font-weight: 500;
  }
  input,
  select,
  button {
    background: transparent;
    color: inherit;
    border: 1px solid #8794aa88;
    border-radius: 7px;
    padding: 10px;
    font: inherit;
    min-width: 0;
  }
  button {
    cursor: pointer;
  }
  input:focus,
  select:focus {
    outline: 2px solid #9587ff;
  }
  option {
    color: CanvasText;
    background: Canvas;
  }
  [role='alert'] {
    grid-column: 1/-1;
  }
  small {
    opacity: 0.8;
    font-weight: 400;
  }
`;
import useStickyClusterId from 'teleport/useStickyClusterId';

import {
  ActionButtons,
  Header,
  HeaderSubtitle,
  LabelsCreater,
  ResourceKind,
  StyledBox,
  TextIcon,
} from '../../Shared';
import { AgentStepProps } from '../../types';

const SHOW_HINT_TIMEOUT = 1000 * 60 * 5; // 5 minutes

export default function Container(props: AgentStepProps) {
  const [labels, setLabels] = useState<ResourceLabel[]>([]);
  const [showScript, setShowScript] = useState(false);
  const [nodeName, setName] = useState('');
  const [group, setGroup] = useState('');
  const [groups, setGroups] = useState<string[]>([]);
  const [loadError, setLoadError] = useState('');
  const { clusterId, isLeafCluster } = useStickyClusterId();
  const [reload, refreshGroups] = useState(0);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (isLeafCluster || !clusterId) return;
    let live = true;
    setLoading(true);
    setLoadError('');
    inventory(clusterId)
      .then((b) => {
        if (live) {
          setGroups(b.Groups);
          setGroup((g) => (b.Groups.includes(g) ? g : ''));
        }
      })
      .catch((e) => {
        if (live) {
          setGroup('');
          setGroups([]);
          setLoadError(inventoryError(e));
        }
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [clusterId, isLeafCluster, reload]);
  const invalid =
    nodeName !== '' && !/^[A-Za-z0-9][A-Za-z0-9.-]{0,252}$/.test(nodeName);

  function toggleShowScript(validator: Validator) {
    if (!validator.validate()) {
      return;
    }
    setShowScript(!showScript);
  }

  const commonProps = {
    labels,
    onChangeLabels: setLabels,
    showScript,
    onShowScript: toggleShowScript,
    onPrev: props.prevStep,
  };

  return (
    <CatchError
      onRetry={() => clearCachedJoinTokenResult([ResourceKind.Server])}
      fallbackFn={(fbProps) => (
        <>
          <Heading />
          <StepOne
            {...commonProps}
            showScript={false}
            onShowScript={fbProps.retry}
            error={fbProps.error}
          />
        </>
      )}
    >
      <Suspense
        fallback={
          <>
            <Heading />
            <StepOne {...commonProps} processing={true} />
          </>
        }
      >
        <Heading />
        <StyledBox mb={3}>
          <EnrollmentFields>
            <label>
              {uiLabel(
                'Node name (optional)',
                '节点名称（留空使用系统主机名）'
              )}{' '}
              <input
                disabled={showScript}
                maxLength={253}
                value={nodeName}
                onChange={(e) => setName(e.target.value)}
                placeholder="web-01"
              />
            </label>
            {invalid && (
              <p role="alert">
                {uiLabel(
                  'Use letters, digits, dots and hyphens. Start with a letter or digit.',
                  '仅支持英文字母、数字、点和短横线，以字母或数字开头。'
                )}
              </p>
            )}
            {!isLeafCluster && (
              <div>
                <label>
                  {uiLabel('Asset group', '所属分组')}
                  <select
                    disabled={showScript || loading || !!loadError}
                    value={group}
                    onChange={(e) => setGroup(e.target.value)}
                  >
                    <option value="">
                      {uiLabel('No assignment', '暂不分组')}
                    </option>
                    {groups.map((g) => (
                      <option key={g}>{g}</option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  disabled={showScript || loading}
                  onClick={() => refreshGroups((n) => n + 1)}
                >
                  {loading
                    ? uiLabel('Loading', '正在加载')
                    : uiLabel('Refresh groups', '刷新分组')}
                </button>
                {loadError ? (
                  <p role="alert">{loadError}</p>
                ) : (
                  <small>
                    {loading
                      ? ''
                      : groups.length
                        ? uiLabel(
                            'Assigned on Next after detection',
                            '检测到节点后点击下一步完成分组'
                          )
                        : uiLabel('No groups yet', '暂无分组，可稍后分配')}
                  </small>
                )}
              </div>
            )}
          </EnrollmentFields>
        </StyledBox>
        <StepOne {...commonProps} processing={invalid} />
        {showScript && !invalid && (
          <StepTwoWithActionBtns
            {...props}
            labels={labels}
            nodeName={nodeName}
            group={group}
            clusterIdForBook={clusterId}
          />
        )}
      </Suspense>
    </CatchError>
  );
}

const Heading = () => (
  <>
    <Header>{uiLabel('Configure Resource')}</Header>
    <HeaderSubtitle>
      {uiLabel('Install and configure the Teleport SSH Service')}
    </HeaderSubtitle>
  </>
);

function StepOne({
  labels,
  onChangeLabels,
  showScript,
  onShowScript,
  error,
  processing = false,
  onPrev,
}: {
  labels: ResourceLabel[];
  onChangeLabels(l: ResourceLabel[]): void;
  showScript: boolean;
  onShowScript(validator: Validator): void;
  error?: Error;
  processing?: boolean;
  onPrev(): void;
}) {
  const nextLabelTxt = labels.length
    ? uiLabel('Finish Adding Labels')
    : uiLabel('Skip Adding Labels');
  return (
    <>
      <StyledBox mb={5}>
        <header>
          <H3>{uiLabel('Step 1 (Optional)')}</H3>
          <Flex alignItems="center" gap={1} mb={2}>
            <Subtitle3>{uiLabel('Add Labels')}</Subtitle3>
            <ResourceLabelTooltip resourceKind="server" toolTipPosition="top" />
          </Flex>
        </header>
        <Validation>
          {({ validator }) => (
            <>
              <LabelsCreater
                labels={labels}
                setLabels={onChangeLabels}
                isLabelOptional={true}
                disableBtns={showScript && !error}
                noDuplicateKey={true}
              />
              {error && (
                <TextIcon mt={2} mb={3}>
                  <Icons.Warning
                    size="medium"
                    ml={1}
                    mr={2}
                    color="error.main"
                  />
                  {uiLabel('Encountered Error:')} {error.message}
                </TextIcon>
              )}
              <Box mt={3}>
                <ButtonSecondary
                  width="200px"
                  type="submit"
                  onClick={() => onShowScript(validator)}
                  disabled={processing}
                >
                  {showScript && !error ? uiLabel('Edit Labels') : nextLabelTxt}
                </ButtonSecondary>
              </Box>
            </>
          )}
        </Validation>
      </StyledBox>
      {(!showScript || processing || error) && (
        <ActionButtons
          onProceed={() => null}
          disableProceed={true}
          onPrev={onPrev}
        />
      )}
    </>
  );
}

function StepTwoWithActionBtns(
  props: AgentStepProps & {
    labels: ResourceLabel[];
    nodeName: string;
    group: string;
    clusterIdForBook: string;
  }
) {
  const [assignError, setAssignError] = useState('');
  const [saving, setSaving] = useState(false);
  // Fetches join token.
  const { joinToken } = useJoinTokenSuspender({
    resourceKinds: [ResourceKind.Server],
    suggestedLabels: props.labels,
  });
  // Starts resource querying interval.
  const { result, active } = usePingTeleport<Node>(joinToken);

  const [showHint, setShowHint] = useState(false);

  useEffect(() => {
    if (active) {
      const id = window.setTimeout(() => setShowHint(true), SHOW_HINT_TIMEOUT);

      return () => {
        window.clearTimeout(id);
        clearCachedJoinTokenResult([ResourceKind.Server]);
      };
    }
  }, [active]);

  async function handleNextStep() {
    if (!result || saving) return;
    if (props.group) {
      setSaving(true);
      try {
        const book = await inventory(props.clusterIdForBook);
        const node = book.Assets[result.id];
        if (
          !node?.Online ||
          node.Name !== result.hostname ||
          (node.Group && node.Group !== props.group)
        )
          throw new Error('Node identity or group changed');
        await inventory(props.clusterIdForBook, {
          Action: 'move',
          IDs: [result.id],
          Group: props.group,
          Revision: book.Revision,
        });
      } catch (e) {
        setAssignError(
          uiLabel(
            'Node detected but grouping failed. Retry or assign manually.',
            '节点已检测到，分组失败。请重试或在资产管理手动分组。'
          )
        );
        setSaving(false);
        return;
      }
    }
    props.updateAgentMeta({
      ...props.agentMeta,
      // Node is an oddity in that the hostname is the more
      // user identifiable resource name and what user expects
      // as the resource name.
      resourceName: result.hostname,
      node: result,
    });
    props.nextStep();
  }

  let hint;
  if (showHint && !result) {
    const details = (
      <>
        <Text mb={3}>
          {uiLabel(
            "There are a couple of possible reasons for why we haven't been able to detect your server."
          )}
        </Text>

        <ul>
          <li>
            <Text mb={1}>
              {uiLabel(
                'The command was not run on the server you were trying to add.'
              )}
            </Text>
          </li>
          <li>
            <Text mb={3}>
              {uiLabel(
                'The Teleport Service could not join this Teleport cluster. Check the logs for errors by running'
              )}{' '}
              <Mark>journalctl -fu teleport</Mark>.
            </Text>
          </li>
        </ul>

        <Text>
          {uiLabel(
            "We'll continue to look for the server whilst you diagnose the issue."
          )}
        </Text>
      </>
    );
    hint = (
      <Alert kind="warning" alignItems="flex-start" details={details}>
        {uiLabel("We're still looking for your server")}
      </Alert>
    );
  } else if (result) {
    hint = (
      <Alert kind="success">
        {uiLabel('Successfully detected your new Teleport instance.')}
      </Alert>
    );
  } else {
    hint = (
      <Alert kind="neutral" icon={Icons.Restore}>
        {uiLabel(
          "After running the command above, we'll automatically detect your new Teleport instance."
        )}
      </Alert>
    );
  }

  return (
    <>
      {joinToken && (
        <>
          <StyledBox mb={5}>
            <header>
              <H3>{uiLabel('Step 2')}</H3>
              <Subtitle3 mb={3}>
                {uiLabel(
                  'Run the following command on the server you want to add'
                )}
              </Subtitle3>
            </header>
            <TextSelectCopyMulti
              lines={[
                { text: createBashCommand(joinToken.id, props.nodeName) },
              ]}
            />
          </StyledBox>
          {hint}
        </>
      )}
      {assignError && <p role="alert">{assignError}</p>}
      <ActionButtons
        onProceed={handleNextStep}
        disableProceed={!result || saving}
        onPrev={props.prevStep}
      />
    </>
  );
}

function createBashCommand(tokenId: string, nodeName: string) {
  if (nodeName && !/^[A-Za-z0-9][A-Za-z0-9.-]{0,252}$/.test(nodeName))
    throw new Error('Invalid node name');
  const prefix = nodeName ? `env TP_JOIN_NODE_NAME=${nodeName} ` : '';
  return `sudo ${prefix}bash -c "$(curl -fsSL ${cfg.getNodeScriptUrl(tokenId)})"`;
}
