/** 插件行 id（与 cordis.patch.yml 一致） */
export declare const name = "dshpet-dshwe";
/** 需要注入的服务：webServer（路由）+ agentDefaultModel（当前服务商）+ credentials（凭证）+ llm（对话模型调用）+ commands（/balance 斜杠命令）+ connection（旧版 DSH 桌面 Helper 的已鉴权站点 URL；0.2.3+ 改走 webserver/entry-url） */
export declare const inject: string[];
/** 宿主插件主体：注册 `/dsh-pet-dshwe-7340` 前缀路由与斜杠命令（/balance /pet /chat）；ctx 暂用 any（peer 类型包本地不可解析）。 */
export declare function apply(ctx: any): void;
