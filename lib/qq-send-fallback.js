/**
 * QQ 二代（reserved2）发送工具识别与文本兜底判断。
 *
 * 背景：reserved2 模式下，assistant 的纯文本只是“思考”，不会自动发到 QQ；
 * 真正发言必须调用 mcp__snowluma__qq_* 发送工具。模型如果只输出文本，
 * 桥接就会静默。这里把“哪些工具算发送”“哪些文本像内部思考”抽成纯函数，
 * 既给 bridge.js 用，也能单独测试。
 */

// 发送类工具：调用成功即代表消息已经由工具发出，桥接不能再自动转发一次。
// 2026-12-15：补上 qq_reply_and_finish（推荐的一步收尾工具）。漏掉它会让
// `sendToolSucceeded` 恒为 false，既误报“AI 内部输出”，又可能把正常的
// 只发消息回合误判成空回合并退役会话。
const SEND_TOOL_RE = /^mcp__snowluma__qq_(send_group_message|send_private_message|reply|reply_and_finish|send_burst|send_message)$/;


// 明显的“内心戏/自我汇报/收尾/潜水”文本：这些不应该被兜底发到 QQ。
const INTERNAL_THOUGHT_RE = /已回复|回完|收尾|潜水|潜了|继续潜|等待主人|等主人|内部|不硬续|划走|没话说|自然结束/;
// 更硬的“工具/流程自述”特征：出现在正文里基本可以确定不是给群友看的话。
// 这类特征不受短句长度限制（实测 ACP 会把“已回复并收尾 + 发送：ok:true, sent:2 + 收尾：c”拼成一大段）。
const STRONG_PROCESS_RE = /工具统一发送|工具分条发送|发送：ok|sent:\s*\d|ok:true|已回复并收尾|不再调用任何工具|这轮就这样|本轮就|这轮就/;

// 模型自己的“回合收尾/旁观自述”：这些是它对本轮动作的总结，不是要对群友说的话。
// 兜底发送会把没调发送工具时的最后一段文本直接发出去，所以这类句子必须拦住。
const META_SELF_RE = [
  // 「这一轮就到这里」「本轮就这样」「这轮到此为止」
  /^(这一?轮|本轮|这回合|这波)[^。！？!?]{0,16}(就|只|已|算)[^。！？!?]{0,16}(到这里|到这|到此为止|这样|收尾|结束)[。.!！]?$/,
  // 「这轮只是看着」「这次只在旁边看」
  /^(这轮|本轮|这次)?[^。！？!?]{0,8}(只是|就在|只在)(旁边)?看着/,
  // 「这轮没插话」「这次不接话」
  /^(这轮|本轮|这次)[^。！？!?]{0,8}(没|没有|不)(插话|接话|说话)/,
  // 「已经回复了」「已分享完毕」「发送完毕」
  /^(已经|已)?(回复|回完|答完|发完|分享完|说完)(了|啦)?[。.!！]?$/,
  /^(已经|已)?(回复|发送|分享)完毕[。.!！]?$/,
  // 「……就到这里」「到此为止」「收尾了」
  /(就到这里|到此为止|收尾了?)[。.!！]?$/,
];

function isMetaSelf(text) {
  return META_SELF_RE.some((re) => re.test(text));
}

// 记忆工具的回显（「💡 Recalled 3 memories: …」）是工具结果，不是要说的话。
const MEMORY_RECALL_RE = /^\s*💡?\s*Recalled\s+\d+\s+memories/i;
// 零宽 / 不可见占位符：模型有时用「零宽空格」当“这轮不说话”的占位符。
// JS 的 trim() 不去 U+200B，必须自己剥掉；只剩这些字符就等于空文本，不能兜底发出去
// （2026-12-27 14:04 群聊连发 4 条空白：doubao 9 只输出 \u200b 没调 qq_mark_read → 兜底把零宽空格发了）。
const INVISIBLE_CHARS_RE = /[\u200b-\u200f\u2060\ufeff\u00ad]/g;
// 模型在正文里抱怨「没有 QQ 工具 / qq_* 调不了」：这是它对环境的自述。
const META_TOOL_RE = /没有\s*QQ\s*工具|QQ\s*工具.{0,20}(调不了|用不了|不可用|没暴露)|(调不了|用不了|不可用).{0,10}QQ\s*工具/;

// 目的引擎要求回合末尾写的「内部备忘」：【目的】【需求】【情绪】【类型】【状态】【待续】。
// 这段是给桥接解析用的，提示词里也写了「千万别写进 message」，但模型偶尔会把它
// 当成回合正文输出（2026-12-19 15:52 就这样被兜底原样发进了私聊）。出现两个以上
// 字段就判定为内部备忘，跟长度无关；宁可漏发一条，也不能把内心账本甩给主人。
const PURPOSE_MEMO_LABEL_RE = /[【\[]\s*(目的|需求|情绪|类型|状态|待续)\s*[】\]]/g;

function purposeMemoLabels(text) {
  const m = String(text ?? '').match(PURPOSE_MEMO_LABEL_RE) || [];
  return new Set(m.map((x) => x.replace(/[【\[\]\s]/g, '')));
}

export function hasPurposeMemo(text) {
  return purposeMemoLabels(text).size >= 2;
}

/**
 * 去掉内部备忘段，只留前面真正要说的话。
 * 备忘可能跟在正文后面（「……好啦【目的】…」），也可能整段都是备忘（返回 ''）。
 */
export function stripPurposeMemo(text) {
  const s = String(text ?? '');
  if (!hasPurposeMemo(s)) return s;
  PURPOSE_MEMO_LABEL_RE.lastIndex = 0;
  const hit = PURPOSE_MEMO_LABEL_RE.exec(s);
  PURPOSE_MEMO_LABEL_RE.lastIndex = 0;
  if (!hit) return s;
  return s.slice(0, hit.index).trim();
}

export function isInternalThought(text) {
  const s = String(text ?? '').replace(INVISIBLE_CHARS_RE, '').trim();
  if (!s) return true;
  // 括号包裹的短句，通常是“（已回复，等待主人下一句）”这类内心戏。
  if (/^[（(].{0,60}[）)]$/.test(s)) return true;
  // 目的引擎的内部备忘：任何时候都不该发到 QQ。
  if (hasPurposeMemo(s)) return true;
  // 强工具/流程自述：长文本也要拦。
  if (STRONG_PROCESS_RE.test(s)) return true;
  // 记忆工具回显、抱怨没有 QQ 工具：长文本也要拦。
  if (MEMORY_RECALL_RE.test(s)) return true;
  if (META_TOOL_RE.test(s)) return true;
  // 回合收尾/旁观自述（「这一轮就到这里」「这轮只是看着，没有插话」）。
  if (s.length <= 60 && isMetaSelf(s)) return true;
  // 短句里带明确的自我汇报/收尾词，才按内部思考处理。
  if (s.length <= 60 && INTERNAL_THOUGHT_RE.test(s)) return true;
  return false;
}

/**
 * 是否应该把这一回合的文本作为兜底发到 QQ。
 *
 * @param {{text?:string, sendToolSucceeded?:boolean, fallbackEnabled?:boolean}} input
 * @returns {boolean}
 */
export function shouldFallbackSend({ text, sendToolSucceeded = false, fallbackEnabled = true } = {}) {
  if (sendToolSucceeded) return false;
  if (fallbackEnabled === false) return false;
  return !isInternalThought(text);
}
