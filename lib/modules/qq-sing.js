// 兼容入口：旧 import '../lib/modules/qq-sing.js' 仍然可用。
// 新代码请直接 import './qq-sing/index.js'（同目录下）。
export {
  createQQSingService,
  createQQSingModule,
  SING_VOICES,
  SING_SETTING_FIELDS,
  publicCoverStatus,
  pruneArtifactCache,
  isSafeJobId,
} from './qq-sing/index.js';
export { cleanSong, normalizeBiliVideoUrl } from './qq-sing/parse.js';
