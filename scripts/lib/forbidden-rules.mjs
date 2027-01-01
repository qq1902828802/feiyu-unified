// 发布脱敏规则：真实 QQ 号/群号/本机用户名/昵称等。
// 注意：本文件自身含敏感字面量，脱敏扫描会跳过它（scripts/build-portable-package.mjs 里排除）。
// FORBIDDEN_SAMPLES 是规则的单一来源，同时供测试构造 fixture 敏感串（测试/文档里不重复写真实值）。
export const FORBIDDEN_SAMPLES = [
  '846269710',
  '1244632527',
  '985692982',
  '3388185911',
  'MSIK',
  '846269710@qq.com',
  '偷吃你家白米饭',
  '灭哒哒哒',
  '白米的 QQ 号',
  '向作者获取',
];
const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const FORBIDDEN_RE = new RegExp(FORBIDDEN_SAMPLES.map(escapeRegExp).join('|'));
