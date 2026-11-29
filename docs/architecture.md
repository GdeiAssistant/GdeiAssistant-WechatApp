# 微信小程序架构

本文说明小程序的页面组织、服务层、数据源切换和构建约束。功能清单、构建步骤和发布配置见 [`../README.md`](../README.md)，发布细节见 [`deployment.md`](deployment.md)，跨端接口约定见后端仓库的 [`docs/api-conventions.md`](https://github.com/GdeiAssistant/GdeiAssistant/blob/master/docs/api-conventions.md)。

## 1. 上下文

```mermaid
flowchart LR
    Page[页面 / 组件] --> Service[services 服务层]
    Service --> Remote[services/request.js]
    Service --> Mock[mock 适配层]
    Remote --> API[GdeiAssistant API]
    Page --> Store[本地缓存 / Storage]
```

小程序不直接访问学校系统，也不持有服务端密钥。校园数据、登录态和业务写操作都经由后端 API。

## 2. 目录结构

```text
├── app.js / app.json / app.wxss   全局入口、路由与基础样式
├── pages/                         主包页面
├── subpackages/                   校园与社交分包
├── components/                    可复用组件
├── services/                      请求、认证、上传、实时通道与 Mock 适配
├── utils/                         主题、i18n、页面基类、格式化
├── locales/                       6 种语言字典与生成产物
├── custom-tab-bar/                自定义底部导航
├── styles/theme.wxss              明暗主题与 4 套校园主题色
└── tests/                         Node 原生测试
```

新增页面优先放进对应主包或分包，跨页面复用逻辑放 `services/` 或 `utils/`，不要复制请求代码。

## 3. 数据流

1. 页面调用 `services/` 暴露的方法，不直接拼请求 URL。
2. `services/request.js` 统一处理基础地址、Header、JWT、请求 ID、超时和错误。
3. `services/data-source.js` 在 mock 和 remote 之间切换；Mock 模式可免后端跑通主流程。
4. `services/response.js` 归一化返回信封和错误码，页面按稳定错误码分支。

社交实时通道在 `services/social-realtime.js`，认证、重连和登出清理在该模块内完成；服务端契约见 [`social-messaging.md`](https://github.com/GdeiAssistant/GdeiAssistant/blob/master/docs/social-messaging.md)。

## 4. 页面与分包

- 主包放首页、消息、我的等高频入口。
- 校园与社交功能放 `subpackages/`，控制主包体积。
- `custom-tab-bar/` 与 `utils/theme.js` 同步主题和选中态。
- 页面级状态留在页面内；跨页面共享状态通过缓存或服务层，不依赖全局可变对象。

## 5. 国际化与主题

- 文案存放于 `locales/*.json`，通过脚本生成 `locales/messages.generated.js`；修改后运行 `npm run locales:generate` 和 `npm run locales:check`。
- 支持 `zh-CN`、`zh-HK`、`zh-TW`、`en`、`ja`、`ko`。
- 明暗模式和 4 套校园主题色由 `theme.json`、`styles/theme.wxss` 和 `utils/theme.js` 驱动，不要硬编码颜色。
- 主题变量直接维护在 `theme.json`、`styles/theme.wxss` 和 `utils/theme.js`；主仓设计令牌只作为视觉参考，本端没有生成 `design-tokens.wxss` 的脚本。

## 6. 契约

- `config/` 管理接口环境和 mock 开关。
- `tests/` 包含 Mock 路由、主题和 i18n 检查。
- 后端字段变更时，先在后端仓库更新 [`docs/openapi.yaml`](https://github.com/GdeiAssistant/GdeiAssistant/blob/master/docs/openapi.yaml)，再更新本端服务层、页面和契约测试。

## 7. 构建与发布

- 本地检查：`npm ci`、`npm run locales:check`、`npm run lint`、`npm run format:check`、`npm test`、`npm run smoke`。
- 发布配置和上传步骤见 [`deployment.md`](deployment.md)。
- 生产包不允许打开 mock 或指向本地后端。

## 8. 已知约束

- 主包体积受微信限制，新增页面优先放分包。
- 修改 `locales/*.json` 后必须重新生成产物，否则 `npm test` 会失败。
- 页面不能绕过 `services/request.js` 直接发请求，否则会丢失鉴权、请求 ID 和错误归一化。
