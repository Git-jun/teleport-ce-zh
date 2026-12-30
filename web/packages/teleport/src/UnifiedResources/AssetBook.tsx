// SPDX-License-Identifier: AGPL-3.0-only
import { useState, useEffect, useRef } from 'react';
import styled from 'styled-components';
import { uiLabel as t } from 'design/uiLabel';
import cfg from 'teleport/config';
import api from 'teleport/services/api';

type Asset = {
  Name: string;
  Alias: string;
  IP: string;
  Note: string;
  Group: string;
  Online: boolean;
  Labels: Record<string, string>;
  Seen: string;
};
type Book = {
  Assets: Record<string, Asset>;
  Revision: number;
  ServiceControl?: boolean;
  Groups: string[];
  History: {
    Actor: string;
    At: string;
    Action: string;
    Group: string;
    Value: string;
    IDs: string[];
  }[];
};
export function inventory(
  cluster: string,
  params: object = { Action: 'read' }
): Promise<Book> {
  return api.post(
    cfg.getClusterNodesUrlNoParams(cluster).replace(/\/nodes$/, '/assetbook'),
    params
  );
}
const Panel = styled.section`
  margin: 8px 0 18px;
  font-size: 14px;
  line-height: 1.55;
  button,
  input,
  select {
    padding: 7px 10px;
    font: inherit;
    border: 1px solid #8794aa66;
    border-radius: 6px;
    color: inherit;
    background: transparent;
    max-width: 100%;
  }
  button {
    cursor: pointer;
  }
  button:hover,
  button[aria-pressed='true'] {
    background: #7971ff24;
  }
  button:disabled {
    opacity: 0.48;
    cursor: not-allowed;
  }
  header,
  footer {
    display: flex;
    gap: 6px;
    align-items: center;
    flex-wrap: wrap;
    margin: 8px 0;
  }
  main {
    display: grid;
    grid-template-columns: 230px minmax(0, 1fr);
    gap: 18px;
  }
  aside button {
    display: block;
    text-align: left;
    width: 100%;
    border: 0;
    overflow-wrap: anywhere;
  }
  article {
    border: 1px solid #8794aa50;
    padding: 12px;
    border-radius: 9px;
    overflow-wrap: anywhere;
  }
  small {
    opacity: 0.78;
    display: block;
  }
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
    gap: 8px;
  }
  .list article {
    display: grid;
    grid-template-columns: 1fr 1fr 1.4fr;
    align-items: center;
    gap: 8px;
  }
  .list {
    display: grid;
    gap: 5px;
  }
  [role='alert'] {
    color: #df614f;
  }
  @media (max-width: 850px) {
    main,
    .list article {
      grid-template-columns: 1fr;
    }
  }
`;
export function AssetBook({ clusterId }: { clusterId: string }) {
  const [book, set] = useState<Book>();
  type Row = Pick<Asset, 'IP' | 'Alias' | 'Note' | 'Group'> & { ID: string };
  const [batch, setBatch] = useState<{ rows: Row[]; revision: number }>();
  const [open, toggle] = useState(false);
  const [group, select] = useState('*');
  const [query, search] = useState('');
  const [status, filter] = useState('all');
  const [cards, layout] = useState(false);
  const [ids, check] = useState<string[]>([]);
  const [dest, target] = useState('');
  const [error, report] = useState('');
  const [busy, wait] = useState(false);
  const lock = useRef(false);
  async function run(Action = 'read', data: object = {}) {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    report('');
    try {
      const next = await inventory(clusterId, {
        Action,
        Revision: book?.Revision || 0,
        ...data,
      });
      set(next);
      if (Action === 'batch') setBatch(undefined);
      if (Action === 'stop')
        window.alert(
          t(
            'Stop queued. Verify after heartbeat expiry.',
            '下线已提交，等待心跳过期后核实。'
          )
        );
      if (Action !== 'read') {
        check([]);
        target('');
        if (Action === 'rename' || Action === 'remove') select('*');
      }
    } catch (e) {
      report(e instanceof Error ? e.message : String(e));
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => {
      if (!document.hidden) void run();
    }, 30000);
    return () => clearInterval(timer);
  }, [open, clusterId]);
  const rows = Object.entries(book?.Assets || {});
  const inside = (g: string, a: Asset) =>
    g === '*' || a.Group === g || (!!g && a.Group.startsWith(g + '/'));
  const visible = rows.filter(
    ([id, a]) =>
      inside(group, a) &&
      (status === 'all' || a.Online === (status === 'on')) &&
      [id, a.Name, a.IP, a.Alias, a.Group, a.Note, JSON.stringify(a.Labels)]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase())
  );
  const groups = book?.Groups || [];
  const selected = visible.map(([id]) => id).filter((id) => ids.includes(id));
  function manage(Action: string) {
    if (Action === 'remove') {
      if (confirm(t('Delete empty group?', '删除空分组？') + group))
        void run(Action, { Group: group });
      return;
    }
    const Value = prompt(
      t('Group path', '分组路径（用 / 分级）'),
      Action === 'rename' ? group : group && group !== '*' ? group + '/' : ''
    );
    if (Value) void run(Action, { Value, Group: group });
  }
  function edit(id: string, a: Asset) {
    const Alias = prompt(t('Display alias', '中文别名'), a.Alias);
    if (Alias === null) return;
    const IP = prompt(
      t('Inventory IP (not used for SSH)', '台账 IP（不用于连接）'),
      a.IP
    );
    if (IP === null) return;
    const Note = prompt(t('Notes', '备注'), a.Note);
    if (Note !== null) void run('edit', { Alias, IP, Note, IDs: [id] });
  }
  return (
    <Panel>
      <button
        aria-expanded={open}
        onClick={() => {
          toggle(!open);
          if (!open) void run();
        }}
      >
        {open ? '−' : '+'} {t('SSH inventory', 'SSH 资产分组管理')}
      </button>
      {open && (
        <>
          <header>
            <button disabled={busy} onClick={() => run()}>
              {t('Refresh', '刷新')}
            </button>
            {busy && '…'}
            {error && <span role="alert">{error}</span>}
          </header>
          {book && (
            <main>
              <aside>
                {['*', '', ...groups].map((g) => (
                  <button
                    key={g}
                    aria-pressed={group === g}
                    style={{ paddingLeft: 10 + 12 * (g.split('/').length - 1) }}
                    onClick={() => {
                      select(g);
                      check([]);
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const id = e.dataTransfer.getData(
                        'application/x-asset-id'
                      );
                      if (
                        g !== '*' &&
                        visible.some(([i]) => i === id) &&
                        confirm(
                          t('Move to group?', '移动至分组？') +
                            (g || t('Ungrouped', '未分组'))
                        )
                      )
                        void run('move', { Group: g, IDs: [id] });
                    }}
                  >
                    {g === '*'
                      ? t('All SSH nodes', '全部 SSH 资产')
                      : g
                        ? g.split('/').pop()
                        : t('Ungrouped', '未分组')}{' '}
                    · {rows.filter(([, a]) => inside(g, a)).length}
                  </button>
                ))}
                <footer>
                  <button onClick={() => manage('add')}>
                    + {t('Group', '分组')}
                  </button>
                  {group && group !== '*' && (
                    <>
                      <button onClick={() => manage('rename')}>
                        {t('Rename', '改名')}
                      </button>
                      <button onClick={() => manage('remove')}>
                        {t('Delete', '删除')}
                      </button>
                    </>
                  )}
                </footer>
              </aside>
              <div>
                <header>
                  <input
                    value={query}
                    placeholder={t(
                      'Name, IP, label, notes',
                      '主机名、IP、标签、备注'
                    )}
                    onChange={(e) => {
                      search(e.target.value);
                      check([]);
                    }}
                  />
                  <select
                    value={status}
                    onChange={(e) => {
                      filter(e.target.value);
                      check([]);
                    }}
                  >
                    <option value="all">{t('All states', '全部状态')}</option>
                    <option value="on">{t('Registered', '在线注册')}</option>
                    <option value="off">
                      {t('Absent or hidden', '离线或不可见')}
                    </option>
                  </select>
                  <button onClick={() => layout(!cards)}>
                    {cards ? t('List', '列表') : t('Cards', '卡片')}
                  </button>
                </header>
                <header>
                  <button
                    onClick={() =>
                      check(
                        selected.length === visible.length
                          ? []
                          : visible.map(([id]) => id)
                      )
                    }
                  >
                    {t('Select all', '全选')} ({selected.length}/
                    {visible.length})
                  </button>
                  <select value={dest} onChange={(e) => target(e.target.value)}>
                    <option value="">{t('Ungrouped', '未分组')}</option>
                    {groups.map((g) => (
                      <option key={g}>{g}</option>
                    ))}
                  </select>
                  <button
                    disabled={!selected.length || busy}
                    onClick={() => {
                      if (
                        confirm(
                          t('Move selected nodes?', '移动所选节点？') +
                            selected.length +
                            ' → ' +
                            (dest || t('Ungrouped', '未分组'))
                        )
                      )
                        void run('move', { Group: dest, IDs: selected });
                    }}
                  >
                    {t('Move', '移动')}
                  </button>
                  <button
                    disabled={!selected.length || busy}
                    onClick={() => {
                      const Note = prompt(
                        t(
                          'Replace notes for selected nodes',
                          '覆盖所选节点备注'
                        )
                      );
                      if (Note !== null)
                        void run('edit', { Note, IDs: selected });
                    }}
                  >
                    {t('Bulk notes', '批量备注')}
                  </button>
                  <button
                    disabled={
                      busy ||
                      !!batch ||
                      !selected.length ||
                      selected.length > 500
                    }
                    onClick={() =>
                      setBatch({
                        revision: book.Revision,
                        rows: selected.map((ID) => {
                          const { Alias, IP, Note, Group } = book.Assets[ID];
                          return { ID, Alias, IP, Note, Group };
                        }),
                      })
                    }
                  >
                    {t('Bulk edit', '批量编辑')}
                  </button>
                </header>
                {batch && (
                  <section>
                    <strong>
                      {t('Review before saving', '逐行核对后统一保存')} ·{' '}
                      {batch.rows.length}
                    </strong>
                    {batch.rows.map((row, i) => (
                      <header key={row.ID}>
                        <b title={row.ID}>{book.Assets[row.ID]?.Name}</b>
                        {(['Alias', 'IP', 'Note', 'Group'] as const).map(
                          (key, k) => {
                            const label = t(
                              key,
                              ['别名', '台账 IP', '备注', '分组'][k]
                            );
                            const change = (value: string) =>
                              setBatch({
                                ...batch,
                                rows: batch.rows.map((old, j) =>
                                  i === j ? { ...old, [key]: value } : old
                                ),
                              });
                            return (
                              <label key={key}>
                                {label}{' '}
                                {key === 'Group' ? (
                                  <select
                                    value={row.Group}
                                    onChange={(e) => change(e.target.value)}
                                  >
                                    <option value="">
                                      {t('Ungrouped', '未分组')}
                                    </option>
                                    {groups.map((g) => (
                                      <option key={g}>{g}</option>
                                    ))}
                                  </select>
                                ) : (
                                  <input
                                    value={row[key]}
                                    onChange={(e) => change(e.target.value)}
                                  />
                                )}
                              </label>
                            );
                          }
                        )}
                      </header>
                    ))}
                    <button
                      disabled={busy || batch.revision !== book.Revision}
                      onClick={() =>
                        run('batch', {
                          Rows: batch.rows,
                          Revision: batch.revision,
                        })
                      }
                    >
                      {t('Save all', '全部保存')}
                    </button>
                    <button disabled={busy} onClick={() => setBatch(undefined)}>
                      {t('Cancel', '取消')}
                    </button>
                    {batch.revision !== book.Revision &&
                      t(
                        'Inventory changed. Reopen editor.',
                        '数据已更新，请重新打开编辑器。'
                      )}
                  </section>
                )}
                <div className={cards ? 'cards' : 'list'}>
                  {visible.map(([id, a]) => (
                    <article
                      key={id}
                      draggable
                      onDragStart={(e) =>
                        e.dataTransfer.setData('application/x-asset-id', id)
                      }
                    >
                      <div>
                        <label>
                          <input
                            type="checkbox"
                            checked={ids.includes(id)}
                            onChange={(e) =>
                              check(
                                e.target.checked
                                  ? [...ids, id]
                                  : ids.filter((x) => x !== id)
                              )
                            }
                          />{' '}
                          <b>{a.Alias || a.Name}</b>
                        </label>
                        <small title={id}>
                          {a.Name} · {a.IP || '—'}
                        </small>
                        <small>{a.Group || t('Ungrouped', '未分组')}</small>
                      </div>
                      <div>
                        {a.Online
                          ? t('Registered', '在线注册')
                          : t('Absent or hidden', '离线或不可见')}
                        <small>{new Date(a.Seen).toLocaleString()}</small>
                        <small>
                          {Object.entries(a.Labels || {})
                            .map(([k, v]) => k + ': ' + v)
                            .join(' · ')}
                        </small>
                        {a.Note}
                      </div>
                      <footer>
                        <button onClick={() => edit(id, a)}>
                          {t('Edit', '编辑')}
                        </button>
                        {a.Online && (
                          <>
                            <button
                              onClick={() => {
                                const login = prompt(
                                  t('SSH login', 'SSH 用户名')
                                );
                                if (login && /^[a-zA-Z0-9_.-]+$/.test(login))
                                  window.open(
                                    cfg.getSshConnectRoute({
                                      clusterId,
                                      login,
                                      serverId: id,
                                    }),
                                    '_blank',
                                    'noopener,noreferrer'
                                  );
                              }}
                            >
                              {t('Connect', '连接')}
                            </button>
                            {['pause', 'resume'].map((action) => (
                              <button
                                disabled={busy}
                                key={action}
                                onClick={() => {
                                  if (
                                    confirm(
                                      (action === 'pause'
                                        ? t(
                                            'Lock this server? Active connections may end.',
                                            '锁定服务器？现有连接可能中断。'
                                          )
                                        : t(
                                            'Remove inventory lock?',
                                            '解除本功能创建的锁？'
                                          )) +
                                        '\n' +
                                        a.Name +
                                        '\n' +
                                        id
                                    )
                                  )
                                    void run(action, { IDs: [id] });
                                }}
                              >
                                {action === 'pause'
                                  ? t('Pause', '暂停访问')
                                  : t('Resume', '恢复访问')}
                              </button>
                            ))}
                          </>
                        )}
                        <button
                          disabled={
                            !book.ServiceControl ||
                            !a.Online ||
                            busy ||
                            a.Name === 'ops-teleport'
                          }
                          title={t(
                            'Requires operator role and root login',
                            '需要下线权限及目标机 root 登录权限'
                          )}
                          onClick={() => {
                            const Confirm = prompt(
                              `${t('Stop Agent, disable startup and disconnect sessions. Manual rejoin required.', '停止 Agent 并禁用自启，现有会话将断开，需手动重新接入。')}\n${a.Name} · ${a.IP || '—'}\n${id}\n${t('Type node name to confirm', '输入真实节点名称确认')}`
                            );
                            if (Confirm && Confirm === a.Name)
                              void run('stop', { Confirm, IDs: [id] });
                          }}
                        >
                          {t('Stop agent', '下线')}
                        </button>
                      </footer>
                    </article>
                  ))}
                </div>
                <small>
                  {t(
                    'Registration is not a connectivity test. Queued stops require independent verification.',
                    '注册状态不代表 SSH 可连接。下线已提交不代表停服成功，请核实节点状态。'
                  )}
                </small>
                <details>
                  <summary>{t('Inventory audit', '资产变更审计')}</summary>
                  {book.History.slice()
                    .reverse()
                    .map((e, i) => (
                      <p key={i}>
                        {new Date(e.At).toLocaleString()} · {e.Actor} ·{' '}
                        {e.Action} {e.Group} {e.Value} {e.IDs?.join(', ')}
                      </p>
                    ))}
                </details>
              </div>
            </main>
          )}
        </>
      )}
    </Panel>
  );
}
