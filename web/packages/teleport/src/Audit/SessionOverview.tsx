// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState } from 'react';
import cfg from 'teleport/config';
import api from 'teleport/services/api';
import styled from 'styled-components';
const Area = styled.section`
  .line {
    display: grid;
    grid-template-columns: 1.3fr 1.6fr 2fr 1fr 1fr 1.2fr;
    gap: 12px;
    align-items: center;
    text-align: left;
    width: 100%;
    padding: 14px 10px;
    overflow-wrap: anywhere;
  }
  .metrics {
    display: flex;
    gap: 12px;
    flex-wrap: wrap;
    margin: 16px 0;
  }
  .metrics button {
    flex: 1;
    padding: 12px;
    white-space: nowrap;
  }
  .metrics button[aria-pressed='true'] {
    border-color: #67d7ca;
    box-shadow: inset 0 -2px #67d7ca;
  }
  .warn {
    color: #ffb679;
  }
  .detail {
    padding: 18px;
    border-left: 3px solid #67d7ca;
    overflow-wrap: anywhere;
    background: rgba(73, 161, 180, 0.07);
  }
  .flow {
    max-height: 280px;
    overflow: auto;
  }
  .step {
    display: flex;
    gap: 20px;
    flex-wrap: wrap;
    border-bottom: 1px solid #8999ae33;
    padding: 7px 0;
  }
  @media (max-width: 900px) {
    .line {
      grid-template-columns: 1fr 1fr;
    }
  }
`;
type Row = {
  SID: string;
  Start: string;
  End: string;
  User: string;
  Host: string;
  Login: string;
  Status: string;
  High: number;
  Hits: number;
  Replay: boolean;
  Actions: { At: string; Category: string; Risk: string; Level: string }[];
  AI?: { Purpose: string; Risk: string; Advice: string };
};
const clock = (v: string) =>
  v.startsWith('0001')
    ? '—'
    : new Date(v).toLocaleString('zh-CN', {
        timeZone: 'Asia/Shanghai',
        hour12: false,
      });
export function SessionOverview({
  cluster,
  day,
}: {
  cluster: string;
  day: string;
}) {
  const [rows, set] = useState<Row[]>();
  const [error, fail] = useState(false);
  const [open, show] = useState('');
  const [filter, choose] = useState(0);
  const [q, search] = useState('');
  useEffect(() => {
    let live = true;
    const load = () =>
      api
        .get(
          cfg
            .getClusterNodesUrlNoParams(cluster)
            .replace(/\/nodes$/, '/audit-daily') +
            '?view=sessions&day=' +
            encodeURIComponent(day)
        )
        .then((v: Row[]) => {
          if (live) {
            set(v);
            fail(false);
          }
        })
        .catch(() => {
          if (live) fail(true);
        });
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 60000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [day, cluster]);
  const all = rows || [];
  const groups = [
    all,
    all.filter((s) => s.AI),
    all.filter((s) => s.Hits),
    all.filter((s) => s.High),
    all.filter((s) => !s.Actions.length),
    all.filter((s) => s.Status === '待分析'),
  ];
  const visible = groups[filter].filter((s) =>
    [s.User, s.Host, s.Login, s.SID, s.AI?.Purpose]
      .join(' ')
      .toLowerCase()
      .includes(q.toLowerCase())
  );
  return (
    <Area>
      <header>
        <h3>会话分析 · SSH</h3>
        <input
          placeholder="搜索用户、主机、目的或会话 ID"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
      </header>
      <small>
        按开始或结束日展示，跨日可能重复。仅将匿名动作分类、顺序、次数和风险标签交给模型。未命中不代表安全。
      </small>
      {error ? (
        <p role="alert">会话加载失败，请刷新重试。</p>
      ) : !rows ? (
        <p>正在读取会话…</p>
      ) : (
        <>
          <div className="metrics">
            {[
              '全部会话',
              'AI 已分析',
              '规则待复核',
              '高风险命中',
              '无命令证据',
              '等待 AI',
            ].map((label, i) => (
              <button
                key={label}
                aria-pressed={filter === i}
                onClick={() => choose(i)}
              >
                {label} · {groups[i].length}
              </button>
            ))}
          </div>
          {!visible.length && <p>没有符合条件的会话</p>}
          {visible.map((s) => (
            <div key={s.SID}>
              <button
                className="line"
                aria-expanded={s.SID === open}
                onClick={() => show(open === s.SID ? '' : s.SID)}
              >
                <span>{clock(s.Start)}</span>
                <span>
                  {s.User} / {s.Login}
                  <br />
                  {s.Host}
                </span>
                <span>
                  {s.AI?.Purpose ||
                    (!s.Actions.length
                      ? '证据不足，无法判断目的'
                      : '可见动作：' +
                        Array.from(new Set(s.Actions.map((a) => a.Category)))
                          .slice(0, 3)
                          .join('、'))}
                </span>
                <span>{s.Actions.length} 条事件</span>
                <span className={s.Hits ? 'warn' : ''}>
                  {s.High
                    ? `高风险 ${s.High}`
                    : s.Hits
                      ? `待复核 ${s.Hits}`
                      : s.Actions.length
                        ? '规则未命中'
                        : '无法判断'}
                </span>
                <span>
                  {s.Status} {open === s.SID ? '−' : '＋'}
                </span>
              </button>
              {open === s.SID && (
                <div className="detail">
                  <header>
                    <b>会话详情 · {s.SID}</b>
                    {s.Replay && (
                      <a
                        target="_blank"
                        rel="noreferrer"
                        href={cfg.getPlayerRoute(
                          { clusterId: cluster, sid: s.SID },
                          { recordingType: 'ssh' }
                        )}
                      >
                        授权回放 ↗
                      </a>
                    )}
                  </header>
                  <small>
                    开始 {clock(s.Start)}　结束 {clock(s.End)}　规则命中{' '}
                    {s.Hits} 条 / 高风险 {s.High} 条
                  </small>
                  {s.AI ? (
                    <>
                      <p>推测目的：{s.AI.Purpose}</p>
                      <p>AI 风险判断：{s.AI.Risk}</p>
                      <p>复核建议：{s.AI.Advice}</p>
                    </>
                  ) : (
                    <p>
                      {s.Status}。
                      {s.Actions.length
                        ? '请依照下方本地分类与授权录像复核。'
                        : '没有关联命令，不能据此判定安全。'}
                    </p>
                  )}
                  <b>本地动作时间线 · 已隐藏参数及路径</b>
                  <div className="flow">
                    {s.Actions.map((a, i) => (
                      <div key={i} className="step">
                        <small>{clock(a.At)}</small>
                        <span>{a.Category}</span>
                        <span className="warn">
                          {a.Level === 'high' ? '高风险 · ' : ''}
                          {a.Risk}
                        </span>
                      </div>
                    ))}
                  </div>
                  <small>
                    可能包含初始化程序和子进程。模型不读取输入、配置内容、终端输出或录像。
                  </small>
                </div>
              )}
            </div>
          ))}
        </>
      )}
    </Area>
  );
}
