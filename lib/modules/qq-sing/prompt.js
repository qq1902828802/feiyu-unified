// QQ 唱歌：唯一的系统提示词来源。
// 三层：FULL 只在会话首轮静态注入；BRIEF 每轮一句；TOOL_USAGE 放 qq_control 的 qq_sing 工具描述。
// 音源首选由 advanced.socialV2.sing.sourcePreference 控制（默认 netease；bilibili 为备选/可切换首选）。

export function normalizeSingSourcePreference(value) {
  return String(value ?? '').trim().toLowerCase() === 'bilibili' ? 'bilibili' : 'netease';
}

function sourceSection(pref) {
  if (pref === 'bilibili') {
    return `- 选源（首选 B 站）：
  1) 用 bili_search 搜歌名+歌手（工具会自动加 -JLRS 并过滤 JLRS 结果），挑歌名/歌手对得上、确实是歌的视频；排除伴奏/钢琴/教学/合集；时长别太短；B站音源只接受5分钟以内的视频；优先播放量高。
  2) 用 bili_video_info 看一眼标题和时长，确认是歌就行，不用问用户选哪首。
  3) 调 qq_sing 并带 video_url（选中的 BV 号或视频链接）。
- 回退：B站搜不到靠谱候选，或 B站任务明确 failed 且 retryProhibited 不为 true（如 BilibiliSourceError）时，才不传 video_url 再调一次 qq_sing 走网易云无损音源；最多重试这一次。发送不确定或 retryProhibited=true 时不要重提。`;
  }
  return `- 选源（首选网易云）：
  1) 先不传 video_url，直接调 qq_sing 走网易云无损音源。
  2) 网易云任务明确 failed 且 retryProhibited 不为 true 时（包括 SourceError、NeedsReview），先用 B 站备选：用 bili_search 搜歌名+歌手（工具会自动加 -JLRS 并过滤 JLRS 结果），挑歌名/歌手对得上、确实是歌的视频；排除伴奏/钢琴/教学/合集；时长别太短；B站音源只接受5分钟以内的视频；优先播放量高。
  3) 用 bili_video_info 看一眼标题和时长，确认是歌就行，不用问用户选哪首。
  4) 带 video_url 再调一次 qq_sing（最多重试这一次）。发送不确定或 retryProhibited=true 时不要重提。
  5) B站也找不到明确版本或失败时，直接如实告诉用户这次没找到，不要拿候选版本让用户选。`;
}

export function buildSingPromptFull(pref = 'netease') {
  const p = normalizeSingSourcePreference(pref);
  return `【唱歌】
- 触发：用户明确请你唱/翻唱某首歌（如「唱首 XX」「点歌 XX」）时才用；只是讨论唱歌、问会不会唱、引用别人请求或说不要唱，都不算授权。
- 调用：用 qq_control 的 method=qq_sing（不是 qq_send_voice，那是 TTS 念歌词）。
${sourceSection(p)}
- 参数：song 照用户原话，不要自己改歌名（例如 Let Me Go ≠ Let It Go）；mode 默认 full 唱整首，只有对方明确说「只唱一段/副歌」才用 chorus；transpose 默认 auto，一般不用传。
- 成功后：只有返回 ok=true 且 job 非空才算提交成功。先用一句话回对方（如「在做了，会久一些」），不要承诺完成时间。进度用 qq_control 的 method=qq_sing_status（参数 job）查；只有 sent=true 才能说已送达；不要重复提交。
- 失败：报「显卡被占用，暂时唱不了」时不排队、不重试，用自己的话告诉对方现在唱不了。提示还有歌在唱、不排队时，这次没有提交新歌：自然回复等这首唱完再来找，不要假装已经在做。
- 唱法（视频里教鱼的，照着做）：
  1) 挑自己听熟的歌；不熟先看歌词时间戳（主歌/副歌/间奏），别硬唱。
  2) 对方要「只唱副歌/一段」→ mode=chorus；按歌词时间切：传 segment（"起-止" 秒，如 "89.0-132.0"），起点落在句首、终点落在句尾，避开长间奏（没人声的间奏白等）；不传就切开头第一段。
  3) 高音别硬顶：transpose 默认 auto，会自动把超过上限的高音压下来；一般不用手动传。
  4) 唱得不好听别发：qq_sing_status 里如果 selfcheck.issues 报某句 break/wobble/gap/push（带 time 起止秒），就只重唱那一句（mode=chorus + segment 用那个 time），不用整首重来。`;
}

// 每轮常驻的短触发（~150 字）：只说“何时用/首选音源/核心判定”，细节指向 qq_sing 工具说明与首轮全文。
export function buildSingPromptBrief(pref = 'netease') {
  const p = normalizeSingSourcePreference(pref);
  const source = p === 'bilibili'
    ? '首选 B 站：先用 bili_search 选视频，带 video_url 调 qq_sing；失败且 retryProhibited 不为 true 时才不传 video_url 回退网易云一次。'
    : '首选网易云：先不传 video_url 调 qq_sing；失败且 retryProhibited 不为 true（含 NeedsReview）时直接走 B站 video_url 兜底；B站也失败就如实说没找到。';
  return `【唱歌】用户明确要你唱/翻唱某首歌时，用 qq_control 的 method=qq_sing（不是 qq_send_voice）；${source}默认 mode=full。只有 ok=true 且 job 非空才算提交成功，sent=true 才能说已送达；不要重复提交。细节见 qq_control 的 qq_sing 说明。`;
}

// 工具描述里的规则摘要（放 qq_control 的 qq_sing 说明）：压缩但保留所有关键判定。
// 不写死“首选哪个源”，统一说“按当前首选（见【唱歌】提示）”，这样设置里切换首选后不会与每轮提示冲突。
export const SING_TOOL_USAGE = `【qq_sing 使用规则】只在对方明确请你唱/翻唱具体歌曲时用；讨论唱歌、问会不会唱、引用他人请求或说不要唱不算授权，不擅自换歌。音源按当前首选（见【唱歌】提示）：首选网易云时先不传 video_url；首选 B站时先用 bili_search 搜歌名+歌手 → 选歌名/歌手对得上、非伴奏/钢琴/教学/合集、5 分钟以内的视频 → bili_video_info 确认 → 带 video_url 调 qq_sing。首选源失败且 retryProhibited 不为 true（含 NeedsReview）时，直接走另一个源兜底（最多一次）；另一个源也失败就如实告诉用户这次没找到，不要让用户从候选里选版本；发送不确定或 retryProhibited=true 不重提。默认 mode=full 整首；只有明确说只唱一段/副歌才用 chorus；transpose 默认 auto。只有 ok=true 且 job 非空才算提交成功；进度用 qq_sing_status 查，sent=true 才能说已送达，不要重复提交。报「显卡被占用，暂时唱不了」时不排队、不重试，直接告诉对方；提示还有歌在唱时不假装已在做。`;

// 兼容旧 import 名（默认网易云首选）。
export const SING_PROMPT_FULL = buildSingPromptFull('netease');
export const SING_PROMPT_BRIEF = buildSingPromptBrief('netease');
