// 第三方补丁清单：记录对 profile/node_modules 内第三方插件做的本地修改，升级/重装后校验补丁还在。
// 新增补丁时：写清 package、文件、原因、markers（必须同时出现的原文片段）和重放提示。
export const THIRD_PARTY_PATCHES = [
  {
    package: 'dsh-handoff-session',
    file: 'index.js',
    reason: '交接时继承当前会话的 agent preset（原版丢 preset → 新会话回默认预设）',
    markers: [
      "typeof presetService?.presetForSession === 'function'",
      'requestedPreset ?? (typeof currentPreset === \'string\'',
    ],
    replay: '重装 dsh-handoff-session 后，在 index.js 的 session_handoff 工具里把 currentPreset（serviceOf(ctx, \'agentPresets\')?.presetForSession(session)）逻辑补回，并更新本清单的 markers。',
  },
];
