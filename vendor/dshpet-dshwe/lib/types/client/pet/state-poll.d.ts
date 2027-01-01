import type { PollState } from '../../shared/state.ts';
/** 轮询器依赖。 */
export interface StatePollDeps {
    /** 拉一次状态；`timeoutMs` 已按宿主能力决定，`undefined` 表示普通请求；`signal` 用于唤醒中止。 */
    fetch: (options?: {
        since: number;
        timeoutMs: number;
        signal?: AbortSignal;
    }) => Promise<PollState | null>;
    /** 拿到有效快照后分发叶子。 */
    onState: (state: PollState) => void;
    /** 长轮询的挂起时长（ms）。 */
    waitMs: number;
    /** 失败或老宿主时的退避间隔（ms）。 */
    fallbackMs: number;
    /** 组件是否仍然挂载；false 时循环立刻退出。 */
    isAlive: () => boolean;
}
/**
 * 启动自调度轮询（调用方不 await：它一直跑到 `isAlive()` 返回 false）。
 *
 * @param deps - 拉取、分发与节奏参数。
 * @returns 无返回值；循环结束后自然收尾。
 */
export declare function runStatePoll(deps: StatePollDeps): Promise<void>;
