# xxt.js

> 学习通手机考试参数自动获取与 UI 控制面板

`xxt.js` 是一个单文件 Tampermonkey 用户脚本，用于研究学习通 Web 端、Android JSBridge、UA 生成规则、端侧签名和考试页面限制之间的完整链路。

当前版本：`v4.4`  
脚本作者：`Baiyang521`  
运行时机：`document-start`

> [!CAUTION]
> 本项目仅用于技术学习、协议分析和端侧安全研究，不主张在真实考试中使用。
>
> 1. 脚本只能影响浏览器和页面侧状态，无法控制服务端判分、行为分析、摄像头抓拍、录屏或人工监考。
> 2. 学习通接口、页面脚本和客户端版本会变化，协议实现不保证长期有效。
> 3. 请遵守学校、教师和平台规定，不要提交真实试卷，不要把别人的登录会话用于研究。

## 功能概览

| 模块 | 功能 |
| :--- | :--- |
| UA 伪装 | 生成 Android 学习通 UA，覆盖 `navigator` 与 `userAgentData` |
| 页面上下文 | 读取全局词法绑定、`preEnter`、`jsBridge` 和 `TestRelationInfo` |
| JSBridge Hook | 接管 `postNotification`、`trigger`、`bind` 和 Android bridge |
| 端侧签名 | RSA-1024/SHA-256 生成 `paramToken`，MD5 生成 `signToken` |
| SSO 凭据 | 用当前会话换取 `clientId`，解出 `cid/sc/_t` 并保持会话一致 |
| 入口处理 | 验证码回调、反调试、版本检测和 `#start` 事件兜底 |
| 页面限制处理 | 输入法提示、录屏状态、UEditor 粘贴和焦点事件处理 |
| 参数扫描 | 从 URL、DOM、内联脚本、fetch 与 XHR 中提取考试参数 |
| 控制面板 | 展示参数、SSO 状态、签名结果、UA 和运行日志 |

## 项目结构

```text
xxt/
├─ xxt.js          # Tampermonkey 用户脚本主文件
├─ .gitignore      # 忽略 APK 解包目录与系统文件
└─ xxt/            # 本地 APK 解包分析材料，不参与脚本运行
```

`xxt/` 目录包含 Android APK 解包后的 `classes*.dex`、资源文件和原生库，只用于分析 UA、私钥、桥协议和客户端行为。脚本本身不依赖该目录，且该目录可能包含受版权或敏感材料约束的文件，不应公开分发。

## 环境要求

- Chrome、Edge 或其他 Chromium 系浏览器
- Tampermonkey
- 能修改 HTTP 请求头的浏览器扩展，例如 Header Editor、ModHeader 或 User-Agent Switcher
- 可用的学习通登录会话
- 可选：Node.js，用于执行 `node --check xxt.js` 语法检查

脚本使用了以下元数据权限：

| 权限 | 用途 |
| :--- | :--- |
| `GM_getValue` | 读取 UI 状态和持久化设备码 |
| `GM_setValue` | 保存 UI 状态和持久化设备码 |
| `GM_registerMenuCommand` | 注册 Tampermonkey 菜单命令 |
| `GM_xmlhttpRequest` | 访问 SSO 接口换取会话凭据 |
| `unsafeWindow` | 读写页面主世界的桥对象和页面函数 |
| `@connect sso.chaoxing.com` | 允许脚本请求学习通 SSO 域名 |

## 安装

1. 安装 Tampermonkey。
2. 在 Tampermonkey 中创建新脚本。
3. 将 `xxt.js` 的全部内容粘贴到编辑器中并保存。
4. 首次运行并请求 SSO 时，允许脚本访问 `sso.chaoxing.com`。
5. 安装一个能够修改实际 HTTP 请求头的扩展，并按下一节配置请求头。

脚本当前包含较多 `@match` 规则，部分域名属于学习通接入或轮换使用的教学平台。如果只在特定站点研究，建议在本地副本中按需缩减匹配范围。

## 请求头配置

`xxt.js` 可以修改网页中 JS 读取到的 `navigator.userAgent`，但无法直接修改浏览器真正发送的 HTTP `User-Agent`。请求头扩展需要与脚本面板保持同步：

```http
User-Agent: <从面板复制的完整伪装 UA>
X-Requested-With: com.chaoxing.mobile
```

配置完成后，在开发者工具的 Network 面板检查任意一个目标站点请求，确认请求头中的 `User-Agent` 已经变化。若请求头仍是桌面浏览器 UA，UA 伪装、版本门和 SSO 会话都可能出现异常。

不要手工拼凑版本号。脚本生成的 `versionName`、`versionCode`、`agentCode` 和渠道字段需要保持同一套环境。

## 使用流程

1. 确认 Tampermonkey 中的 `xxt.js` 已启用，并完成请求头扩展配置。
2. 登录学习通，进入目标课程的考试列表或考试入口页。
3. 等待脚本注入完成，右下角会出现可拖动的辅助按钮。
4. 打开控制面板，在“参数”页确认 `courseId`、`classId`、`cpi`、`enc`、`openc` 和 `taskrefId` 是否读取完整。
5. 查看“进考签名 (cid/sc)”状态。显示“已就绪”说明 SSO 已返回并解包成功。
6. 点击“生成并复制手机端网址”，打开生成的手机端入口，确认 JSBridge 已 Hook。
7. 点击开始考试并完成验证码。验证码结果只能提交一次，不要手动重复触发页面回调。
8. 进入答题页后，脚本会根据页面变化重新应用输入法、粘贴和监控相关处理。

`enc` 通常具有时效性。如果页面等待过久后参数失效，应返回考试入口重新扫描，不要继续使用旧链接。

## 控制面板

脚本通过 Shadow DOM 创建独立 UI，避免被页面样式覆盖。可以从 Tampermonkey 菜单打开或收起面板，也可以拖动悬浮按钮。

### 参数页

- 当前页面参数：`courseId`、`classId`、`cpi`、`enc`、`openc`、`taskrefId`
- 重新扫描参数
- 生成并复制手机端 `task-exam` 地址
- SSO 状态、`cxcid`、`sc`、签名次数和最近一次签名结果
- 最近 `paramToken` 和 `signToken` 摘要
- 伪装 UA 与复制按钮
- 最近运行日志

### 操作页

- Hook JSBridge：重新安装桥接 Hook
- 绕过版本检测：等待并接管 `preEnter`
- 启用防监控绕过：在答题页执行页面侧处理
- 重新获取 `cid/sc`：强制刷新当前会话凭据
- 查看签名、SSO、验证码、反调试和防监控状态

### 关于页

展示脚本版本、签名说明和请求头注意事项。

## 核心实现

### 1. UA 与设备伪装

脚本使用 Android 13、Pixel 7、学习通 7.0.6 的一套环境，生成 32 位十六进制设备码并持久化保存。

UA 结构包含：

```text
httpAgent + " (schild:" + hash + ")" + suffix
```

其中 `hash` 由固定盐值和版本后缀计算得到，`suffix` 包含机型、语言、包名、版本名、版本码、`agentCode`、渠道和设备码。脚本同时覆盖 `navigator.userAgent`、`appVersion`、`platform`、`maxTouchPoints` 和 `userAgentData`。

### 2. JSBridge Hook

脚本同时接管 `window.jsBridge` 和 `window.androidjsbridge`，把设备强制为 `android`：

```js
bridge.device = "android";
bridge.isReady = true;
```

`postNotification` 会被包装为本地响应入口，`trigger` 和 `bind` 也会在考试页进行包装。关键协议包括：

| 协议 | 作用 |
| :--- | :--- |
| `CLIENT_FORM_SIGN` | 计算考试入口所需的端侧签名 |
| `CLIENT_DEVICE_ID` | 返回稳定设备标识 |
| `CLIENT_CHECK_URL_TYPE` | 返回 URL 检查结果 |
| `CLIENT_LIMIT_KEYBOARD` | 返回输入法检查通过 |
| `CLIENT_SCREEN_MONITOR_STATUS` | 返回录屏状态 |
| `CLIENT_WEB_LIFECYCLE` | 处理前后台和生命周期相关回调 |

脚本会等待页面注册 `callbackDict["CLIENT_FORM_SIGN"]` 后再回包，并且只调用一次 `trigger`，避免一次性验证码或跳转逻辑被执行两次。

### 3. 端侧签名

`CLIENT_FORM_SIGN` 收到 `data` 后执行两类签名：

```text
paramToken = RSA-1024 / PKCS#1 v1.5 / SHA-256(data)
signToken  = MD5(byteSort(data + paramToken + cxtime + cxcid) + sc)
```

`paramToken` 的明文按 UTF-8 字节序排序，键和值直接拼接，不添加分隔符；`null` 按空字符串处理，小数使用 `%.17g` 风格。`signToken` 额外绑定 `cxtime`、当前会话的 `cxcid` 和会话密钥 `sc`。

### 4. SSO 与 cid/sc

脚本使用内置 RSA 公钥加密设备信息，按 117 字节分块后提交到：

```text
https://sso.chaoxing.com/apis/login/userLogin4Uname.do?_from=passport
```

服务端返回的 `clientId` 会被反解为 `{ cid, sc, _t }`。脚本在签名前检查 Cookie 中的 `sso_t` 与 `_t`，发现会话变化后清除旧凭据并重新请求，避免跨账号或跨登录会话复用。

### 5. 入口页、验证码与版本检测

- 在运行前清理 `debugger` 并跳过纯调试定时器。
- 接管 `cx_captcha_function`，记录一次性 `validate`，同时继续调用原始回调。
- 把 `confirmEnterPop` 包装为直接调用 `preEnter`。
- 在捕获阶段监听 `#start` 的 `click` 和 `tap`，兼容页面重新绑定事件的情况。
- 用 500ms 时间窗避免重复调用 `preEnter`。
- 持续清理开始按钮上的 `aria-hidden`。

### 6. 输入法、粘贴与页面监控

- 对 `CLIENT_LIMIT_KEYBOARD` 的回包统一设置 `result: 1`。
- 对 `CLIENT_SCREEN_MONITOR_STATUS` 设置 `result: 1` 和 `status: 1`。
- 清空 UEditor 的 `beforepaste` 监听，并关闭相关粘贴限制选项。
- 解绑 `CLIENT_WEB_LIFECYCLE` 与 `CLIENT_SCREEN_MONITOR`。
- 将部分切屏、快照和监控日志函数替换为空函数。
- 拦截 `visibilitychange`、`blur`、`focus` 冒泡，并固定页面可见状态。
- 通过 `MutationObserver` 与 500ms 定时维护，在 SPA 重渲染后重新应用。

这些操作仅影响页面侧逻辑，不代表服务端没有记录考试行为。

### 7. 参数扫描与入口地址

脚本从以下来源收集 `courseId`、`classId`、`cpi`、`enc`、`openc` 和 `taskrefId`：

- 当前 URL
- 表单输入和 data 属性
- 页面链接、`onclick`、`data-url`
- 内联脚本和 `TestRelationInfo`
- `fetch` 与 `XMLHttpRequest` 响应

生成的手机端入口格式：

```text
https://mooc1-api.chaoxing.com/exam-ans/exam/phone/task-exam
  ?taskrefId=<taskrefId>
  &courseId=<courseId>
  &classId=<classId>
  &ut=s
  &cpi=<cpi>
```

## 启动顺序

脚本在 `document-start` 阶段依次安装：

1. UA 伪装
2. 页面主世界 Helper
3. 反调试处理
4. 验证码回调
5. 输入法桥接处理
6. JSBridge Hook
7. `aria-hidden` 清理
8. `fetch` 与 XHR 参数监听

`DOMContentLoaded` 后创建 UI、预加载 SSO 凭据、扫描参数，并启动定时维护。脚本通过 `MutationObserver`、`popstate` 和 `hashchange` 适配 SPA 页面切换。

## 排错

| 现象 | 常见原因 | 检查方式 |
| :--- | :--- | :--- |
| `访问异常（请升级学习通APP最新版本）` | 实际请求头未改、UA 不一致、`cid/sc` 为空或会话不同源 | 检查 Network 请求头和面板中的 SSO 状态 |
| 点击开始没有反应 | JSBridge 未 Hook、`device` 仍为 `ios`、回调尚未注册 | 查看操作页的“JSBridge”状态和日志 |
| `安全验证不通过，请重新验证` | `CLIENT_FORM_SIGN` 重复触发、验证码 `validate` 被复用 | 检查签名次数、`trigger` 日志和验证码回调 |
| 输入法提示反复出现 | 只处理了主动回包，没有处理所有 `trigger`/`bind` 路径 | 确认考试页的输入法绕过已启用 |
| SSO 一直不可用 | 未授权 `@connect`、当前 Cookie 会话无效、跨域失败 | 查看 GM 请求和 fetch 回退日志 |
| 切题后限制恢复 | SPA 重渲染覆盖监听 | 确认 `MutationObserver` 与定时维护仍在运行 |
| 参数缺少 `taskrefId` | 任务信息只在脚本或网络响应中出现 | 打开 Network 面板并重新进入考试入口 |
| `paramToken` 已生成但服务端拒绝 | 键排序、浮点格式化、`sc` 或 `cxcid` 不一致 | 使用已知输入逐字节对照签名明文 |
| 请求中 `_signcode=3` 且签名为空 | 原生环境证书校验失败，没有真正签名 | 检查代理、证书和注入环境 |

## 开发与验证

项目没有构建步骤和 npm 依赖，核心代码都在 `xxt.js` 中。

语法检查：

```bash
node --check xxt.js
```

修改后建议至少确认：

- Tampermonkey 能在 `document-start` 阶段加载脚本。
- 页面没有 CSP、CORS 或 `unsafeWindow` 相关报错。
- 控制面板日志中 JSBridge、SSO 和签名状态是否符合预期。
- 生成的 `task-exam` 参数是否完整。
- 刷新、SPA 跳转和题目切换后 Hook 是否仍生效。

协议和页面结构变化较快，无法仅靠静态检查确认功能可用，需要在隔离测试环境中进行人工验证。

## 安全与隐私

1. `xxt.js` 中包含从客户端 APK 提取的签名私钥，不得上传公开仓库、网盘、群文件或博客正文。
2. `xxt/` 是本地 APK 解包材料，已被 `.gitignore` 忽略，不要强制添加到版本控制。
3. 不要在截图、日志或 issue 中暴露完整 `clientId`、`cid`、`sc`、`paramToken`、`signToken`、Cookie 或 `sso_t`。
4. 不要跨账号或跨登录会话复用 `cid/sc`。
5. 脚本会请求 `sso.chaoxing.com`，安装前应确认信任脚本内容和当前运行环境。
6. 不要将脚本用于真实考试、代考、付费服务或任何违反学校规定的行为。

## 已知限制

- 只处理浏览器端可见状态，无法绕过服务端行为分析和人工监考。
- 无法控制摄像头抓拍、录屏、屏幕录制和平台侧风险控制。
- 页面函数名、桥对象结构和签名口径可能随学习通客户端更新而变化。
- 真实 HTTP `User-Agent` 仍需外部扩展修改。
- 输入法和粘贴处理只对当前页面生效，SPA 重建后需要重新应用。
- 浏览器控制台、代理或证书环境可能导致原生侧拒签，不能把空签名请求当作可用样本。

## 参考项目与资料

- [LEN5010 - JSBridge Hook 与 UA 伪装](https://len5010.me/2025/12/14/chaoxing_pc_ua/)
- [Mr哥达 - 学习通 Web 端参加手机考试](https://www.mrgeda.top/blog/477)
- [qcxs/chaoxing - 超星学习通修改教程](https://qcxs.github.io/chaoxing/)
- [JSBridge 原理分析](https://juejin.cn/post/6844903585268891662)

## 分发限制

本项目为私人研究项目，不开放源代码，也不提供公开下载或再分发许可。

未经作者明确许可，不得复制、上传、转载、出售、打包分发 `xxt.js`、签名私钥或 `xxt/` 目录中的任何分析材料。
