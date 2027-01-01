/**
 * 桌面 Helper 的站点入口解析：优先旧版连接服务，缺失时向新宿主收集入口事件。
 *
 * 只决定「交给浏览器的入口地址」与监听 origin，不认证、不记日志；完整入口里的令牌只经
 * 环境变量传入 Helper 内存，禁止落盘。两条来源互斥：`connection.authenticatedUrl` 存在即
 * 走旧路径（DSH <= 0.2.2 与独立模式），否则同步 emit `webserver/entry-url`（DSH >= 0.2.3-alpha.2）。
 * @module dsh-pet-dshwe/src/host/plugin/desktop/site-url
 */
import type { HostContext } from '../context.ts';
/**
 * 软取宿主上下文上的可选服务：优先 `ctx.get(name, false)`，避免触碰严格 Cordis getter 抛错。
 * @param ctx - 宿主上下文。
 * @param name - 服务名。
 * @returns 服务实例；缺失或读取异常时返回 `undefined`。
 */
export declare function getOptionalService(ctx: HostContext, name: string): unknown;
/**
 * 解析宿主 webServer 的监听 origin：优先跟随 `webServer.getOrigin()`，缺失或抛错时回落 loopback。
 *
 * DSH 拒绝通配地址，host 可能是 LAN IP 或 TLS；带 zone 的 IPv6 在 `getOrigin()` 侧会抛错，
 * 这里捕获并退回 `http://127.0.0.1:${port}`，避免拖垮 Helper 启动。
 * @param webServer - 宿主 `ctx.webServer` 实例。
 * @param port - 已确认大于 0 的监听端口。
 * @returns 用于拼接配置与站点入口的基地址。
 */
export declare function resolveWebServerOrigin(webServer: unknown, port: number): string;
/**
 * 尝试从宿主获取已鉴权的站点入口；未命中任何入口提供者时返回 `undefined`（由调用方决定等待或回落）。
 *
 * 选择规则（与官方 `dsh-web-app` 及 `dsh-client-remote-connection` 口径一致）：
 *   1. DSH <= 0.2.2 / 独立模式：若 `connection.authenticatedUrl` 为函数，保留 `connection` 接收者直接调用；
 *   2. DSH >= 0.2.3-alpha.2：以 `webServer ?? null` 为 subject 同步 emit `webserver/entry-url`；
 *      只采纳 `open === true` 且与 `origin` 同源的候选，其中优先命中同路径且恰好带单一非空 `token` 参数的条目，
 *      否则退回首条同源 `open === true` 候选。
 * @param ctx - 宿主上下文；`connection`、`webServer` 与 `emit` 均可能缺失。
 * @param origin - 服务器基地址（协议 + authority）。
 * @returns 已鉴权的完整入口；未获取到有效入口时返回 `undefined`。
 */
export declare function tryResolveDesktopSiteUrl(ctx: HostContext, origin: string): string | undefined;
/**
 * 取得宿主提供的完整入口；没有入口提供者时原样返回 `origin`。
 * @param ctx - 宿主上下文；`connection`、`webServer` 与 `emit` 均可能缺失。
 * @param origin - 服务器基地址（协议 + authority），同时用作兜底返回值。
 * @returns 已鉴权的完整入口；未获取到时原样返回 `origin`。
 */
export declare function resolveDesktopSiteUrl(ctx: HostContext, origin: string): string;
