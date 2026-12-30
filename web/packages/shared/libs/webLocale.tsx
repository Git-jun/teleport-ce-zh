// SPDX-License-Identifier: AGPL-3.0-only
import React, { createContext, useContext, useState } from 'react';

type Language = 'zh-CN' | 'en';
const preference = 'teleport.web.ui.language';
const messages = new Map(
  Object.entries({
    Healthy: '正常',
    Unhealthy: '异常',
    Unknown: '未知',
    Resources: '资产管理',
    Search: '搜索',
    'Zero Trust Access': '零信任访问',
    'Machine & Workload ID': '机器与工作负载身份',
    'Identity Governance': '身份治理',
    'Identity Security': '身份安全',
    Audit: '审计',
    'Add New': '新增',
    'All Resources': '全部资产',
    'Pinned Resources': '收藏资产',
    'Filtered Views': '筛选视图',
    'Enroll New Resource': '接入新资源',
    'Search for resources...': '搜索资源…',
    'Health Status': '健康状态',
    Types: '类型',
    Advanced: '高级搜索',
    Connect: '连接',
    'SSH Server': 'SSH 服务器',
    'SSH Servers': 'SSH 服务器',
    'Name, A - Z': '名称，A - Z',
    'Name, Z - A': '名称，Z - A',
    'Type, A - Z': '类型，A - Z',
    'Type, Z - A': '类型，Z - A',
    'Alphabetical, A - Z': '字母升序',
    'Alphabetical, Z - A': '字母降序',
    'Account Settings': '账号设置',
    'User Menu': '用户菜单',
    'Security Settings': '安全设置',
    Preferences: '偏好设置',
    Logout: '退出登录',
    'Sign Out': '退出登录',
    'Audit Log': '审计日志',
    'Audit Events': '审计事件',
    'Session Recordings': '会话录像',
    'Active Sessions': '在线会话',
    'Access Requests': '权限申请',
    'Access Lists': '访问列表',
    'Access Management': '访问管理',
    'Access Controls': '访问控制',
    Users: '用户',
    Roles: '角色',
    'Create New User': '新建用户',
    'Create New Role': '新建角色',
    'Create User': '创建用户',
    'Create Role': '创建角色',
    'Add User': '添加用户',
    'Add Role': '添加角色',
    'Local Users': '本地用户',
    'Auth Connectors': '认证连接器',
    'Trusted Clusters': '受信集群',
    'Join Tokens': '接入令牌',
    Bots: '机器人',
    Integrations: '集成',
    Databases: '数据库',
    Applications: '应用',
    Desktops: '桌面',
    Servers: '服务器',
    'Kubernetes Clusters': 'Kubernetes 集群',
    Manage: '管理',
    Settings: '设置',
    Activity: '活动',
    Management: '管理',
    'Workload Identity': '工作负载身份',
    Dashboard: '概览',
    Notifications: '通知',
    Help: '帮助',
    Documentation: '文档',
    Support: '支持',
    Refresh: '刷新',
    Cancel: '取消',
    Save: '保存',
    Close: '关闭',
    Next: '下一步',
    Back: '返回',
    Clear: '清除',
    Reset: '重置',
    Edit: '编辑',
    Delete: '删除',
    Actions: '操作',
    Name: '名称',
    Username: '用户名',
    Description: '描述',
    Status: '状态',
    Type: '类型',
    User: '用户',
    Date: '日期',
    Time: '时间',
    Event: '事件',
    Details: '详情',
    'View Details': '查看详情',
    Play: '播放',
    Download: '下载',
    Join: '加入',
    Filter: '筛选',
    'Search...': '搜索…',
    'Search users...': '搜索用户…',
    'Search roles...': '搜索角色…',
  })
);
export function translate(language: Language, text: string) {
  return language === 'zh-CN' ? (messages.get(text) ?? text) : text;
}
const Locale = createContext<{
  language: Language;
  switchLanguage?: () => void;
}>({ language: 'en' });
function initialLanguage(): Language {
  try {
    return window.localStorage.getItem(preference) === 'zh-CN' ? 'zh-CN' : 'en';
  } catch {
    return 'en';
  }
}
export function WebLanguageProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [language, setLanguage] = useState(initialLanguage);
  function switchLanguage() {
    const next = language === 'en' ? 'zh-CN' : 'en';
    setLanguage(next);
    try {
      window.localStorage.setItem(preference, next);
    } catch {
      /* Use memory only when browser storage is blocked. */
    }
  }
  return (
    <Locale.Provider value={{ language, switchLanguage }}>
      {children}
    </Locale.Provider>
  );
}
export function useWebText() {
  const { language } = useContext(Locale);
  return (text: string) => translate(language, text);
}
export function UiText({ text }: { text: string }) {
  const t = useWebText();
  return <>{t(text)}</>;
}
export function WebLanguageSwitch() {
  const { language, switchLanguage } = useContext(Locale);
  if (!switchLanguage) return null;
  const english = language === 'en';
  const hint = english ? '切换到简体中文' : 'Switch to English';
  return (
    <button
      type="button"
      lang={english ? 'zh-CN' : 'en'}
      title={hint}
      aria-label={hint}
      style={{
        background: 'transparent',
        border: '1px solid currentColor',
        borderRadius: 6,
        color: 'inherit',
        cursor: 'pointer',
        fontSize: 13,
        padding: '4px 10px',
        marginInlineEnd: 12,
        whiteSpace: 'nowrap',
      }}
      onClick={switchLanguage}
    >
      {english ? '中文' : 'EN'}
    </button>
  );
}
