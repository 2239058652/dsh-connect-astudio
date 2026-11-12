# dsh-connect-astudio

把 AStudio（讯飞）账号里的模型接进 DeepSeek Harness。**微信扫码登录，不需要安装 AStudio 客户端。**

DSH provider 插件的形态与 `dsh-loomy-connect` 一致：模型选择器里多一个 AStudio 分组，插件页有一张卡（登录状态、两份积分、模型表、每日领取），本地起一个 loopback 网关把请求转给 AStudio 的 Responses 网关。

## 它怎么工作

```
微信扫码 → sso.xfyun.cn 拿 uid + ssoSessionId
        → POST auth/bearer-token 换 modelBearerToken（JWT，即客户端的 experimental_bearer_token）
        → GET api/v1/model-manager/models 读官方模型目录
DSH → 127.0.0.1 shim → astronstudio-api-volces-prod/model-gateway/v1/responses (Bearer JWT)
```

- **两套凭据**。`ssoSessionId` + `account_id` 管账号类接口（积分、套餐、每日奖励、模型目录）；`modelBearerToken` 只管推理。后者有效期以月计，过期或 401 时用前者重新换一次。
- **走 Responses 协议**，不是 Chat Completions。请求体基本原样转发，pi-ai 原生支持 `openai-responses`，不需要协议转换。
- **目录必须带 `clientType` / `studioVersion` 头**：不带时后端只回 7 个模型的精简集，带上才是完整 10 个（GLM-5.3、Kimi-K2.8 只在这个集合里）。
- **推理强度**：GLM 系和 Kimi 默认把预算全花在 reasoning 上、可见文本为空，所以 `off` 映射成 `none` 是必要的；档位按目录里该模型声明过的来。

## 安装

```bash
pnpm install
pnpm build            # 产出 lib/，DSH 实际加载这个目录
dsh plugin --profile <你的 profile> add "C:\Users\22390\Desktop\dsh-plugins\dsh-connect-astudio"
```

装完**完全退出 DSH 再重新打开**。然后到 侧栏「插件」→ DSH AStudio Connect，点「用微信扫码登录」。

## 状态

| 能力 | 状态 |
|---|---|
| 微信扫码登录（多账号选择） | 已实现，二维码由宿主取回后内联成 data URL |
| 模型列表 | 官方目录 `/api/v1/model-manager/models`（带 `clientType`/`studioVersion` 头才回完整 10 个） |
| 流式对话 / 工具调用 | 已用真实账号验证：SSE 标准事件流 + `function_call` |
| 两份积分（通用 / 星火） | 已实现，`points/balance` |
| 模型隐藏开关 | 行配置页：勾选/取消，写回 `disabledModels`，立即生效 |
| 输入框积分徽标 | 选中 AStudio 模型时出现，点开才请求积分；含今日 token 用量与调用次数 |
| 每日积分领取 | **自动**：启动后 15 秒一次，之后每天北京时间 0 点自动领；也可手动点按钮。当天领过按钮即变灰不可点 |
| 图片输入 | 未启用（目录里 `input_modalities` 不含 image 的模型只收文本） |
| 上下文窗口 | 取目录里的真实值（1M / 262K / 256K），不再兜底 |

## 已知边界

- **会话来自网页身份**：上游若对网页会话加签名或设备指纹，扫码登录会失效；已保存的会话仍可用到过期。
- **插件调用不扣 AStudio 积分**：积分由客户端按 turn 自报结算，插件不产生 turn。反过来说，插件这条通道也不进账本。
- **模型可用性取决于账号**：目录列出 10 个，实际能不能调由账号决定；被拒时网关回 404 `model_not_found` 或 403，插件原样报出。
- 只验证过 Windows；`ASTUDIO_STATE_DIR` 可改会话文件目录。

## 会话文件

`$DSH_HOME/dsh-connect-astudio/session.json`（默认 `~/.dsh/...`），权限 0600，存
`ssoSessionId`、`accountId`、`modelBearerToken`、昵称。模型 token 不进浏览器、不进日志。

## License

MIT

