# dsh-connect-astudio

把 AStudio（讯飞）账号里的模型接进 DeepSeek Harness。**微信扫码登录，或粘贴 Cookie 登录，不需要安装 AStudio 客户端。**

DSH provider 插件的形态与 `dsh-loomy-connect` 一致：模型选择器里多一个 AStudio 分组，插件页有一张卡（登录状态、两份积分、模型表、每日领取），本地起一个 loopback 网关把请求转给 AStudio 的 Responses 网关。

## 它怎么工作

```
微信扫码 → sso.xfyun.cn 拿 uid + ssoSessionId
        → POST auth/bearer-token 换 modelBearerToken（JWT，即客户端的 experimental_bearer_token）
        → GET api/v1/model-manager/models 读官方模型目录
DSH → 127.0.0.1 shim → astudio-api.xf-yun.com/model-gateway/v1/responses (Bearer JWT)
```

- **两套凭据**。`ssoSessionId` + `account_id` 管账号类接口（积分、套餐、每日奖励）；`modelBearerToken` 管模型目录与推理。后者有效期以月计，过期或 401 时用前者重新换一次。
- **两种登录方式**。微信扫码走 `sso.xfyun.cn` 的扫码接口。手机号验证码登录由 Geetest 保护（`validate = md5(PRIVATE_KEY + "geetest" + challenge)`，`PRIVATE_KEY` 只在服务端），插件无法代过，所以走「粘贴 Cookie」：用户在浏览器登录后交出 `ssoSessionId` + `account_id` 两个值即可，同样能换出 JWT（实测有效期到 2029 年）。
- **走 Responses 协议**，不是 Chat Completions。请求体基本原样转发，pi-ai 原生支持 `openai-responses`，不需要协议转换。
- **目录按 AStudio 3.8.5 桌面身份请求**：带 `clientType` / `studioVersion` / `clientVersion`。实测 3.8.5 下不带版本头只回 6 个模型，3.6.0 回 10 个，3.8.5 才回完整 11 个（新增 `moonshot/kimi-k2.8-preview`）。版本常量在 `src/account.ts`，客户端升级时同步。
- **推理强度**：GLM 系和 Kimi 默认把预算全花在 reasoning 上、可见文本为空，所以 `off` 映射成 `none` 是必要的；档位按目录里该模型声明过的来。

## 安装

```bash
pnpm install
pnpm build            # 产出 lib/，DSH 实际加载这个目录
dsh plugin --profile <你的 profile> add "C:\Users\22390\Desktop\dsh-plugins\dsh-connect-astudio"
```

装完**完全退出 DSH 再重新打开**。然后到 侧栏「插件」→ DSH AStudio Connect，选「用微信扫码登录」或「用 Cookie 登录」。

## 状态

| 能力 | 状态 |
|---|---|
| 微信扫码登录（多账号选择） | 已实现，二维码由宿主取回后内联成 data URL |
| Cookie 粘贴登录（手机号账号） | 已实现，接受完整 Cookie 头 / `authorization` 值 / DevTools 两行 / 登录后 URL |
| 模型列表 | 官方目录 `/api/v1/model-manager/models`（按 3.8.5 桌面身份头请求，完整 11 个） |
| 流式对话 / 工具调用 | 已用真实账号验证：SSE 标准事件流 + `function_call` |
| 两份积分（通用 / 星火） | 已实现，`points/balance` |
| 模型隐藏开关 | 插件页模型表最后一列直接勾选；也可在行配置页操作。落在插件自己的 `~/.dsh/.astudio-models.json`（不写 `cordis.patch.yml`），保存后广播 `llm/models-updated`，选择器立即刷新 |
| 输入框积分徽标 | 选中 AStudio 模型时出现，点开才请求积分；含今日 token 用量与调用次数 |
| 每日积分领取 | **自动**：启动后 15 秒一次，之后每天北京时间 0 点自动领；也可手动点按钮。当天领过按钮即变灰不可点 |
| 图片输入 | 按目录的 `input_modalities` 是否含 `image` 开放：3.8.5 的 11 个模型里只有 `moonshot/kimi-k2.8-preview`、`xdeepseek-flash-in` 两个。`supports_image_detail_original` 在 3.8.5 对 11/11 都是 `true`，不能当能力位用 |
| 上下文窗口 | 取目录里的真实值（1M / 262K / 256K），不再兜底 |

## 计费：为什么不扣积分

**实测结论：插件调模型不扣 AStudio 积分。**

2026-11-12 实测，V4-Flash 连发两轮（237 + 210 tokens），前后余额都是 6191，`activityBalance` 也没动，等 8 秒复读仍是 6191。

原因是积分**不在模型网关上扣**。客户端日志显示扣费是一个独立调用：

```
[turn-points] turn billing request started
  requestUrl="https://astronstudio-api-volces-prod.xf-yun.com/v1/billing/turns/complete"
[acode] turn billing operation succeeded chargedPoints=2
  deductions=[{ assetCode: 'GENERAL_POINTS', amount: 2 }]
```

桌面端的 acode 运行时在**一轮对话结束后**带着 `turnId` 和历史记录自报用量，服务端据此跑 `DirectPointsGateway.settle()` 记账。插件不产生 turn，也不调用那个接口，所以网关只认 token、不认积分。

三点必须知道：

1. **不等于免费**：上游 token 照常消耗，只是不进 AStudio 那本账。
2. **这是通道特性，不是漏洞设计**：上游随时可以把计量下沉到网关（改成按 uid / token 记账），那天起这条通道会立刻开始扣费，插件不需要改任何代码。
3. **不要试图「补上报」**：`turnId` / `thread_id` / `call_ids` 只有 acode 运行时能产出，拼一份假的只会进审计表。

## 已知边界

- **会话来自网页身份**：上游若对网页会话加签名或设备指纹，扫码登录会失效；已保存的会话仍可用到过期。
- **手机号验证码登录不能自动化**：`send-verify-code` 要求 Geetest 三参数，服务端真校验（乱填返回 `code: 20009 geetest verify failed`）。`validate` 的密钥只在服务端，插件无法代算，因此这条路径只能粘贴 Cookie。
- **模型可用性取决于账号**：目录列出 11 个，实际能不能调由账号决定；被拒时网关回 404 `model_not_found` 或 403，插件原样报出。
- **Kimi-K2.8 不可用**：能调通、有 usage，但只输出 reasoning，`output_text` 恒为空（各种 effort / max_output_tokens 都试过）。建议在插件页模型表里直接取消勾选。
- 只验证过 Windows；`ASTUDIO_STATE_DIR` 可改会话文件目录。
- **发图要带全图片预算字段**：profile 是手工构造的，不走宿主 `resolveProfiles()`；DSH 0.2.3 起读的 `maxImageBytes` 与 `requestImageBudgetCount`、0.3.0 起读的 `maxRequestImages`（50）与 `imageOffloadCountQuantum`（10）都写在 `src/adapter.ts` 的 profile 里（除数 4、单图上限 1 MiB）。漏掉 `requestImageBudgetCount` 会让单图上限算成 `NaN`，带图请求报 `Image request maxImageBytes must be a positive integer.`（`INVALID_ATTACHMENT_REF`）；漏掉 `maxRequestImages` 则计数不设上限。当前单请求字节预算是 20 MiB，满额图约 14 张后会触发宿主卸载旧图，`maxRequestImages` 只在图片更小时起作用。

## 会话文件

`$DSH_HOME/dsh-connect-astudio/session.json`（默认 `~/.dsh/...`），权限 0600，存
`ssoSessionId`、`accountId`、`modelBearerToken`、昵称。模型 token 不进浏览器、不进日志。

## License

MIT
