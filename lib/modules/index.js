import { createQQModule } from './qq.js';
import { createQQSingModule } from './qq-sing/index.js';
import { createMemoryModule } from './memory.js';
import { createDiaryModule } from './diary.js';
import { createKnowledgeModule } from './knowledge.js';
import { createPetModule } from './pet.js';
import { createVoiceModule } from './voice.js';
import { createBiliModule } from './bili.js';
import { createPainterModule } from './painter.js';

export function createBuiltinModules(options = {}) {
  return [
    createQQModule(options.qq ?? {}),
    createQQSingModule(),
    createMemoryModule(),
    createDiaryModule(),
    createKnowledgeModule(),
    createPetModule(),
    createVoiceModule(),
    createBiliModule(),
    createPainterModule(),
  ];
}

export {
  createQQModule,
  createQQSingModule,
  createMemoryModule,
  createDiaryModule,
  createKnowledgeModule,
  createPetModule,
  createVoiceModule,
  createBiliModule,
  createPainterModule,
};
