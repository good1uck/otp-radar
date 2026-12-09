import type { ProviderName } from '../types.js';

export type ServiceCategory =
  | 'AI & LLM'
  | 'Cloud & Dev'
  | 'Messaging & Social'
  | 'Fintech & Payments'
  | 'Commerce & Lifestyle';

export interface ServiceDefinition {
  slug: string;
  name: string;
  category: ServiceCategory;
  providerCodes: Record<ProviderName, string>;
  aliases: string[];
  description: string;
  complianceUseCase: string;
  featured?: boolean;
  /** Baseline USD anchor price for seed/offline preview before live KV sync */
  baselineUsd: number;
}

/**
 * Compliance Guard (PRD Section 6):
 * Strictly blocks Chinese domestic real-name apps and domestic-only services.
 */
const BLOCKED_DOMESTIC_TERMS = new Set([
  'wechat',
  'weixin',
  'qq',
  'alipay',
  'zhifubao',
  'taobao',
  'tmall',
  'jd',
  'jingdong',
  'douyin',
  'xiaohongshu',
  'xhs',
  'rednote',
  'weibo',
  'bilibili',
  'meituan',
  'eleme',
  'didi',
  'pinduoduo',
  'pdd',
  'baidu',
  'kuaishou',
  'zhihu',
  'netease',
  '163',
  'feishu',
  'dingtalk',
  'dingding',
  'ctrip',
  '12306',
  'wb',
  'wx_cn',
]);

export function isBlockedDomesticService(query: string): boolean {
  const normalized = query.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
  return BLOCKED_DOMESTIC_TERMS.has(normalized);
}

/**
 * 50 curated high-demand overseas AI, Cloud, Developer, Messaging, and SaaS services
 * for MVP pSEO coverage and Console/MCP routing.
 */
export const SERVICES: readonly ServiceDefinition[] = [
  // --- AI & LLM (10) ---
  {
    slug: 'openai',
    name: 'OpenAI / ChatGPT',
    category: 'AI & LLM',
    providerCodes: { grizzly: 'dr', '5sim': 'openai', 'sms-activate': 'dr' },
    aliases: ['chatgpt', 'gpt', 'gpt-4', 'dr', 'openai api'],
    description: 'Real-time virtual SMS numbers for OpenAI & ChatGPT QA testing and developer sandbox verification.',
    complianceUseCase: 'Automated QA sign-up tests, multi-region API developer account isolation, and privacy-preserving sandbox setups.',
    featured: true,
    baselineUsd: 0.24,
  },
  {
    slug: 'claude',
    name: 'Claude (Anthropic)',
    category: 'AI & LLM',
    providerCodes: { grizzly: 'acz', '5sim': 'claude', 'sms-activate': 'acz' },
    aliases: ['anthropic', 'claude ai', 'claude code', 'acz'],
    description: 'Live SMS verification number prices and stock availability for Anthropic Claude developer accounts.',
    complianceUseCase: 'Testing AI agent pipelines, isolating team staging credentials, and verifying overseas developer workspaces.',
    featured: true,
    baselineUsd: 0.29,
  },
  {
    slug: 'gemini',
    name: 'Google Gemini',
    category: 'AI & LLM',
    providerCodes: { grizzly: 'go', '5sim': 'google', 'sms-activate': 'go' },
    aliases: ['google ai', 'ai studio', 'bard', 'gemini api'],
    description: 'Compare live virtual number rates for Google AI Studio and Gemini API developer verification.',
    complianceUseCase: 'Cross-region LLM evaluation, CI/CD staging account verification, and developer workspace privacy isolation.',
    featured: true,
    baselineUsd: 0.18,
  },
  {
    slug: 'cursor',
    name: 'Cursor IDE',
    category: 'AI & LLM',
    providerCodes: { grizzly: 'ot', '5sim': 'other', 'sms-activate': 'ot' },
    aliases: ['cursor ai', 'cursor editor'],
    description: 'Cheapest in-stock virtual phone numbers for Cursor IDE onboarding and QA environment testing.',
    complianceUseCase: 'End-to-end IDE onboarding QA tests and isolated team sandbox account provisioning.',
    featured: true,
    baselineUsd: 0.19,
  },
  {
    slug: 'perplexity',
    name: 'Perplexity AI',
    category: 'AI & LLM',
    providerCodes: { grizzly: 'ot', '5sim': 'other', 'sms-activate': 'ot' },
    aliases: ['pplx', 'perplexity search'],
    description: 'Live SMS activation rates and country inventory for Perplexity AI developer and QA workflows.',
    complianceUseCase: 'Search-augmented AI workflow QA and privacy-isolated research accounts.',
    baselineUsd: 0.21,
  },
  {
    slug: 'midjourney',
    name: 'Midjourney',
    category: 'AI & LLM',
    providerCodes: { grizzly: 'ds', '5sim': 'discord', 'sms-activate': 'ds' },
    aliases: ['mj', 'midjourney discord'],
    description: 'Live OTP number quotes for Midjourney and Discord-linked creative test environments.',
    complianceUseCase: 'Automated visual pipeline testing and dedicated studio test account verification.',
    baselineUsd: 0.17,
  },
  {
    slug: 'huggingface',
    name: 'Hugging Face',
    category: 'AI & LLM',
    providerCodes: { grizzly: 'ot', '5sim': 'other', 'sms-activate': 'ot' },
    aliases: ['hf', 'hugging face hub'],
    description: 'Compare real-time virtual number prices for Hugging Face Hub account verification.',
    complianceUseCase: 'ML Ops CI/CD testing, model registry staging verification, and open-source contributor isolation.',
    baselineUsd: 0.20,
  },
  {
    slug: 'poe',
    name: 'Poe by Quora',
    category: 'AI & LLM',
    providerCodes: { grizzly: 'ot', '5sim': 'other', 'sms-activate': 'ot' },
    aliases: ['poe ai', 'quora poe'],
    description: 'Real-time virtual SMS pricing for Poe multi-model chat bot development and testing.',
    complianceUseCase: 'Custom bot server QA testing and developer preview verification.',
    baselineUsd: 0.18,
  },
  {
    slug: 'grok',
    name: 'Grok / xAI',
    category: 'AI & LLM',
    providerCodes: { grizzly: 'tw', '5sim': 'twitter', 'sms-activate': 'tw' },
    aliases: ['xai', 'grok ai'],
    description: 'Live SMS verification rates for xAI and Grok API developer accounts.',
    complianceUseCase: 'Developer API integration testing and automated prompt benchmark staging.',
    baselineUsd: 0.22,
  },
  {
    slug: 'elevenlabs',
    name: 'ElevenLabs',
    category: 'AI & LLM',
    providerCodes: { grizzly: 'ot', '5sim': 'other', 'sms-activate': 'ot' },
    aliases: ['11labs', 'eleven labs'],
    description: 'Live OTP number pricing and stock for ElevenLabs voice synthesis QA workflows.',
    complianceUseCase: 'Voice API integration testing and staging environment phone verification.',
    baselineUsd: 0.22,
  },

  // --- Cloud & Dev (14) ---
  {
    slug: 'aws',
    name: 'Amazon Web Services (AWS)',
    category: 'Cloud & Dev',
    providerCodes: { grizzly: 'am', '5sim': 'amazon', 'sms-activate': 'am' },
    aliases: ['amazon web services', 'ec2', 'aws cloud'],
    description: 'Compare live virtual number costs for AWS sandbox and developer account phone verification.',
    complianceUseCase: 'Multi-region cloud infrastructure testing, Terraform sandbox provisioning, and QA isolation.',
    featured: true,
    baselineUsd: 0.34,
  },
  {
    slug: 'azure',
    name: 'Microsoft Azure',
    category: 'Cloud & Dev',
    providerCodes: { grizzly: 'mm', '5sim': 'microsoft', 'sms-activate': 'mm' },
    aliases: ['ms azure', 'azure cloud'],
    description: 'Real-time SMS activation prices for Microsoft Azure developer tenants and QA labs.',
    complianceUseCase: 'Enterprise DevOps sandbox verification and Entra ID automated authentication tests.',
    featured: true,
    baselineUsd: 0.23,
  },
  {
    slug: 'gcp',
    name: 'Google Cloud (GCP)',
    category: 'Cloud & Dev',
    providerCodes: { grizzly: 'go', '5sim': 'google', 'sms-activate': 'go' },
    aliases: ['google cloud platform', 'firebase'],
    description: 'Live virtual SMS pricing for Google Cloud Platform and Firebase test projects.',
    complianceUseCase: 'Cloud Functions QA testing, Firebase Auth SMS testing, and regional staging tenants.',
    baselineUsd: 0.21,
  },
  {
    slug: 'github',
    name: 'GitHub',
    category: 'Cloud & Dev',
    providerCodes: { grizzly: 'ot', '5sim': 'github', 'sms-activate': 'ot' },
    aliases: ['gh', 'github actions'],
    description: 'Compare live OTP prices for GitHub bot accounts and CI/CD test environments.',
    complianceUseCase: 'Automated GitHub Actions runner QA, OAuth integration tests, and bot identity verification.',
    featured: true,
    baselineUsd: 0.20,
  },
  {
    slug: 'vercel',
    name: 'Vercel',
    category: 'Cloud & Dev',
    providerCodes: { grizzly: 'ot', '5sim': 'other', 'sms-activate': 'ot' },
    aliases: ['zeit', 'nextjs cloud'],
    description: 'Real-time virtual phone number pricing for Vercel deployment sandbox verification.',
    complianceUseCase: 'Preview deployment QA testing and automated frontend integration pipelines.',
    baselineUsd: 0.22,
  },
  {
    slug: 'cloudflare',
    name: 'Cloudflare',
    category: 'Cloud & Dev',
    providerCodes: { grizzly: 'ot', '5sim': 'other', 'sms-activate': 'ot' },
    aliases: ['cf', 'workers', 'cloudflare pages'],
    description: 'Live SMS number rates for Cloudflare Workers and Zero Trust QA testing.',
    complianceUseCase: 'Edge Worker staging verification and Cloudflare Access MFA workflow tests.',
    baselineUsd: 0.21,
  },
  {
    slug: 'supabase',
    name: 'Supabase',
    category: 'Cloud & Dev',
    providerCodes: { grizzly: 'ot', '5sim': 'other', 'sms-activate': 'ot' },
    aliases: ['supabase auth'],
    description: 'Live virtual SMS prices for testing Supabase Phone Auth and OTP verification flows.',
    complianceUseCase: 'End-to-end Playwright testing of Supabase SMS login and MFA flows.',
    baselineUsd: 0.19,
  },
  {
    slug: 'twilio',
    name: 'Twilio',
    category: 'Cloud & Dev',
    providerCodes: { grizzly: 'ee', '5sim': 'twilio', 'sms-activate': 'ee' },
    aliases: ['twilio verify', 'sendgrid', 'ee'],
    description: 'Compare live virtual number prices for Twilio Verify and SendGrid developer QA.',
    complianceUseCase: 'Validating Twilio Verify webhook flows, SMS deliverability tests, and QA sandboxes.',
    baselineUsd: 0.27,
  },
  {
    slug: 'digitalocean',
    name: 'DigitalOcean',
    category: 'Cloud & Dev',
    providerCodes: { grizzly: 'ot', '5sim': 'other', 'sms-activate': 'ot' },
    aliases: ['do', 'droplets'],
    description: 'Real-time virtual SMS pricing for DigitalOcean staging and infrastructure tests.',
    complianceUseCase: 'Automated droplet provisioning tests and isolated staging accounts.',
    baselineUsd: 0.25,
  },
  {
    slug: 'hetzner',
    name: 'Hetzner Cloud',
    category: 'Cloud & Dev',
    providerCodes: { grizzly: 'ot', '5sim': 'other', 'sms-activate': 'ot' },
    aliases: ['hetzner'],
    description: 'Live virtual phone number rates for Hetzner Cloud European QA environments.',
    complianceUseCase: 'EU cloud deployment verification and automated QA test suites.',
    baselineUsd: 0.30,
  },
  {
    slug: 'slack',
    name: 'Slack',
    category: 'Cloud & Dev',
    providerCodes: { grizzly: 'ot', '5sim': 'slack', 'sms-activate': 'ot' },
    aliases: ['slack workspace', 'slack bot'],
    description: 'Live OTP rates for Slack app integration and automated workspace QA testing.',
    complianceUseCase: 'Slack Bot OAuth E2E testing and enterprise sandbox verification.',
    baselineUsd: 0.20,
  },
  {
    slug: 'notion',
    name: 'Notion',
    category: 'Cloud & Dev',
    providerCodes: { grizzly: 'ot', '5sim': 'other', 'sms-activate': 'ot' },
    aliases: ['notion api'],
    description: 'Real-time virtual SMS prices for Notion API integration and QA workspaces.',
    complianceUseCase: 'Automated workspace sync testing and privacy-isolated test accounts.',
    baselineUsd: 0.19,
  },
  {
    slug: 'figma',
    name: 'Figma',
    category: 'Cloud & Dev',
    providerCodes: { grizzly: 'ot', '5sim': 'other', 'sms-activate': 'ot' },
    aliases: ['figma plugin'],
    description: 'Live SMS number rates for Figma plugin testing and isolated design QA accounts.',
    complianceUseCase: 'Design system plugin QA testing and OAuth integration verification.',
    baselineUsd: 0.20,
  },
  {
    slug: 'linear',
    name: 'Linear',
    category: 'Cloud & Dev',
    providerCodes: { grizzly: 'ot', '5sim': 'other', 'sms-activate': 'ot' },
    aliases: ['linear app'],
    description: 'Compare real-time virtual number prices for Linear webhook and integration testing.',
    complianceUseCase: 'Issue tracker API automation testing and staging account isolation.',
    baselineUsd: 0.19,
  },

  // --- Messaging & Social (12) ---
  {
    slug: 'telegram',
    name: 'Telegram',
    category: 'Messaging & Social',
    providerCodes: { grizzly: 'tg', '5sim': 'telegram', 'sms-activate': 'tg' },
    aliases: ['tg', 'tele', 'telegram bot'],
    description: 'Real-time Telegram virtual number prices, country stock, and instant OTP routing.',
    complianceUseCase: 'Telegram Bot API testing, Mini App E2E QA, and privacy-separated overseas testing accounts.',
    featured: true,
    baselineUsd: 0.38,
  },
  {
    slug: 'discord',
    name: 'Discord',
    category: 'Messaging & Social',
    providerCodes: { grizzly: 'ds', '5sim': 'discord', 'sms-activate': 'ds' },
    aliases: ['ds', 'discord bot'],
    description: 'Live Discord SMS verification pricing and stock across global carriers.',
    complianceUseCase: 'Discord Bot staging tests, server moderation automation QA, and developer sandboxes.',
    featured: true,
    baselineUsd: 0.16,
  },
  {
    slug: 'twitter',
    name: 'X (Twitter)',
    category: 'Messaging & Social',
    providerCodes: { grizzly: 'tw', '5sim': 'twitter', 'sms-activate': 'tw' },
    aliases: ['x', 'x.com', 'tw', 'twitter api'],
    description: 'Compare live virtual number rates for X (Twitter) developer API and QA accounts.',
    complianceUseCase: 'OAuth 2.0 integration testing, social publishing pipeline QA, and staging sandboxes.',
    featured: true,
    baselineUsd: 0.19,
  },
  {
    slug: 'whatsapp',
    name: 'WhatsApp',
    category: 'Messaging & Social',
    providerCodes: { grizzly: 'wa', '5sim': 'whatsapp', 'sms-activate': 'wa' },
    aliases: ['wa', 'whatsapp business'],
    description: 'Live WhatsApp virtual number prices and real-time country availability.',
    complianceUseCase: 'WhatsApp Business Cloud API webhook testing and cross-border support QA.',
    baselineUsd: 0.42,
  },
  {
    slug: 'tiktok',
    name: 'TikTok',
    category: 'Messaging & Social',
    providerCodes: { grizzly: 'lf', '5sim': 'tiktok', 'sms-activate': 'lf' },
    aliases: ['lf', 'tiktok shop'],
    description: 'Real-time TikTok overseas virtual SMS prices for regional QA and creator tool testing.',
    complianceUseCase: 'Overseas creator tool integration testing and multi-region app localization QA.',
    featured: true,
    baselineUsd: 0.21,
  },
  {
    slug: 'instagram',
    name: 'Instagram',
    category: 'Messaging & Social',
    providerCodes: { grizzly: 'ig', '5sim': 'instagram', 'sms-activate': 'ig' },
    aliases: ['ig', 'insta'],
    description: 'Live virtual SMS pricing for Instagram Graph API testing and localization QA.',
    complianceUseCase: 'Meta Graph API publishing tests and mobile UI automated verification.',
    baselineUsd: 0.17,
  },
  {
    slug: 'facebook',
    name: 'Facebook / Meta',
    category: 'Messaging & Social',
    providerCodes: { grizzly: 'fb', '5sim': 'facebook', 'sms-activate': 'fb' },
    aliases: ['fb', 'meta'],
    description: 'Compare live virtual number prices for Meta developer test users and QA suites.',
    complianceUseCase: 'Meta Login OAuth integration QA and automated ad-tech testing.',
    baselineUsd: 0.18,
  },
  {
    slug: 'linkedin',
    name: 'LinkedIn',
    category: 'Messaging & Social',
    providerCodes: { grizzly: 'tn', '5sim': 'linkedin', 'sms-activate': 'tn' },
    aliases: ['tn', 'linkedin api'],
    description: 'Real-time SMS activation prices for LinkedIn OAuth and recruiting integration QA.',
    complianceUseCase: 'LinkedIn OAuth sign-in E2E tests and enterprise HR integration sandboxes.',
    baselineUsd: 0.20,
  },
  {
    slug: 'reddit',
    name: 'Reddit',
    category: 'Messaging & Social',
    providerCodes: { grizzly: 'ot', '5sim': 'reddit', 'sms-activate': 'ot' },
    aliases: ['reddit api'],
    description: 'Live virtual number pricing for Reddit API bot development and staging QA.',
    complianceUseCase: 'Reddit Data API client testing and automated moderation bot staging.',
    baselineUsd: 0.18,
  },
  {
    slug: 'snapchat',
    name: 'Snapchat',
    category: 'Messaging & Social',
    providerCodes: { grizzly: 'fu', '5sim': 'snapchat', 'sms-activate': 'fu' },
    aliases: ['fu', 'snap'],
    description: 'Compare live Snapchat virtual SMS rates for Lens Studio and Snap Kit QA testing.',
    complianceUseCase: 'Snap Kit OAuth testing and mobile AR lens QA device provisioning.',
    baselineUsd: 0.22,
  },
  {
    slug: 'twitch',
    name: 'Twitch',
    category: 'Messaging & Social',
    providerCodes: { grizzly: 'hb', '5sim': 'twitch', 'sms-activate': 'hb' },
    aliases: ['hb', 'twitch tv'],
    description: 'Real-time virtual SMS pricing for Twitch EventSub bot and extension QA.',
    complianceUseCase: 'Twitch chat bot testing, EventSub webhook QA, and extension sandboxes.',
    baselineUsd: 0.19,
  },
  {
    slug: 'proton',
    name: 'Proton Mail / VPN',
    category: 'Messaging & Social',
    providerCodes: { grizzly: 'dp', '5sim': 'proton', 'sms-activate': 'dp' },
    aliases: ['dp', 'protonmail', 'protonvpn'],
    description: 'Live virtual number pricing for Proton privacy-isolated test accounts.',
    complianceUseCase: 'Privacy-preserving email delivery testing and SMTP bridge QA verification.',
    baselineUsd: 0.23,
  },

  // --- Fintech & Payments (7) ---
  {
    slug: 'stripe',
    name: 'Stripe',
    category: 'Fintech & Payments',
    providerCodes: { grizzly: 'ot', '5sim': 'other', 'sms-activate': 'ot' },
    aliases: ['stripe connect', 'stripe sandbox'],
    description: 'Compare live virtual number rates for Stripe Checkout & Connect 2FA QA testing.',
    complianceUseCase: 'Stripe Sandbox E2E checkout testing, Connect onboarding QA, and webhook verification.',
    featured: true,
    baselineUsd: 0.28,
  },
  {
    slug: 'paypal',
    name: 'PayPal',
    category: 'Fintech & Payments',
    providerCodes: { grizzly: 'ts', '5sim': 'paypal', 'sms-activate': 'ts' },
    aliases: ['ts', 'paypal sandbox'],
    description: 'Real-time SMS verification rates for PayPal Developer Sandbox and QA flows.',
    complianceUseCase: 'Cross-border checkout E2E testing and PayPal REST API sandbox verification.',
    featured: true,
    baselineUsd: 0.35,
  },
  {
    slug: 'wise',
    name: 'Wise (TransferWise)',
    category: 'Fintech & Payments',
    providerCodes: { grizzly: 'bo', '5sim': 'wise', 'sms-activate': 'bo' },
    aliases: ['transferwise', 'bo'],
    description: 'Live OTP number pricing for Wise multi-currency API sandbox and QA testing.',
    complianceUseCase: 'Multi-currency payout integration QA and international UX localization testing.',
    baselineUsd: 0.36,
  },
  {
    slug: 'revolut',
    name: 'Revolut',
    category: 'Fintech & Payments',
    providerCodes: { grizzly: 'ij', '5sim': 'revolut', 'sms-activate': 'ij' },
    aliases: ['ij', 'revolut business'],
    description: 'Compare live virtual SMS rates for Revolut Open Banking API sandbox testing.',
    complianceUseCase: 'Open Banking OAuth flow QA and mobile fintech UI regression testing.',
    baselineUsd: 0.39,
  },
  {
    slug: 'coinbase',
    name: 'Coinbase',
    category: 'Fintech & Payments',
    providerCodes: { grizzly: 're', '5sim': 'coinbase', 'sms-activate': 're' },
    aliases: ['re', 'coinbase commerce'],
    description: 'Real-time SMS activation prices for Coinbase Commerce & Cloud API QA environments.',
    complianceUseCase: 'Web3 checkout webhook QA and developer API key verification flows.',
    baselineUsd: 0.33,
  },
  {
    slug: 'kraken',
    name: 'Kraken',
    category: 'Fintech & Payments',
    providerCodes: { grizzly: 'ot', '5sim': 'other', 'sms-activate': 'ot' },
    aliases: ['kraken api'],
    description: 'Live virtual SMS pricing for Kraken trading API sandbox QA environments.',
    complianceUseCase: 'Automated market-data client testing and 2FA security workflow QA.',
    baselineUsd: 0.31,
  },
  {
    slug: 'shopify',
    name: 'Shopify',
    category: 'Fintech & Payments',
    providerCodes: { grizzly: 'ot', '5sim': 'other', 'sms-activate': 'ot' },
    aliases: ['shopify partners', 'shop pay'],
    description: 'Compare live virtual number rates for Shopify Partner app and Shop Pay QA.',
    complianceUseCase: 'Shopify app store review QA, Shop Pay SMS checkout tests, and storefront staging.',
    baselineUsd: 0.24,
  },
  {
    slug: 'polymarket',
    name: 'Polymarket',
    category: 'Fintech & Payments',
    providerCodes: { grizzly: 'ot', '5sim': 'other', 'sms-activate': 'ot' },
    aliases: ['poly', 'polymarket prediction', 'prediction market'],
    description: 'Compare live virtual SMS number prices and stock for Polymarket overseas QA and API testing.',
    complianceUseCase: 'Automated prediction-market API integration testing, Web3 wallet onboarding QA, and overseas developer sandboxes.',
    featured: true,
    baselineUsd: 0.26,
  },

  // --- Commerce & Lifestyle (7) ---
  {
    slug: 'google',
    name: 'Google / Gmail',
    category: 'Commerce & Lifestyle',
    providerCodes: { grizzly: 'go', '5sim': 'google', 'sms-activate': 'go' },
    aliases: ['gmail', 'youtube', 'go'],
    description: 'Live virtual SMS pricing for Google Workspace, Gmail, and OAuth QA test accounts.',
    complianceUseCase: 'Google OAuth E2E login automation, email deliverability QA, and Play Console staging.',
    featured: true,
    baselineUsd: 0.18,
  },
  {
    slug: 'microsoft',
    name: 'Microsoft / Outlook',
    category: 'Commerce & Lifestyle',
    providerCodes: { grizzly: 'mm', '5sim': 'microsoft', 'sms-activate': 'mm' },
    aliases: ['outlook', 'hotmail', 'mm', 'office365'],
    description: 'Real-time Microsoft & Outlook SMS verification prices across global regions.',
    complianceUseCase: 'Microsoft Graph API integration testing and cross-client email rendering QA.',
    baselineUsd: 0.16,
  },
  {
    slug: 'apple',
    name: 'Apple ID',
    category: 'Commerce & Lifestyle',
    providerCodes: { grizzly: 'wx', '5sim': 'apple', 'sms-activate': 'wx' },
    aliases: ['icloud', 'app store', 'wx'],
    description: 'Compare live virtual phone number pricing for Apple TestFlight and iOS QA sandboxes.',
    complianceUseCase: 'Sign in with Apple E2E testing and isolated TestFlight QA device accounts.',
    baselineUsd: 0.29,
  },
  {
    slug: 'amazon',
    name: 'Amazon',
    category: 'Commerce & Lifestyle',
    providerCodes: { grizzly: 'am', '5sim': 'amazon', 'sms-activate': 'am' },
    aliases: ['am', 'amazon prime'],
    description: 'Live virtual SMS pricing for Amazon SP-API and international storefront QA testing.',
    complianceUseCase: 'E-commerce localization testing and Amazon Selling Partner API staging.',
    baselineUsd: 0.25,
  },
  {
    slug: 'uber',
    name: 'Uber',
    category: 'Commerce & Lifestyle',
    providerCodes: { grizzly: 'ub', '5sim': 'uber', 'sms-activate': 'ub' },
    aliases: ['ub', 'uber eats'],
    description: 'Real-time Uber SMS verification rates for mobility & delivery API QA testing.',
    complianceUseCase: 'Uber Direct API webhook testing and regional mobile UX localization QA.',
    featured: true,
    baselineUsd: 0.24,
  },
  {
    slug: 'airbnb',
    name: 'Airbnb',
    category: 'Commerce & Lifestyle',
    providerCodes: { grizzly: 'uk', '5sim': 'airbnb', 'sms-activate': 'uk' },
    aliases: ['uk', 'airbnb host'],
    description: 'Compare live virtual number rates for Airbnb PMS integration and localization QA.',
    complianceUseCase: 'Property management software (PMS) sync testing and multi-currency UI QA.',
    baselineUsd: 0.27,
  },
  {
    slug: 'steam',
    name: 'Steam',
    category: 'Commerce & Lifestyle',
    providerCodes: { grizzly: 'mt', '5sim': 'steam', 'sms-activate': 'mt' },
    aliases: ['mt', 'valve', 'steamworks'],
    description: 'Live SMS number rates for Steamworks SDK integration and game QA test accounts.',
    complianceUseCase: 'Steamworks multiplayer lobby QA and OpenID authentication integration testing.',
    baselineUsd: 0.21,
  },
] as const;

export const SERVICE_BY_SLUG = new Map<string, ServiceDefinition>(
  SERVICES.map((s) => [s.slug, s])
);

export function resolveService(query: string): ServiceDefinition | undefined {
  const cleaned = query.trim().toLowerCase();
  if (!cleaned || isBlockedDomesticService(cleaned)) return undefined;

  const exactSlug = SERVICE_BY_SLUG.get(cleaned);
  if (exactSlug) return exactSlug;

  // Exact match on provider code or alias
  for (const svc of SERVICES) {
    if (
      svc.name.toLowerCase() === cleaned ||
      svc.providerCodes.grizzly.toLowerCase() === cleaned ||
      svc.aliases.some((a) => a.toLowerCase() === cleaned)
    ) {
      return svc;
    }
  }

  // Fuzzy substring match
  return SERVICES.find(
    (svc) =>
      svc.slug.includes(cleaned) ||
      svc.name.toLowerCase().includes(cleaned) ||
      svc.aliases.some((a) => a.toLowerCase().includes(cleaned))
  );
}

export function searchServices(query: string): ServiceDefinition[] {
  const cleaned = query.trim().toLowerCase();
  if (!cleaned) return [...SERVICES];
  if (isBlockedDomesticService(cleaned)) return [];

  return SERVICES.filter(
    (svc) =>
      svc.slug.includes(cleaned) ||
      svc.name.toLowerCase().includes(cleaned) ||
      svc.category.toLowerCase().includes(cleaned) ||
      svc.providerCodes.grizzly.toLowerCase() === cleaned ||
      svc.aliases.some((a) => a.toLowerCase().includes(cleaned))
  );
}
