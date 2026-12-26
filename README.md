# 广东二师助手 · 微信小程序

广东第二师范学院校园助手的微信小程序客户端，基于原生小程序框架开发，覆盖教务查询、校园卡、社区生活、资讯与个人中心。

这个仓库只有小程序前端。数据来自 [GdeiAssistant 后端](https://github.com/GdeiAssistant/GdeiAssistant)，本仓库不包含服务端代码。项目由学生维护，不是学校官方服务。

## 功能模块

| 模块 | 内容 |
| --- | --- |
| 教务查询 | 课表、成绩、四六级、考研、空教室、馆藏图书、教学评价 |
| 校园生活 | 校园卡查询与挂失、宿舍电费、二手交易、失物招领、表白墙、校园树洞、全民快递、卖室友、话题、拍好校园 |
| 社区 | 八个社区模块共用列表、详情、发布和“我的”页面（`communityList` / `communityDetail` / `communityPublish` / `communityCenter`）；详情页和用户主页可以举报 |
| 消息 | 私信、系统公告和互动消息；公告与互动消息可以全部标为已读 |
| 个人中心 | 外观（浅色 / 深色 / 跟随系统、字号、6 种语言）、账号与隐私设置、意见反馈 |

课表在后端无法给出当前教学周（返回 `week: 0`）时显示“全部周次”：周次选择器多出“全部周次”一项，列表包含本学期全部课程；首页的课程卡片此时显示“课表暂时无法获取”。

登录页只有账号、密码和授权勾选，没有学校选择；是否支持某所学校取决于后端为该账号提供的数据。小程序无法向学校页面注入脚本，所以设备端课表导入和免登录本地模式只在 Android 与 iOS 客户端提供，小程序不支持。

## 技术栈

- 微信小程序原生框架，不依赖第三方组件库
- Promise 风格服务层（`services/`）
- `mock` / `remote` 双数据源切换（Mock 模式可免后端运行全部主流程）
- 6 种语言国际化（`zh-CN`、`zh-HK`、`zh-TW`、`en`、`ja`、`ko`）与自定义底栏（`custom-tab-bar/`）

## 主题与设计系统

与 Web 使用同一套岭南风景设计，规则见 [docs/design.md](docs/design.md)：

- **标题栏**：全部页面自绘标题栏，天空铺到状态栏和胶囊按钮后面，标题旁有一座岭南地标。
- **浅色与深色**：可手动选择，也可跟随系统；首页的风景会随之切换为白天或夜晚。
- **多语言同步**：界面词条存放于 `locales/*.json`，通过脚本编译至 `locales/messages.generated.js`；修改文案后需重新生成并校验。
- **颜色**：由 [主仓](https://github.com/GdeiAssistant/GdeiAssistant#设计系统)的设计令牌生成，保存在 `styles/design-tokens.wxss`。

## 界面预览

以下图片由页面代码和演示（Mock）数据渲染而成，状态栏与胶囊按钮为示意：首页、登录、课表、失物招领、消息和“我的”。

<p align="center">
  <img src="assets/screenshots/wechat-home-light.png" alt="微信小程序首页截图" width="260" />
  <img src="assets/screenshots/wechat-login-light.png" alt="微信小程序登录页截图" width="260" />
  <img src="assets/screenshots/wechat-schedule-light.png" alt="微信小程序课表截图" width="260" />
</p>

<p align="center">
  <img src="assets/screenshots/wechat-lostfound-light.png" alt="微信小程序失物招领截图" width="260" />
  <img src="assets/screenshots/wechat-messages-light.png" alt="微信小程序消息截图" width="260" />
  <img src="assets/screenshots/wechat-profile-light.png" alt="微信小程序“我的”截图" width="260" />
</p>

## 工程目录

```text
├── app.js / app.json / app.wxss   全局入口、路由与基础样式
├── styles/theme.wxss              浅色与深色主题变量
├── custom-tab-bar/                自定义底部导航栏
├── pages/                         19 个主包页面
├── subpackages/                   15 个校园与社交分包页面（另有 `mock`、`location` 两个入口分包）
├── services/                      业务数据请求与 Mock 适配层
├── utils/                         主题切换、页面基类、格式化等工具
├── locales/                       6 种语言字典及生成产物
├── mock/                          Mock 数据与处理器
├── tests/                         Node 原生测试（含主题、i18n 与 Mock UI）
└── scripts/                       词条生成、结构冒烟与微信上传脚本
```

## 快速开始

### 环境要求

- 微信开发者工具
- 小程序基础库 `>= 2.32.3`
- Node.js `24.14.1`（与 `.nvmrc` 和 CI 一致）

### 本地运行

1. 使用微信开发者工具导入项目根目录。
2. 检查 `config/index.js` 中的接口环境与 `mock` 开关配置。
3. 编译并预览。

### 本地检查

```bash
npm ci
npm run locales:check
npm run lint
npm run format:check
npm test
npm run smoke
```

`npm test` 会先校验 `locales/` 与生成的 `locales/messages.generated.js` 是否一致；更新 `locales/*.json` 后请运行 `npm run locales:generate`。

## 部署说明

微信小程序发布与上传配置详见 [`docs/deployment.md`](docs/deployment.md)，社交与私信共享契约见 [GdeiAssistant 社交架构契约](https://github.com/GdeiAssistant/GdeiAssistant/blob/master/docs/social-messaging.md)。

## 相关仓库

- 后端与 Web 主仓：<https://github.com/GdeiAssistant/GdeiAssistant>
- Android 客户端：<https://github.com/GdeiAssistant/GdeiAssistant-Android>
- iOS 客户端：<https://github.com/GdeiAssistant/GdeiAssistant-iOS>

## 参与贡献

见 [CONTRIBUTING.md](CONTRIBUTING.md) 与组织行为准则 [CODE_OF_CONDUCT.md](https://github.com/GdeiAssistant/.github/blob/main/CODE_OF_CONDUCT.md)。安全问题请按 [SECURITY.md](SECURITY.md) 处理，不要在公开 Issue 里贴真实账号、验证码或密钥。

## 免责声明

本项目不代表学校官方服务。面向用户的协议、隐私政策和功能风险提示，以小程序内「关于」「隐私」「校园凭证」「二手」「跑腿」「失物招领」等页面展示的内容为准，本 README 不替代这些正文。

生产部署前，请自行确认校园凭证处理、第三方服务启用情况、日志脱敏、密钥管理、传输加密和商标使用边界。校园凭证相关的授权、撤回、删除和快速认证依赖后端支持，部署衍生版本前先确认后端的加密、授权持久化和删除行为已正确配置。

## 许可证

[Apache License 2.0](LICENSE) · [NOTICE](NOTICE) · [TRADEMARK.md](TRADEMARK.md)。
