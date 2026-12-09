import { useEffect, useState } from 'react';

export type Lang = 'en' | 'zh';

export const LANG_STORAGE_KEY = 'otpradar_lang';
export const LANG_EVENT = 'otpradar:langchange';

export function getInitialLang(): Lang {
  if (typeof window === 'undefined') return 'en';
  try {
    const param = new URLSearchParams(window.location.search).get('lang');
    if (param === 'zh' || param === 'en') return param;
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'zh' || saved === 'en') return saved;
  } catch {
    // ignore storage errors
  }
  return 'en';
}

export function setAppLang(lang: Lang): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // ignore
  }
  document.documentElement.dataset.lang = lang;
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  window.dispatchEvent(new CustomEvent(LANG_EVENT, { detail: lang }));
}

export function useLang(): [Lang, (next: Lang) => void] {
  const [lang, setLang] = useState<Lang>('en');

  useEffect(() => {
    setLang(getInitialLang());
    const handler = (e: Event) => {
      const next = (e as CustomEvent<Lang>).detail;
      if (next === 'en' || next === 'zh') setLang(next);
    };
    window.addEventListener(LANG_EVENT, handler);
    return () => window.removeEventListener(LANG_EVENT, handler);
  }, []);

  const update = (next: Lang) => {
    setAppLang(next);
    setLang(next);
  };

  return [lang, update];
}

export const STATIC_I18N: Record<Lang, Record<string, string>> = {
  en: {
    'nav.radar': 'Price Radar',
    'nav.console': 'BYOK Console',
    'nav.mcp': 'MCP Router',
    'footer.title': 'OTP-Radar — Open-Source Virtual SMS Price Radar, BYOK Console & Atomic MCP Router',
    'footer.disclosure':
      'Zero fund custody · BYOK API keys stay strictly in browser localStorage · Free forever, funded via official partner ref_id attribution at zero extra cost to users.',
    'footer.compliance':
      'Compliance: Built strictly for automated QA testing, overseas developer sandboxes, and privacy isolation. Domestic real-name services and regions are excluded.',
    'home.badge': '50 Global Services · Zero Fund Custody · Open-Source MCP',
    'home.title': 'Real-Time Virtual SMS Price Radar & BYOK Auto-Retry Console',
    'home.subtitle':
      'Find the cheapest in-stock country for overseas QA testing & AI agent workflows in seconds. Skip slow dashboards with our zero-trust BYOK console or plug directly into Cursor & Claude via npx -y otp-router-mcp.',
    'home.card1.title': 'BYOK Rapid Console →',
    'home.card1.desc':
      'Keys stay in localStorage. Auto-cancels & rotates countries on timeout with audio + desktop alerts.',
    'home.card2.title': 'Atomic MCP Router →',
    'home.card2.desc':
      '3 clean tools for Cursor, Claude Desktop & OpenClaw. Silent polling & OTP extraction in Node.js.',
    'home.card3.title': 'Transparent 0% Markup',
    'home.card3.desc':
      'Direct upstream rates. We earn an official partner ref_id rebate at zero extra cost to you.',
    'home.dir.title': 'All 50 Tracked Services — Real-Time Price Pages',
    'home.dir.desc':
      'Dedicated server-rendered comparison pages with live top-5 cheapest countries, stock counts, and compliance QA guides.',
    'console.title': 'BYOK Rapid Verification Console',
    'console.subtitle':
      'Skip clunky provider dashboards. Auto-pick the cheapest in-stock country, automatically cancel & refund stuck numbers on timeout, and receive instant OTP extraction with chime + desktop notifications.',
    'mcp.title': 'Atomic Multi-Provider MCP Router for AI Agents',
    'mcp.subtitle':
      'Official raw SMS MCP wrappers burn LLM context tokens with manual country-ID tables and polling loops. otp-router-mcp encapsulates the entire state machine in Node.js and exposes just 3 clean tools.',
    'mcp.tools.title': '2. Included Atomic Tools (3)',
    'mcp.trust.title': 'Open-Source & Zero-Trust Attribution',
  },
  zh: {
    'nav.radar': '实时比价',
    'nav.console': 'BYOK 控制台',
    'nav.mcp': 'MCP 路由',
    'footer.title': 'OTP-Radar — 开源实时接码行情比价站、BYOK 极速控制台与原子化 MCP 路由',
    'footer.disclosure':
      '零资金托管 · BYOK API Key 仅存本地浏览器 localStorage · 工具永久免费，仅通过官方合作伙伴 ref_id 获取平台分成，不增加您的任何费用。',
    'footer.compliance':
      '合规声明：仅限海外软件 QA 自动化测试、开发者沙箱与隐私隔离使用，已严格屏蔽国内手机号段及国内实名制服务。',
    'home.badge': '50 个海外高频服务 · 零资金托管 · 开源聚合 MCP',
    'home.title': '实时接码行情比价与 BYOK 自动换号控制台',
    'home.subtitle':
      '秒查海外测试与 AI Agent 场景最便宜的有货国家。告别卡顿官网，使用零信任 BYOK 控制台自动超时退款换号，或通过 npx -y otp-router-mcp 一键接入 Cursor 与 Claude。',
    'home.card1.title': 'BYOK 极速控制台 →',
    'home.card1.desc':
      'API Key 仅存本地浏览器，支持超时自动取消退款并切换次优国家，出码自动弹窗+提示音。',
    'home.card2.title': '原子化 MCP 路由 →',
    'home.card2.desc':
      '专为 Cursor / Claude Desktop / OpenClaw 打造的 3 个高阶工具，Node.js 内静默轮询提取验证码。',
    'home.card3.title': '透明零加价',
    'home.card3.desc':
      '直连上游原价，不托管任何余额；仅通过官方 ref_id 获得平台返佣，不向用户多收一分钱。',
    'home.dir.title': '全部 50 个海外服务实时比价目录',
    'home.dir.desc':
      '每个服务均配备独立静态渲染比价页，包含 Top 5 最便宜有货国家、实时库存与合规测试说明。',
    'console.title': 'BYOK 极速接码控制台',
    'console.subtitle':
      '无需忍受卡顿官网：一键自动选当前最便宜有货国家，超时自动取消退款并顺位换国，收到短信立即放大高亮验证码并响铃提醒。',
    'mcp.title': '面向 AI Agent 的原子化聚合 MCP 路由',
    'mcp.subtitle':
      '官方裸接口 MCP 需要大模型自行维护国家 ID 映射与轮询状态机，极易耗尽上下文。otp-router-mcp 将完整状态机封装在 Node.js 内，仅暴露 3 个精简工具。',
    'mcp.tools.title': '2. 内置 3 个原子化工具',
    'mcp.trust.title': '开源透明与零信任归因声明',
  },
};
