// QQ 唱歌：qq_sing / qq_sing_status 两个工具定义（qq-tools.js 合并进 qq_control）。
// ctx.sing 是 getter（独立 qq-sing 模块 init 后才可用）。
import { ERR } from './errors.js';
import { SING_TOOL_USAGE } from './prompt.js';

const output = { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }] };

export function buildQQSingToolDefs(ctx) {
  const sing = () => ctx.sing;
  return [
    {
      name: 'qq_sing',
      brief: '向当前 QQ 会话提交一首 AI 翻唱（默认整首；音源首选按设置，可带 B站 video_url）',
      usage: SING_TOOL_USAGE,
      description: '向当前 QQ 会话提交一首高质量 AI 翻唱（RVC 歌声转换，不是 qq_send_voice 的 TTS 念歌词）。' +
        '仅在对方明确请你唱/翻唱具体歌曲时使用；讨论唱歌、问会不会唱、引用他人请求或说不要唱，不代表授权提交；不擅自换歌。' +
        '音源按当前首选（见【唱歌】提示）：首选网易云时先不传 video_url 调本工具；首选 B 站时先用 bili_search 搜歌名+歌手（工具会自动加 -JLRS 并过滤 JLRS 结果），挑歌名/歌手对得上、确实是歌、非伴奏/钢琴/教学/合集、5 分钟以内的视频；用 bili_video_info 看标题和时长确认是歌，然后带 video_url 调本工具。' +
        '首选源失败且 retryProhibited 不为 true 时，才用另一个源再调一次（最多一次）。发送不确定或 retryProhibited=true 时不要重提。' +
        '默认 mode=full 唱整首；只有对方明确说只要一段/副歌才用 chorus。transpose 默认 auto，一般不用传。' +
        '只有 ok=true 且 job 非空才算提交成功，之后可回“在做了，会久一些”；不要承诺完成时间。进度用 qq_sing_status 查；只有 sent=true 才能说已送达，不要重复提交。' +
        '报「显卡被占用，暂时唱不了」时不排队、不重试，直接用自己的话告诉对方。提示还有歌在唱、不排队时，这次没有提交新歌：自然回复等这首唱完再来找，不要假装已在做。',
      parameters: {
        type: 'object',
        properties: {
          song: { type: 'string', description: '具体歌名，可带歌手（如“我怀念的 孙燕姿”）。不擅自换歌。' },
          video_url: { type: 'string', description: '可选：B站原曲的 BV 号、av 号、视频链接或 b23.tv 短链（来自 bili_search 选中的结果）。带它走 B站音源；不传走网易云无损音源。' },
          mode: { type: 'string', enum: ['full', 'chorus'], description: 'full=整首（默认）；chorus=只唱第一段（仅对方明确要求只唱一段/副歌时用）' },
          transpose: { type: 'string', description: "可选：'auto'（默认，按源人声自动判断变调）或 -12..12 的整数（手动变调半音数）。一般不用传。" },
          segment: { type: 'string', description: '可选（仅 mode=chorus）：按歌词时间切一段，格式 "起-止" 秒（如 "89.0-132.0"）；起点落在句首、终点落在句尾，避开长间奏；不传=切开头第一段。' },
        },
        required: ['song'],
        additionalProperties: false,
      },
      output,
      async execute(args, exec) {
        const sessionId = String(exec?.agent?.id ?? '');
        const conv = ctx.coreRef.state.getConversationBySession(sessionId);
        if (!conv) throw new Error(ERR.convNotQQ);
        const out = await sing().submit({ song: args?.song, mode: args?.mode || 'full', target: conv.key, transpose: args?.transpose ?? 'auto', videoUrl: args?.video_url ?? '', segment: args?.segment ?? '' });
        return JSON.stringify(out);
      },
    },
    {
      name: 'qq_sing_status',
      brief: '查询本会话的翻唱任务状态（不可跨会话）',
      description: '查询本会话的翻唱任务，不可跨会话查询。按返回的 status、stage、error 和 sent 如实说明：' +
        '排队/制作中不等于已发送，质量暂停不能说成成功；即使 status=done，也只有 sent=true 才能说已送达。' +
        '发送失败或 delivery_uncertain 不自动重试，先核对实际消息。对方问进度时使用，不要反复轮询。',
      parameters: {
        type: 'object',
        properties: { job: { type: 'string', description: 'qq_sing 返回的 job id' } },
        required: ['job'],
        additionalProperties: false,
      },
      output,
      async execute(args, exec) {
        const sessionId = String(exec?.agent?.id ?? '');
        const conv = ctx.coreRef.state.getConversationBySession(sessionId);
        if (!conv) throw new Error(ERR.convNotQQ);
        return JSON.stringify(sing().status({ jobId: String(args?.job ?? ''), target: conv.key }));
      },
    },
  ];
}
