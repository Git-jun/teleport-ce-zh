// SPDX-License-Identifier: AGPL-3.0-only
import { useState, useEffect } from 'react';
import { SessionOverview } from './SessionOverview';
import { CommandList, EngineSettings } from './AuditTools';
import styled from 'styled-components';
import { uiLabel as t } from 'design/uiLabel';
import cfg from 'teleport/config';
import api from 'teleport/services/api';
import useStickyClusterId from 'teleport/useStickyClusterId';
const Board = styled.div`
  max-width: 1480px;
  margin: auto;
  padding: 28px 30px 60px;
  line-height: 1.6;
  font-size: 14px;
  header,
  nav {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }
  h1,
  h3,
  p {
    margin: 0;
  }
  h1 {
    font-size: 26px;
  }
  h3 {
    font-size: 16px;
    margin-bottom: 10px;
  }
  small {
    font-size: 13px;
    opacity: 0.8;
  }
  button,
  input,
  a {
    border: 1px solid #939bc455;
    padding: 7px 12px;
    border-radius: 7px;
    background: transparent;
    color: inherit;
    cursor: pointer;
    text-decoration: none;
  }
  button:hover,
  a:hover {
    background: #8175ff22;
  }
  section,
  article {
    border: 1px solid #8d9cc437;
    background: #8694cc09;
    padding: 18px 20px;
    border-radius: 14px;
    min-width: 0;
    overflow: auto;
    margin-top: 16px;
  }
  article strong {
    display: block;
    font-size: 32px;
    font-variant-numeric: tabular-nums;
  }
  article:last-child {
    background: #ff924111;
  }
  .stats,
  .mid {
    display: grid;
    gap: 14px;
    grid-template-columns: repeat(5, 1fr);
  }
  .mid {
    grid-template-columns: 1.5fr 1fr;
  }
  .bars {
    display: flex;
    height: 142px;
    align-items: end;
    gap: 5px;
  }
  .bars div {
    flex: 1;
    text-align: center;
    font-size: 11px;
    min-width: 0;
  }
  .bars i {
    display: block;
    border-radius: 4px 4px 0 0;
    background: linear-gradient(#59cac9, #6961d8);
    margin: 3px 0;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    white-space: nowrap;
  }
  th,
  td {
    padding: 10px 14px;
    text-align: left;
    border-bottom: 1px solid #8794aa33;
  }
  th {
    font-size: 12px;
    opacity: 0.78;
  }
  tbody tr:hover {
    background: #8398ff10;
  }
  mark {
    color: inherit;
    background: #ff983d33;
    padding: 3px 9px;
    border-radius: 6px;
  }
  mark.high {
    background: #f6475944;
  }
  summary {
    cursor: pointer;
  }
  details {
    margin-top: 15px;
  }
  code {
    overflow-wrap: anywhere;
  }
  @media (max-width: 900px) {
    .stats {
      grid-template-columns: repeat(2, 1fr);
    }
    .mid {
      grid-template-columns: 1fr;
    }
    .bars {
      min-width: 500px;
    }
  }
`;
type Pair = {
  User: string;
  Host: string;
  ID: string;
  Login: string;
  Last: string;
  Sessions: number;
  Commands: number;
  Risks: number;
};
type Report = {
  Day: string;
  Archived: boolean;
  Generated: string;
  AI: string;
  Summary: string;
  Files: number;
  Skipped: number;
  Missing: number;
  Users: number;
  Hosts: number;
  Sessions: number;
  Commands: number;
  Risks: number;
  High: number;
  Hours: number[];
  Pairs: Pair[];
  Hits: {
    At: string;
    User: string;
    Host: string;
    Login: string;
    Level: string;
    Category: string;
    Session: string;
    Exit: string;
  }[];
};
const date = (offset = 0) =>
  new Date(Date.now() + 28800000 + offset * 86400000)
    .toISOString()
    .slice(0, 10);
export default function DailyAudit() {
  const { clusterId, isLeafCluster } = useStickyClusterId();
  const [day, choose] = useState(() => date());
  const [scope, details] = useState<Partial<Pair>>();
  const [tick, refresh] = useState(0);
  const [r, set] = useState<Report>();
  const [err, fail] = useState('');
  const [q, search] = useState('');
  useEffect(() => {
    let live = true;
    set(undefined);
    fail('');
    if (isLeafCluster || !day) return;
    api
      .get(
        cfg
          .getClusterNodesUrlNoParams(clusterId)
          .replace(/\/nodes$/, '/audit-daily') +
          '?day=' +
          encodeURIComponent(day)
      )
      .then((data: Report) => {
        if (live) set(data);
      })
      .catch((e: Error) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [day, clusterId, isLeafCluster, tick]);
  const filtered = (item: { User: string; Host: string; Login: string }) =>
    [item.User, item.Host, item.Login]
      .join(' ')
      .toLowerCase()
      .includes(q.trim().toLowerCase());
  return (
    <Board>
      <header>
        <div>
          <small>SSH / UTC+8 · {t('Daily review', '按北京时间统计')}</small>
          <h1>{t('Daily Audit', '每日审计大屏')}</h1>
        </div>
        <nav>
          <button onClick={() => choose(date(-1))}>
            {t('Yesterday', '昨日报告')}
          </button>
          <button onClick={() => choose(date())}>{t('Today', '今天')}</button>
          <input
            aria-label="审计日期"
            type="date"
            max={date()}
            value={day}
            onChange={(e) => choose(e.target.value)}
          />
          <button onClick={() => refresh((v) => v + 1)}>
            {t('Refresh', '刷新')}
          </button>
          <button
            onClick={() =>
              document.fullscreenElement
                ? document.exitFullscreen()
                : document.documentElement.requestFullscreen()
            }
          >
            {t('Fullscreen', '全屏')}
          </button>
        </nav>
      </header>
      {isLeafCluster ? (
        <p>请切换到根集群</p>
      ) : err ? (
        <section role="alert">
          {err} · 需要 auditor 角色及审计事件查询权限
        </section>
      ) : !r ? (
        <p>{day ? '正在读取审计记录…' : '请选择日期'}</p>
      ) : (
        <>
          <small>
            {r.Archived ? '午夜归档' : '即时汇总'} ·{' '}
            {new Date(r.Generated).toLocaleString('zh-CN', {
              timeZone: 'Asia/Shanghai',
              hour12: false,
            })}{' '}
            · 每日 00:00 生成前一日快照
          </small>
          {(!r.Files || r.Skipped > 0 || r.Missing > 0) && (
            <section role="alert">
              {!r.Files ? '未找到对应日期的日志文件，不能判断是否有操作。' : ''}{' '}
              邻近日志扫描跳过 {r.Skipped} 行，缺少命令内容 {r.Missing} 条。
            </section>
          )}
          <div className="stats">
            {[
              t('Operators', '操作用户'),
              t('Hosts', '涉及主机'),
              t('Session starts', '会话开始'),
              t('Command events', '可分析命令事件'),
              t('Rule hits', '风险命中'),
            ].map((name, i) => (
              <article key={name}>
                <small>{name}</small>
                <strong>
                  {r.Files
                    ? [r.Users, r.Hosts, r.Sessions, r.Commands, r.Risks][i]
                    : '—'}
                </strong>
                {i === 3 && (
                  <button onClick={() => details({})}>查看命令明细 ↗</button>
                )}
                {i === 4 && <small>其中高风险 {r.High} 条</small>}
              </article>
            ))}
          </div>
          <div className="mid">
            <section>
              <h3>24 小时活动 · 会话开始与命令事件</h3>
              <div className="bars">
                {r.Hours.map((n, i) => (
                  <div key={i} title={`${i}:00 · ${n}`}>
                    {n || ''}
                    <i
                      style={{
                        height: Math.max(2, (96 * n) / Math.max(1, ...r.Hours)),
                      }}
                    />
                    {String(i).padStart(2, '0')}
                  </div>
                ))}
              </div>
            </section>
            <section>
              <h3>审计结论 · {r.AI === 'ok' ? 'AI 辅助' : '本地规则'}</h3>
              <p>
                {!r.Files
                  ? '无可用数据'
                  : !r.Commands
                    ? '没有可分析的命令事件，不能判断是否执行过危险命令。'
                    : r.Risks
                      ? `发现 ${r.Risks} 条需复核的操作，优先核对高风险事件及对应会话。`
                      : '可见命令未命中现有规则，不代表无风险。'}
              </p>
              <p style={{ whiteSpace: 'pre-wrap' }}>{r.Summary}</p>
              <small>
                {r.AI === 'disabled'
                  ? 'AI 未启用'
                  : r.AI === 'failed'
                    ? '模型不可用或数据不完整，已回退'
                    : r.AI === 'ok'
                      ? 'AI 仅供参考'
                      : '日报零点生成 · 单次会话分析见下方'}
              </small>
              <EngineSettings cluster={clusterId} />
              <small>
                日报仅发送匿名统计和固定风险类别，不发送用户名、机器、原始命令或录像。
              </small>
              {scope && (
                <CommandList
                  cluster={clusterId}
                  day={day}
                  scope={scope}
                  close={() => details(undefined)}
                />
              )}
            </section>
          </div>
          <SessionOverview key={clusterId+day+tick} cluster={clusterId} day={day} />
          <section>
            <header>
              <h3>用户与目标主机</h3>
              <nav>
                <input
                  placeholder="筛选用户、主机或账号"
                  value={q}
                  onChange={(e) => search(e.target.value)}
                />
                <a href={cfg.getAuditRoute(clusterId)}>审计日志 ↗</a>
                <a href={cfg.getRecordingsRoute(clusterId)}>会话录像 ↗</a>
              </nav>
            </header>
            <table>
              <thead>
                <tr>
                  {[
                    '用户',
                    '主机',
                    '登录账号',
                    '会话开始',
                    '命令事件',
                    '规则命中',
                    '最近操作',
                  ].map((x) => (
                    <th key={x}>{x}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {r.Pairs.filter(filtered).map((p, i) => (
                  <tr key={i}>
                    <td>{p.User}</td>
                    <td title={p.ID}>{p.Host}</td>
                    <td>{p.Login || '—'}</td>
                    <td>{p.Sessions}</td>
                    <td>
                      {p.Commands ? (
                        <button onClick={() => details(p)}>
                          {p.Commands} · 明细
                        </button>
                      ) : (
                        '0'
                      )}
                    </td>
                    <td>{p.Risks ? <mark>{p.Risks}</mark> : '—'}</td>
                    <td>{p.Last}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!r.Pairs.filter(filtered).length && <p>无匹配的 SSH 操作</p>}
          </section>
          <section>
            <h3>风险事件 · 仅提示，不代表执行成功</h3>
            <small>
              仅对 exec 和 session.command
              中可见的命令文本匹配规则。交互终端仅有录像时请人工回放。会话与命令分开计数；每条命令按首个匹配类别归类，最多展示
              500 条。
            </small>
            {r.Hits.length > 0 && (
              <table>
                <thead>
                  <tr>
                    {[
                      '时间',
                      '用户',
                      '主机',
                      '登录账号',
                      '风险类别',
                      '退出码',
                      '会话 ID',
                    ].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {r.Hits.filter(filtered).map((h, i) => (
                    <tr key={i}>
                      <td>{h.At}</td>
                      <td>{h.User}</td>
                      <td>{h.Host}</td>
                      <td>{h.Login}</td>
                      <td>
                        <mark className={h.Level}>
                          {h.Level === 'high' ? '高风险' : '待复核'} ·{' '}
                          {h.Category}
                        </mark>
                      </td>
                      <td>{h.Exit}</td>
                      <td>{h.Session || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
    </Board>
  );
}
