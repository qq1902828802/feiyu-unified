import type { HotkeyEvent } from '../hotkey.ts';
export { isTypingTarget } from '../hotkey.ts';
export type { HotkeyEvent } from '../hotkey.ts';
/** 快捷键的显示文案（菜单项右侧灰字）。与 {@link isChatHotkey} 的按键保持同一份事实。 */
export declare const CHAT_HOTKEY_HINT = "T \u952E";
/**
 * 这次按键该不该打开对话。
 *
 * @param e - 键盘事件。
 * @returns 裸按 `T`（含大写）时为 true，输入框里打字则为 false。
 */
export declare function isChatHotkey(e: HotkeyEvent): boolean;
