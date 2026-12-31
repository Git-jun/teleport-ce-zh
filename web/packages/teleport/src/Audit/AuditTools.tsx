// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState, type ReactNode } from 'react';
import styled from 'styled-components';
import cfg from 'teleport/config';
import api from 'teleport/services/api';
const Sheet = styled.dialog`
  background: Canvas;
  color: CanvasText;
  color-scheme: light dark;
  border: 1px solid #8996bd55;
  border-radius: 16px;
  padding: 24px;
  width: min(550px, 90vw);
  max-height: 85vh;
  overflow: auto;
  box-shadow: 0 22px 90px #0004;
  margin: auto;
  box-sizing: border-box;
  &.wide {
    width: min(1380px, 94vw);
  }
  &::backdrop {
    background: #070c29ae;
    backdrop-filter: blur(3px);
  }
  header,
  footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }
  footer {
    margin-top: 20px;
  }
  h2 {
    margin: 0;
    font-size: 21px;
  }
  label {
    display: grid;
    margin: 14px 0 0;
    gap: 6px;
    font-weight: 600;
  }
  input:not([type='checkbox']) {
    width: 100%;
    box-sizing: border-box;
    cursor: text;
    background: #8996bd0c;
    text-align: left;
    padding: 10px 12px;
  }
  button {
    font-weight: 500;
  }
  button.primary {
    background: #5154d8;
    color: white;
  }
  button.test {
    border-color: #8c71e5;
    color: #9074e8;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .success,
  [role='alert'] {
    border: 1px solid #16ae7960;
    background: #16ae7916;
    padding: 13px;
    border-radius: 8px;
    margin-top: 14px;
    overflow-wrap: anywhere;
  }
  [role='alert'] {
    border-color: #e6465166;
    background: #e6465114;
  }
  small {
    display: block;
    margin: 8px 0;
  }
  table {
    margin: 14px 0;
    font-size: 13px;
  }
  td code {
    display: block;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    min-width: 230px;
    max-width: 490px;
  }
  a {
    text-decoration: underline;
  }
  .scroll {
    overflow: auto;
    max-height: 55vh;
  }
  thead {
    position: sticky;
    top: 0;
    background: Canvas;
    z-index: 1;
  }
`;
function Dialog({
  wide,
  title,
  close,
  children,
}: {
  wide?: boolean;
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return (
    <Sheet
      ref={dialog}
      className={wide ? 'wide' : ''}
      onCancel={close}
      aria-label={title}
    >
      <header>
        <h2>{title}</h2>
        <button aria-label="关闭" onClick={close}>
          ×
        </button>
      </header>
      {children}
    </Sheet>
  );
}
type Engine = {
  Name: string;
  Model: string;
  Base: string;
  Key: string;
  Enabled: boolean;
  Version: number;
  HasKey?: boolean;
};
type Result = {
  Reply: string;
  Elapsed: number;
  Model: string;
  Endpoint: string;
};
const base = (cluster: string) =>
  cfg.getClusterNodesUrlNoParams(cluster).replace(/\/nodes$/, '');
export function EngineSettings({ cluster }: { cluster: string }) {
  const [open, toggle] = useState(false);
  const [msg, notice] = useState('');
  return (
    <div style={{ marginTop: 12 }}>
      <button
        onClick={() => {
          notice('');
          toggle(true);
        }}
      >
        配置 AI 引擎
      </button>{' '}
      <small>{msg}</small>
      {open && (
        <EngineForm
          cluster={cluster}
          close={() => toggle(false)}
          saved={notice}
        />
      )}
    </div>
  );
}
function EngineForm({
  cluster,
  close,
  saved,
}: {
  cluster: string;
  close: () => void;
  saved: (m: string) => void;
}) {
  const [form, set] = useState<Engine>();
  const [busy, wait] = useState('');
  const [error, fail] = useState('');
  const [result, show] = useState<Result>();
  const [original, remember] = useState('');
  const url = base(cluster) + '/audit-engine';
  useEffect(() => {
    let alive = true;
    api
      .post(url, { Action: 'read' })
      .then((r: Engine) => {
        if (alive) {
          remember(r.Base);
          set({ ...r, Key: '' });
        }
      })
      .catch((e: Error) => {
        if (alive) fail(e.message);
      });
    return () => {
      alive = false;
    };
  }, [url]);
  async function submit(action: string) {
    if (busy || !form) return;
    wait(action);
    fail('');
    show(undefined);
    try {
      const { HasKey, ...Config } = form;
      const res = await api.post(url, { Action: action, Config });
      if (action === 'test') show(res);
      else {
        saved(res.Enabled ? '已保存 · 新会话及零点日报自动分析已启用' : '已保存 · 自动分析关闭');
        close();
      }
    } catch (e) {
      fail(e instanceof Error ? e.message : '操作失败');
    } finally {
      wait('');
    }
  }
  return (
    <Dialog title="编辑 AI 引擎" close={close}>
      {!form && !error && '读取配置中…'}
      {form && (
        <>
          <small>
            OpenAI 兼容接口 · 公网 HTTPS 443 · 自动追加 /chat/completions
          </small>
          {(['Name', 'Base', 'Key', 'Model'] as const).map((key, i) => (
            <label key={key}>
              {
                [
                  '引擎显示名称',
                  'API Base URL',
                  'API Key',
                  '模型 ID（Model ID）',
                ][i]
              }
              <input
                disabled={!!busy}
                type={
                  key === 'Key' ? 'password' : key === 'Base' ? 'url' : 'text'
                }
                autoComplete={key === 'Key' ? 'new-password' : 'off'}
                value={form[key]}
                placeholder={
                  [
                    '自定义名称',
                    'https://api.example.com/v1',
                    form.HasKey && form.Base === original
                      ? '已保存 · 留空保留原密钥'
                      : '请输入密钥',
                    '服务商提供的模型 ID',
                  ][i]
                }
                onChange={(e) => {
                  set({ ...form, [key]: e.target.value });
                  show(undefined);
                  fail('');
                }}
              />
            </label>
          ))}
          <label style={{ display: 'flex' }}>
            <input
              type="checkbox"
              disabled={!!busy}
              checked={form.Enabled}
              onChange={(e) => set({ ...form, Enabled: e.target.checked })}
            />
            启用新会话结束后分析和每日 00:00 日报（仅发送匿名动作类别、顺序、次数及风险标签，按调用计费）
          </label>
          <small>
            测试仅发送固定算术问题，可能产生少量调用费用。更换地址须重新输入密钥。保存不会立即调用模型。
          </small>
          {result && (
            <div role="status" className="success">
              <b>AI 引擎连通性测试成功</b>
              <br />
              模型：{result.Model} · {(result.Elapsed / 1000).toFixed(2)} 秒
              <br />
              请求目标：{result.Endpoint}
              <br />
              1+1 等于几？ → {result.Reply}
            </div>
          )}
        </>
      )}
      {error && <div role="alert">{error}</div>}
      <footer>
        <button
          className="test"
          disabled={!form || !!busy}
          onClick={() => submit('test')}
        >
          {busy === 'test' ? '正在测试…' : '测试连通性（1+1）'}
        </button>
        <button onClick={close}>取消</button>
        <button
          className="primary"
          disabled={!form || !!busy}
          onClick={() => submit('save')}
        >
          {busy === 'save' ? '正在保存…' : '保存'}
        </button>
      </footer>
    </Dialog>
  );
}
type Item = {
  At: string;
  User: string;
  Host: string;
  Login: string;
  Command: string;
  Code: string;
  Risk: string;
  Kind: string;
  Session: string;
  Replay: boolean;
};
export function CommandList({
  cluster,
  day,
  scope,
  close,
}: {
  cluster: string;
  day: string;
  scope: { ID?: string; Login?: string; User?: string; Host?: string };
  close: () => void;
}) {
  const [offset, page] = useState(0);
  const [data, set] = useState<{ Items: Item[]; Total: number }>();
  const [error, fail] = useState('');
  const [input, type] = useState('');
  const [q, search] = useState('');
  useEffect(() => {
    let alive = true;
    set(undefined);
    fail('');
    const p = new URLSearchParams({
      day,
      view: 'commands',
      offset: String(offset),
      id: scope.ID || '',
      user: scope.User || '',
      login: scope.Login || '',
      q,
    });
    api
      .get(base(cluster) + '/audit-daily?' + p)
      .then((r: { Items: Item[]; Total: number }) => {
        if (alive) set(r);
      })
      .catch((e: Error) => {
        if (alive) fail(e.message);
      });
    return () => {
      alive = false;
    };
  }, [cluster, day, scope, offset, q]);
  return (
    <Dialog
      title={`${day} · ${scope.Host || '全部主机'} · 命令明细`}
      wide
      close={close}
    >
      <small>
        按北京时间展示原始日志中的程序执行事件。启动码 0
        仅表示程序启动成功，不代表最终执行成功。输出请在会话录像中按时间查看。敏感参数按规则隐藏，长命令截断。
      </small>
      <form
        style={{ display: 'flex', gap: 8 }}
        onSubmit={(e) => {
          e.preventDefault();
          page(0);
          search(input);
        }}
      >
        <input
          placeholder="搜索命令、用户或主机"
          value={input}
          onChange={(e) => type(e.target.value)}
        />
        <button style={{ whiteSpace: 'nowrap' }}>搜索</button>
      </form>
      {error ? (
        <div role="alert">{error}</div>
      ) : !data ? (
        '读取中…'
      ) : (
        <>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {[
                    '时间',
                    '用户 / 账号',
                    '主机',
                    '命令及参数',
                    '返回信息',
                    '风险',
                    '终端输出',
                  ].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.Items.map((x, i) => (
                  <tr key={i}>
                    <td>{x.At}</td>
                    <td>
                      {x.User} / {x.Login}
                    </td>
                    <td>{x.Host}</td>
                    <td>
                      <code>{x.Command}</code>
                    </td>
                    <td>
                      {x.Kind === 'exec' ? '退出码' : '启动码'} {x.Code}
                    </td>
                    <td>{x.Risk || '—'}</td>
                    <td>
                      {x.Replay ? (
                        <a
                          href={cfg.getPlayerRoute(
                            { clusterId: cluster, sid: x.Session },
                            { recordingType: 'ssh' }
                          )}
                          target="_blank"
                          rel="noreferrer"
                        >
                          回放 ↗
                        </a>
                      ) : (
                        '暂无录像'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.Items.length && '没有匹配事件，或原始日志已不在本机。'}
          </div>
          <footer>
            <span>共 {data.Total} 条 · 每页 50 条</span>
            <button disabled={!offset} onClick={() => page(offset - 50)}>
              上一页
            </button>
            <button
              disabled={offset + 50 >= data.Total}
              onClick={() => page(offset + 50)}
            >
              下一页
            </button>
          </footer>
        </>
      )}
    </Dialog>
  );
}
