# 打包发布流程（更新方案）

> 目标：每次发新版，按本方案一条命令打包，产物和当前 Release 完全一致，可直接上传 GitHub。
> 以后只要对 AI 说「按 docs/RELEASE.md 打包发布 vX.Y.Z 并上传」即可。

## 一、产物（和当前 Release 一致）

打包输出目录（`--out`）会生成：

| 文件 | 说明 |
|---|---|
| `SurfCore-main-v<版本>.zip` | 主包：插件 + 主包数据模板 + 当前音色权重 + qq-ai-sing + overlays + docs/recipes + 安装/导入/卸载脚本 + 三份 txt + 预览 + manifest |
| `SurfCore-baimi-data-pack.zip` | 白米数据整包（AES-256 加密，可选；`--skip-data-pack` 跳过） |
| `SurfCore-docs-v<版本>.zip` | 文档：使用说明.txt / 插件介绍.txt / 内容清单.txt（UTF-8 文件名） |
| `release-manifest.json` | 版本 / tag / commit / 附件大小 + sha256（发布脚本读取） |

Release 附件名固定：
- `SurfCore-main-v<版本>.zip`
- `SurfCore-baimi-data-pack.zip`
- `SurfCore-docs-v<版本>.zip`

## 二、打包前准备

1. 代码已改完、脱敏检查通过（脚本会自动检查 QQ 号/群号/本机用户名/密码提示等敏感内容，具体规则见 `scripts/build-portable-package.mjs`，发现即中止）。
2. **工作树干净**：默认要求 `git status` 干净（未提交改动会被拒绝打包，防止没测过的改动混进发布包）；确实要临时打包时加 `--allow-dirty`。
3. 版本号：先改 `package.json` 的 version 并提交，再 `--version x.y.z`（与 package.json 一致）；版本号不一致时脚本会写回 `package.json` 并警告（manifest.commit 记录的是当时 HEAD，不含这次改动）。
4. 数据包密码：环境变量 `SURFCORE_DATA_PASSWORD` 或 `--data-password`（不要写进仓库/文档）。
5. 本机路径（按需覆盖）：
   - `--data`：数据目录（默认 `%USERPROFILE%\.dsh\surfcore-unified`）
   - `--sing-runtime`：唱歌运行时（默认 `D:/sing-runtime`）
   - `--qq-sing`：qq-ai-sing 仓库（默认 `<仓库>/../qq-ai-sing`）
6. 测试：默认先跑 `node tests/run-all.mjs`（当前 63/63，含 import 完整性、路径契约与打包产物 fixture 测试）；`--skip-tests` 可跳过。
7. 确认数据包/权重等本机素材存在：
   - `D:\sing-runtime\RVC\assets\weights\klee_full.pth`
   - `D:\sing-runtime\RVC\logs\klee_full\added_IVF6549_Flat_nprobe_1_klee_full_v2.index`
   - `<数据目录>\runtime\voice-runtime\models\unified-voice-v3\{unified-voice-v3-e10.ckpt, unified-voice-v3_e8_s520.pth}`

## 三、一键打包

```powershell
cd C:\Users\你\surfcore-unified

$env:SURFCORE_DATA_PASSWORD = '数据包密码'
node scripts/build-portable-package.mjs `
  --out "D:\下载\_release" `
  --version 0.1.3 `
  --data "C:\Users\你\.dsh\surfcore-unified" `
  --sing-runtime "D:\sing-runtime" `
  --qq-sing "C:\Users\你\qq-ai-sing"
```

输出目录会生成上表 4 个文件；控制台会打印附件大小和下一步上传命令。

**发布自检（推荐）**：`node scripts/release-check.mjs --out "D:\下载\_release" --version 0.1.3 ...`（参数同 build）会打包并自动校验：manifest 的版本/tag/commit、附件大小与 sha256、主包条目齐全（含 `plugin/src/identity-guard.js`）、主包 `plugin/package.json` 版本、模板 `state.db` 为空库且敏感串 0 命中、文档包 3 个文件。也可以 `--verify-only` 只校验已有产物。

可选参数：
- `--skip-data-pack`：不生成数据包（数据没变/不需要时）
- `--skip-tests`：跳过测试
- `--skip-sanitize-check`：跳过脱敏检查（不推荐）

## 四、发布到 GitHub

先提交并 push 代码（release-manifest 里记录了 commit）：

```powershell
git add -A
git commit -m "release: v0.1.3"
git push
```

然后上传（脚本自动创建/更新 tag `v<版本>`、Release、删除同名旧附件并上传新附件）：

```powershell
node scripts/publish-release.mjs --dir "D:\下载\_release" --version 0.1.3
```

- 凭据：环境变量 `GH_TOKEN` / `GITHUB_TOKEN`，没有则用本机 `git credential fill`（之前授权过即可）。
- 可选：`--dry-run` 只打印计划；`--notes <file>` 用自定义 Release 说明。
- 脚本会检查 release-manifest 里的 commit 是否已 push 到远端，未 push 会报错。

## 五、发布后检查

1. 打开 Release 页面，确认 3 个附件都在、大小正确；
2. 确认 Release 说明里的版本号/文件名正确；
3. README 的下载链接（如版本号变化，需更新 `README.md` 里的 Release 链接 / 附件名）；
4. 如需同步文档：`SurfCore-docs-v<版本>.zip` 已自动包含 `packaging/docs/` 下的三份 txt；
5. 标签 `v<版本>` 指向本次 commit。

## 六、注意事项

- **脱敏**：不要往仓库里写真实 QQ 号、群号、密码、本机路径；文档里不要出现密码提示。
- **数据包密码**：只从环境变量/参数传入，不写进脚本、README、Release 说明。
- **主包 `state.db`**：模板来自 `--data` 指向的数据目录，但打包时会清空 `messages` / `outbox` / `events` / `conversations` / `kv` / `usage_daily` 只留空表结构，并扫描整个主包产物（文本文件 + state.db）里的敏感串（QQ 号/本机用户名/昵称等），命中即中止；本机聊天记录不会进公开主包。
- **插件文件清单**：主包 `plugin/` 的文件集合从 `package.json` 的 `files` 清单派生（+ `tests`/`eval`/`scripts`），不再手写目录白名单，避免漏 `src` 这类目录。
- **版本号**：`package.json`、tag、主包文件名、docs 文件名保持一致（脚本会自动同步 package.json 与主包内 plugin/package.json）。
- **主包 zip 文件名**：固定 `SurfCore-main-v<版本>.zip`；数据包固定 `SurfCore-baimi-data-pack.zip`；docs 固定 `SurfCore-docs-v<版本>.zip`。
- **安装脚本**：`packaging/` 下的 `安装.ps1` 支持两种方式：① 主包 zip 与安装脚本同目录（脚本解压）；② 已解压主包目录里直接运行 `安装.bat`（脚本检测当前目录）。改脚本后记得同步中文副本（`安装.ps1` / `导入数据整包.ps1` / `卸载.ps1`，UTF-8 BOM）。
- **中文文件名**：主包 zip 用 Windows `tar.exe` 打包（GBK 文件名，Windows 正常）；docs zip 用脚本内置 zip 写入器（UTF-8 文件名）。

## 七、以后对 AI 的说法

> 按 `docs/RELEASE.md` 的打包发布流程，打包 v0.1.3 并上传 GitHub。

AI 会：跑测试 → 打包到输出目录 → `git commit/push` → `publish-release.mjs` 上传 → 汇报 Release 链接和附件。
