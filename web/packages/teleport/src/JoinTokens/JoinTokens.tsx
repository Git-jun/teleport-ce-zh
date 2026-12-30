/**
 * Teleport
 * Copyright (C) 2024 Gravitational, Inc.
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
import { addHours, isAfter } from 'date-fns';
import { useEffect, useState } from 'react';
import styled, { useTheme } from 'styled-components';

import {
  Alert,
  Box,
  Button,
  ButtonSecondary,
  ButtonWarning,
  Flex,
  Indicator,
  Label,
  Link,
  Mark,
  MenuItem,
  Text,
} from 'design';
import Table, { Cell } from 'design/DataTable';
import Dialog, {
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from 'design/Dialog';
import { Warning } from 'design/Icon';
import { HoverTooltip } from 'design/Tooltip';
import { CopyButton } from 'shared/components/CopyButton/CopyButton';
import { MenuButton } from 'shared/components/MenuAction';
import {
  InfoExternalTextLink,
  InfoGuideButton,
  InfoParagraph,
  ReferenceLinks,
} from 'shared/components/SlidingSidePanel/InfoGuide';
import { Attempt, useAsync } from 'shared/hooks/useAsync';

import { useTeleport } from 'teleport';
import {
  FeatureBox,
  FeatureHeader,
  FeatureHeaderTitle,
} from 'teleport/components/Layout';
import ResourceEditor from 'teleport/components/ResourceEditor';
import useResources from 'teleport/components/useResources';
import { JoinToken } from 'teleport/services/joinToken';
import { KindJoinToken, Resource } from 'teleport/services/resources';

import { UpsertJoinTokenDialog } from './UpsertJoinTokenDialog';

function makeTokenResource(token: JoinToken): Resource<KindJoinToken> {
  return {
    id: token.id,
    name: token.safeName,
    kind: 'join_token',
    content: token.content,
  };
}

export const JoinTokens = () => {
  const ctx = useTeleport();
  const theme = useTheme();

  const [creatingToken, setCreatingToken] = useState(false);
  const [editingToken, setEditingToken] = useState<JoinToken | null>(null);
  const [tokenToDelete, setTokenToDelete] = useState<JoinToken | null>(null);
  const [joinTokensAttempt, runJoinTokensAttempt, setJoinTokensAttempt] =
    useAsync(async () => await ctx.joinTokenService.fetchJoinTokens());

  const resources = useResources(
    joinTokensAttempt.data?.items.map(makeTokenResource) || [],
    { join_token: '' } // we are only editing for now, so template can be empty
  );

  function getRowStyle(row: JoinToken): React.CSSProperties {
    if (row.isCloudSystem || row.isSystemResource) {
      return {
        background: theme.colors.interactive.tonal.neutral[0],
        color: theme.colors.text.muted,
      };
    }
  }

  function updateTokenList(token: JoinToken): JoinToken[] {
    let items = joinTokensAttempt.data?.items
      ? [...joinTokensAttempt.data.items]
      : [];
    if (creatingToken) {
      items.push(token);
    } else {
      const newItems = items.map(item => {
        if (item.id === token.id) {
          return token;
        }
        return item;
      });
      items = newItems;
    }
    setJoinTokensAttempt({
      data: { ...joinTokensAttempt.data, items },
      status: 'success',
      statusText: '',
    });
    return items;
  }

  async function handleSave(content: string): Promise<void> {
    const token = await ctx.joinTokenService.upsertJoinTokenYAML(
      { content },
      resources.item.id
    );
    updateTokenList(token);
  }

  const [deleteTokenAttempt, runDeleteTokenAttempt, setDeleteTokenAttempt] =
    useAsync(async (token: string) => {
      await ctx.joinTokenService.deleteJoinToken(token);
      setJoinTokensAttempt({
        status: 'success',
        statusText: '',
        data: {
          items: joinTokensAttempt.data?.items.filter(t => t.id !== token),
        },
      });
      setTokenToDelete(null);
      setEditingToken(null);
      setCreatingToken(false);
    });

  useEffect(() => {
    runJoinTokensAttempt();

    // runJoinTokensAttempt is not stable and causes a render loop
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <FeatureBox>
      <FeatureHeader
        css={`
          // TODO (avatus) remove all border-bottom from FeatureHeader, requested by design
          border-bottom: none;
        `}
        alignItems="center"
        justifyContent="space-between"
      >
        <FeatureHeaderTitle>{uiLabel('Join Tokens')}</FeatureHeaderTitle>
        {!creatingToken && !editingToken && (
          <InfoGuideButton config={{ guide: <InfoGuide /> }}>
            <Button
              intent="primary"
              fill="border"
              ml="auto"
              width="240px"
              onClick={() => setCreatingToken(true)}
            >
              {uiLabel('Create New Token')}
            </Button>
          </InfoGuideButton>
        )}
      </FeatureHeader>
      <Flex gap={24}>
        <Box
          css={`
            flex-grow: 1;
          `}
        >
          {joinTokensAttempt.status === 'error' && (
            <Alert kind="danger">{joinTokensAttempt.statusText}</Alert>
          )}
          {joinTokensAttempt.status === 'success' && (
            <JoinTokenTable
              isSearchable
              data={joinTokensAttempt.data.items}
              row={{
                getStyle: getRowStyle,
              }}
              columns={[
                {
                  key: 'id',
                  headerText: uiLabel('Name'),
                  isSortable: false,
                  render: token => <NameCell token={token} />,
                },
                {
                  key: 'method',
                  headerText: uiLabel('Join Method'),
                  isSortable: true,
                },
                {
                  key: 'roles',
                  headerText: uiLabel('Roles'),
                  isSortable: false,
                  render: renderRolesCell,
                },
                // expiryText is non render and used for searching
                {
                  key: 'expiryText',
                  isNonRender: true,
                },
                // expiry is used for sorting, but we display the expiryText value
                {
                  key: 'expiry',
                  headerText: uiLabel('Expires in'),
                  isSortable: true,
                  render: ({ expiry, expiryText, isStatic, method }) => {
                    const now = new Date();
                    const isLongLived =
                      isAfter(expiry, addHours(now, 24)) && method === 'token';
                    return (
                      <Cell>
                        <Flex alignItems="center" gap={2}>
                          <Text>{expiryText}</Text>
                          {(isLongLived || isStatic) && (
                            <HoverTooltip
                              tipContent={uiLabel(
                                'Long-lived and static tokens are insecure and will be deprecated. Use short-lived tokens or alternative join methods (gcp, iam) for long-lived access.'
                              )}
                            >
                              <Warning size="small" color="error.main" />
                            </HoverTooltip>
                          )}
                        </Flex>
                      </Cell>
                    );
                  },
                },
                {
                  altKey: 'options-btn',
                  render: (token: JoinToken) => (
                    <ActionCell
                      token={token}
                      onEdit={() => {
                        // prefer editing in the standard form
                        // if we support that join method
                        if (
                          token.method === 'iam' ||
                          token.method === 'gcp' ||
                          token.method === 'token' ||
                          (token.method === 'github' && token.github) ||
                          (token.method === 'gitlab' && token.gitlab)
                        ) {
                          setEditingToken(token);
                          return;
                        }
                        // otherwise, edit in yaml editor
                        setEditingToken(null); // close any editing token
                        resources.edit(token.id);
                      }}
                      onDelete={() => setTokenToDelete(token)}
                    />
                  ),
                },
              ]}
              emptyText={uiLabel('No active join tokens found')}
              pagination={{ pageSize: 30, pagerPosition: 'top' }}
              customSearchMatchers={[searchMatcher]}
              initialSort={{
                key: 'expiry',
                dir: 'ASC',
              }}
            />
          )}
          {joinTokensAttempt.status === 'processing' && (
            <Flex justifyContent="center">
              <Indicator />
            </Flex>
          )}
        </Box>

        {(creatingToken || !!editingToken) && (
          <UpsertJoinTokenDialog
            key={editingToken?.id} // empty key is fine for creating as the component doesn't need to remount.
            editToken={editingToken}
            editTokenWithYAML={resources.edit}
            updateTokenList={updateTokenList}
            onClose={() => {
              setCreatingToken(false);
              setEditingToken(null);
            }}
          />
        )}
      </Flex>
      {tokenToDelete && (
        <TokenDelete
          token={tokenToDelete}
          onClose={() => {
            setDeleteTokenAttempt({
              status: 'success',
              statusText: '',
              data: undefined,
            });
            setTokenToDelete(null);
          }}
          onDelete={() => runDeleteTokenAttempt(tokenToDelete.id)}
          attempt={deleteTokenAttempt}
        />
      )}
      {resources.status === 'editing' && (
        <ResourceEditor
          docsURL="https://goteleport.com/docs/reference/join-methods"
          title={uiLabel('Edit token')}
          text={resources.item.content}
          name={resources.item.name}
          isNew={false} // only editting is allowed
          onSave={handleSave}
          onClose={resources.disregard}
          directions={<Directions />}
          kind={'join_token'}
        />
      )}
    </FeatureBox>
  );
};

// This is necessary because the Table component styles
// hard-code the text color for the <td> element, preventing
// our row style from being applied.
const JoinTokenTable = styled(Table)`
  & > tbody > tr > td {
    color: inherit;
  }
` as typeof Table;

function searchMatcher(
  targetValue: any,
  searchValue: string,
  propName: keyof JoinToken & string
) {
  if (propName === 'roles') {
    return targetValue.some((role: string) =>
      role.toUpperCase().includes(searchValue)
    );
  }
}

const renderRolesCell = ({ roles }: JoinToken) => {
  return (
    <Cell>
      {roles.map(role => (
        <StyledLabel key={role}>{role}</StyledLabel>
      ))}
    </Cell>
  );
};

const NameCell = ({ token }: { token: JoinToken }) => {
  const { id, safeName, method } = token;
  const [hovered, setHovered] = useState(false);
  return (
    <Cell
      align="left"
      style={{
        maxWidth: '320px',
        fontFamily: 'monospace',
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <Flex alignItems="center" gap={2}>
        <Text
          css={`
            overflow-wrap: break-word;
          `}
        >
          {method !== 'token' ? id : safeName}
        </Text>
        <Box
          css={`
            visibility: ${hovered ? 'visible' : 'hidden'};
          `}
        >
          <CopyButton value={id} />
        </Box>
      </Flex>
    </Cell>
  );
};

const StyledLabel = styled(Label)`
  height: 20px;
  margin: 1px 0;
  margin-right: ${props => props.theme.space[2]}px;
  background-color: ${props => props.theme.colors.interactive.tonal.neutral[0]};
  color: inherit;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  line-height: 20px;
`;

function TokenDelete({
  token,
  onDelete,
  onClose,
  attempt,
}: {
  token: JoinToken;
  onDelete: () => void;
  onClose: () => void;
  attempt: Attempt<void>;
}) {
  return (
    <Dialog
      dialogCss={() => ({ maxWidth: '500px', width: '100%' })}
      disableEscapeKeyDown={false}
      onClose={close}
      open={true}
    >
      <DialogHeader>
        <DialogTitle>{uiLabel('Delete Join Token?')}</DialogTitle>
      </DialogHeader>
      <DialogContent>
        {attempt.status === 'error' && <Alert>{attempt.statusText}</Alert>}
        <Text mb={4}>
          {uiLabel('You are about to delete join token')}{' '}
          <Text bold as="span">
            {` ${token.safeName}`}
          </Text>
          {uiLabel(
            '. This will not remove any resources that used this token to join the cluster. This will remove the ability for any new resources or resources using non-renewable certificates from joining with this token.'
          )}
        </Text>
      </DialogContent>
      <DialogFooter>
        <ButtonWarning
          mr="3"
          disabled={attempt.status === 'processing'}
          onClick={onDelete}
        >
          {uiLabel('I understand, delete token')}
        </ButtonWarning>
        <ButtonSecondary onClick={onClose}>{uiLabel('Cancel')}</ButtonSecondary>
      </DialogFooter>
    </Dialog>
  );
}

const ActionCell = ({
  onEdit,
  onDelete,
  token,
}: {
  onEdit(): void;
  onDelete(): void;
  token: JoinToken;
}) => {
  const buttonProps = { width: '100px', disabled: false };
  if (token.isStatic) {
    return (
      <Cell align="right">
        <HoverTooltip
          placement="top-end"
          tipContent={uiLabel(
            'You cannot configure or delete static tokens via the web UI. Static tokens should be removed from your Teleport configuration file.'
          )}
        >
          <MenuButton buttonProps={{ disabled: true, ...buttonProps }} />
        </HoverTooltip>
      </Cell>
    );
  }
  if (token.isCloudSystem || token.isSystemResource) {
    buttonProps.disabled = true;
  }

  const Button = (
    <MenuButton buttonProps={buttonProps}>
      <MenuItem onClick={onEdit}>{uiLabel('View/Edit...')}</MenuItem>
      <MenuItem onClick={onDelete}>{uiLabel('Delete...')}</MenuItem>
    </MenuButton>
  );

  return (
    <Cell align="right">
      {token.isCloudSystem || token.isSystemResource ? (
        <HoverTooltip
          placement="top-end"
          tipContent={
            token.isCloudSystem
              ? uiLabel('This token is managed by Teleport Cloud.')
              : uiLabel('This token is system-managed and cannot be edited.')
          }
        >
          {Button}
        </HoverTooltip>
      ) : (
        <>{Button}</>
      )}
    </Cell>
  );
};

function Directions() {
  return (
    <>
      {uiLabel('WARNING Tokens are defined using')}{' '}
      <Link
        color="text.main"
        target="_blank"
        href="https://en.wikipedia.org/wiki/YAML"
      >
        {uiLabel('YAML format')}
      </Link>
      {uiLabel('. YAML is sensitive to white space, so please be careful.')}
    </>
  );
}

const InfoGuideReferenceLinks = {
  JoinTokens: {
    title: uiLabel('Join Tokens'),
    href: 'https://goteleport.com/docs/reference/join-methods/',
  },
  DelegatedJoinMethods: {
    title: uiLabel('Delegated Join Methods'),
    href: 'https://goteleport.com/docs/reference/join-methods/#delegated-join-methods',
  },
  SecretBasedJoinMethods: {
    title: uiLabel('Secret-based Join Methods'),
    href: 'https://goteleport.com/docs/reference/join-methods/#secret-based-join-methods',
  },
};

const InfoGuide = () => (
  <Box>
    <InfoParagraph>
      <InfoExternalTextLink href={InfoGuideReferenceLinks.JoinTokens.href}>
        {uiLabel('Join Tokens')}
      </InfoExternalTextLink>{' '}
      {uiLabel(
        'are how a Teleport agent authenticates itself to the Teleport cluster.'
      )}
    </InfoParagraph>
    <InfoParagraph>
      {uiLabel(
        'There are Join Tokens for most types of infrastructure you can connect to Teleport that establish an identity for that infrastructure using metadata, such as AWS role, GitHub organization or TPM hash. These are called'
      )}{' '}
      <InfoExternalTextLink
        href={InfoGuideReferenceLinks.DelegatedJoinMethods.href}
      >
        {uiLabel('delegated join methods')}
      </InfoExternalTextLink>
      {uiLabel(
        '. We recommend you use these methods whenever possible. When they are not available, there are'
      )}{' '}
      <InfoExternalTextLink
        href={InfoGuideReferenceLinks.SecretBasedJoinMethods.href}
      >
        {uiLabel('secret-based join methods')}
      </InfoExternalTextLink>{' '}
      {uiLabel('to fall back on.')}
    </InfoParagraph>
    <InfoParagraph>
      {uiLabel(
        'Agents’ permission to provide different connection services are limited by the system role of their join token. For example, if you want to provide access to a HTTP application running on a server, but also want to provide SSH access to that server, the join token it uses must have both the'
      )}{' '}
      <Mark>node</Mark>
      {uiLabel('and')} <Mark>app</Mark> {uiLabel('permissions.')}
    </InfoParagraph>
    <ReferenceLinks links={Object.values(InfoGuideReferenceLinks)} />
  </Box>
);
