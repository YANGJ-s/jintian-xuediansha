# 今天学点啥（知乎黑客松 S3 · 湾区共创季）

> **赛道**：AI × 知识与探索  
> **口号**：那件一直想学的事，还来得及。  
> **一句话主张**：不只告诉你怎么学，还带你走进这个行业，听真实的人怎么说。

本仓库为「**今天学点啥**」前后端一体化（npm workspaces）全栈工程源码。项目以知乎开放平台真实回答、专栏、热榜与待答问题为底座，复用 `ZHIHU_ACCESS_SECRET` 直连知乎直答 **`zhida-fast-1p5`** 实现受控语义精炼与报角一对一原帖追问，承载于「**无框呼吸感复古亚麻实证大报**」双栖界面：先用真实样本分布、培训软文降噪与 10 篇正反交锋墙带你摸清行业/手艺底细（`01–03` 版），再用五维 `0ms` 定制起步表、复古剪报导出与知乎待答问题破冰模板带你走进去（`04–05` 版）。

---

## 核心特性

- **210 篇 100% 真实知乎样本随仓固化（云端冷启动零丢失、零配额秒开）**：
  - **3 大馆藏正刊 135 篇**：做自媒体（46 篇）、学视频剪辑（46 篇）、零基础学吉他（43 篇）；
  - **随仓固化预热实搜基线 75 篇**：笛子（40 篇）+ 学Python（35 篇），固化于 `后端服务/源码/种子数据/预热实搜基线.json`；
  - 所有统计墨条均采用 **Sample-Counted 确定性算比**（Schema 禁填百分比，按 `Citation ID` 命中篇数实时现算），内置**培训机构 / SEO 软文特征降权识别器**与严格价格正则防幻觉校验（绝不把年份/时长误判为费用，无真实金额绝不编造兜底区间）。
- **知乎直答 `zhida-fast-1p5` AI 闭环与开放能力全接入**：
  - **报角批注签 · 问总编（`POST /api/workspace/ask`）**：携带当前课题真实 `[Ck]` 原帖与用户 `04` 版五维条件一对一追问，每条判断标可点击核验的 `[Ck]` 原帖出处，配额耗尽自动回退本地原帖对照；
  - **显性 AI 精炼溯源微标**：报面明示 `知乎直答精炼 / 馆藏校勘 / 预热实搜 / 本地抽取`；
  - **实时热榜与真实待答问题**：实接带 2 小时缓存的 **`GET /api/discover/hot-topics`**（知乎热榜探索切题）与实时新词 **`question_recommendations`**（真实知乎待答问题直达卡）；
  - **轻量回流统计**：落地 **`POST /api/metrics/event`**，并于 `GET /api/health` 输出脱敏聚合观测计数。
- **双栖形态、大厂级微交互与极速性能**：
  - 清晰区隔 **桌面横版单屏 `100vw × 100dvh` 零滚动条**、**手机真机满幅社论级流式早报**（零横向溢出 + 左右轻滑翻版 + `>=48px` 底部拇指导航坞与书房抽屉）、**桌面端竖版掌上样机预览**；
  - 静态资源 WebP 极速瘦身（**5.41MB → ~350KB，-90%+**）、`three` 按需懒加载剥离首屏（移交 HTML 后 `0%` GPU 休眠、无 WebGL 自动降级）、国内直连字体镜像（`fonts.loli.net`）、`React ErrorBoundary` 容错与 URL 双向状态同步；
  - `04` 版支持一键**复制 Markdown 课表 / 导出复古剪报 PNG 卡片**，原帖档案室支持**关键词快速筛查**，全站设 **11 处无刷新 `[换一批]`**。
- **生产级安全与高可用防线**：
  - 统一 **`1600ms` 串行节流队列 + 令牌桶 + `30002`/429 十分钟熔断 + Singleflight 并发防击穿**；
  - **评委体验专席双模自适应**（`DEMO_JUDGE_PASSWORD` 留空一键免密直进，非空弹复古口令核验卡片）；
  - 后端内置 **HMAC 签名会话、`trust proxy`、动态 Cookie `Secure`、Gzip 传输压缩与只读文件系统降级**。

---

## 目录结构

本工程采用 npm workspaces 管理两个英文标准包名子工作区（`jintian-xuediansha-backend` 与 `jintian-xuediansha-frontend`），内部业务模块统一使用中文化清晰命名：

```text
.
├── .dockerignore                             # 容器构建上下文排除清单
├── .env.example                              # 环境变量配置模板（绝不含真实密钥）
├── .gitignore                                # 严密排除 .env、.cache/、node_modules/、dist/
├── Dockerfile                                # 单端口生产镜像构建文件（适配 CloudBase / 云主机）
├── package.json                              # 根工作区调度脚本（dev/build/start/test/typecheck/pack:release）
├── README.md                                 # 本说明文档
├── 前端界面/                                 # workspace: jintian-xuediansha-frontend (React 18 + TS + Vite)
│   ├── index.html                            # 接入国内直连字体镜像（fonts.loli.net）
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts                        # 开发态 /api 代理至 http://localhost:3001，host: true 支持真机调试
│   ├── public/配图/                          # WebP 轻量化 4K 台灯/钢笔写实器物与 1930s 铜版报刊插图
│   └── 源码/
│       ├── 主入口.tsx                        # 整站协调入口、URL 双向同步、ErrorBoundary 与评委双模登录卡片
│       ├── 数据类型/专刊契约.ts               # 前端渲染数据契约
│       ├── 样式与资源/                       # 无框复古亚麻报面 CSS 变量、L1–L5 品牌徽标库、矢量印章图标
│       ├── 状态管理/                         # 专刊数据适配器、五维 0ms 本地定制引擎、三维题材大白话词典
│       ├── 舞台与道具/                       # 胡桃木书桌、懒加载 Three.js 展卷、4K 双器物、书口页签、报角问总编、移动端导航坞与抽屉、四态光标
│       └── 版次页面/                         # 双页对开骨架、对开核验子页与原帖档案室快筛、第 00–05 版（含 04 版剪报 PNG / Markdown 导出）
└── 后端服务/                                 # workspace: jintian-xuediansha-backend (Node >=20 + TS + Express)
    ├── package.json
    ├── tsconfig.json
    └── 源码/
        ├── 服务入口.ts                       # 单端口托管 dist + 全部 /api/* 路由 + Gzip + trust proxy + 回流埋点
        ├── 环境配置.ts                       # .env 加载、DATA_CACHE_DIR 持久卷与脱敏健康自检
        ├── 数据类型/专刊契约.ts               # TopicWorkspace、知乎开放平台与直答追问契约
        ├── 种子数据/                         # 3 大馆藏正刊（自媒体/剪辑/吉他 135 篇）+ 预热实搜基线.json（笛子/学Python 75 篇）
        ├── 接口接入/                         # 知乎开放平台客户端、知乎直答 zhida-fast-1p5 客户端、OAuth & HMAC 会话、限流令牌桶与熔断
        └── 管线/                             # 馆藏与预热加载器、实时检索编排器（Singleflight + 软文降权）、确定性防幻觉校验器
```

---

## 核心 API 接口一览

| 方法与路径 | 用途说明 |
| --- | --- |
| `GET /api/health` | 脱敏健康自检（返回前端静态托管态、知乎凭证/直答就绪位、持久卷状态及脱敏回流统计聚合） |
| `GET /api/quota` | 查询知乎开放平台各接口组自然日剩余配额（查询本身 0 额度消耗） |
| `POST /api/workspace/resolve` | 解析或实时检索课题（210 篇随仓命中 0 损耗秒开；新词走节流 + 软文降权 + 直答精炼 + 防幻觉校验） |
| `POST /api/workspace/ask` | **报角批注签 · 问总编**：携带当前课题 `[Ck]` 原帖与 04 版五维条件直连 `zhida-fast-1p5` 一对一追问（超额自动回退原帖对照） |
| `GET /api/discover/hot-topics` | 获取知乎热榜探索切题灵感（服务端内置 2 小时缓存 + Singleflight 防击穿） |
| `GET /api/auth/zhihu/login` & `callback` | 知乎黑客松专属 OAuth 授权登录与回调（兼容 `authorization_code` 与 64 位 `uid` 无损解析） |
| `POST /api/auth/demo-judge` | 评委体验专席登录（`DEMO_JUDGE_PASSWORD` 留空免密直通，非空触发口令校验并签发 HMAC 会话） |
| `GET/POST /api/progress/checkin` | 读取或写入单步「朱砂核讫章」打卡与五维定制偏好（按会话隔离落盘，只读文件系统自动内存降级） |
| `POST /api/metrics/event` | 轻量记录生态回流交互指标（墨条钻取、原帖跳回、换批探索、破冰复制、剪报导出等） |

---

## 环境变量说明

复制 `.env.example` 为 `.env` 后按需配置（所有密钥严格由服务端读取，绝不打入前端包）：

| 变量名 | 默认值 | 必填 | 用途说明 |
| --- | --- | :---: | --- |
| `NODE_ENV` | `development` | 否 | 运行模式（生产部署设 `production`） |
| `PORT` | `3001` | 否 | 单端口生产服务监听端口 |
| `FRONTEND_ORIGIN` | `http://localhost:5173` | 否 | 开发态 CORS 白名单与公网 OAuth 回调跳转基址（单端口同域部署可按公网域名配置） |
| `ZHIHU_ACCESS_SECRET` | 空 | 实时检索/直答必填 | 知乎数据开放平台 Access Secret（Bearer 鉴权 + 秒级 `X-Request-Timestamp`，可自动复用于知乎直答） |
| `ZHIHU_API_BASE_URL` | `https://developer.zhihu.com` | 否 | 知乎数据开放平台网关地址 |
| `ZHIHU_CLI_BIN` | 空（自动探测） | 否 | 可选本机 `zhihu-cli` 可执行路径 |
| `ZHIHU_OAUTH_APP_ID` | 空 | 启用知乎 OAuth 时必填 | 知乎黑客松赛事后台分配的 OAuth App ID |
| `ZHIHU_OAUTH_APP_KEY` | 空 | 启用知乎 OAuth 时必填 | 知乎黑客松赛事后台分配的 OAuth App Key |
| `ZHIHU_OAUTH_REDIRECT_URI` | `http://localhost:3001/api/auth/zhihu/callback` | 启用知乎 OAuth 时必填 | 须与赛事后台登记的回调地址 100% 一致 |
| `ZHIHU_OPENAPI_BASE_URL` | `https://openapi.zhihu.com` | 否 | 知乎 OAuth OpenAPI 网关地址 |
| `KANSHAN_LLM_BASE_URL` | `https://developer.zhihu.com/v1` | 否 | OpenAI 兼容推理网关（默认直连知乎直答 `/v1`） |
| `KANSHAN_LLM_API_KEY` | 空（自动复用 `ZHIHU_ACCESS_SECRET`） | 否 | 留空直连知乎直答时自动复用 `ZHIHU_ACCESS_SECRET`；接第三方网关时填对应 Key |
| `KANSHAN_LLM_MODEL` | `zhida-fast-1p5` | 否 | 精炼与报角追问所用模型名称 |
| `SESSION_SECRET` | 空（进程临时回退） | 生产推荐 | 32 位以上高熵随机字符串，用于 HMAC 会话 Cookie 签名 |
| `COOKIE_SECURE` | 自动探测（HTTPS/反代下启用） | 否 | 显式控制会话 Cookie 的 `Secure` 属性（`true` / `false` / `auto`，适配 `trust proxy`） |
| `DEMO_JUDGE_ACCOUNT_ENABLED` | `true` | 否 | 是否启用评委体验专席 |
| `DEMO_JUDGE_USERNAME` | `judge_demo` | 否 | 评委体验专席会话标识 |
| `DEMO_JUDGE_PASSWORD` | 空（默认一键免密直进） | 否 | 留空时评委一键免密直通；填入非空口令后前端自动弹出复古口令核验卡片 |
| `DATA_CACHE_DIR` | 空（默认 `后端服务/.cache`） | 否 | 容器持久卷目录路径，统一存放打卡进度、会话状态与实时检索缓存；遇只读卷自动内存降级 |

---

## 本地开发、自动化测试与生产运行

运行环境要求：**Node.js `>= 20.0.0`**、**npm `>= 10.0.0`**。

### 1. 安装依赖与配置环境变量

```bash
cp .env.example .env
npm install
```

（Windows PowerShell 可用 `Copy-Item .env.example .env`。）

### 2. 类型检查与零依赖自动化回归测试

```bash
# 全栈 TypeScript 严格类型校验
npm run typecheck

# 运行零第三方依赖自动化回归测试（覆盖防幻觉校验、价格正则、培训软文降权、样本算比、预热基线与核心网关逻辑）
npm test
```

### 3. 本地前后端热更新联调

```bash
# 同时启动后端（http://localhost:3001）与前端（http://localhost:5173，支持局域网真手机访问）
npm run dev

# 单独启动某一子工作区（使用标准英文包名，兼容 Linux 容器与全平台 npm）
npm run dev --workspace=jintian-xuediansha-backend
npm run dev --workspace=jintian-xuediansha-frontend

# 后端健康与脱敏就绪自检
npm run healthcheck
```

### 4. 单端口生产构建与启动

生产环境无需额外 Nginx 反代，由单个 Express 进程直接托管 `前端界面/dist` 静态产物与 `/api/*` 接口：

```bash
# 1. 编译后端服务并打包前端静态产物
npm run build

# 2. 启动单端口生产服务（等价于 npm run start --workspace=jintian-xuediansha-backend）
npm start

# 3. 浏览器单端口访问完整应用
# http://localhost:3001/
```

---

## Docker 容器部署与一键脱敏打包

### 1. 使用 `Dockerfile` 构建与运行（适配腾讯云 CloudBase / 标准云主机）

```bash
# 构建生产镜像
docker build -t jintian-xuediansha:latest .

# 启动容器（挂载持久卷至 DATA_CACHE_DIR，按需注入环境变量）
docker run -d \
  --name jintian-xuediansha \
  -p 3001:3001 \
  -e NODE_ENV=production \
  -e PORT=3001 \
  -e COOKIE_SECURE=auto \
  -e DATA_CACHE_DIR=/data/cache \
  -e SESSION_SECRET="请替换为32位以上随机串" \
  -e ZHIHU_ACCESS_SECRET="你的开放平台AccessSecret" \
  -v jintian_data:/data/cache \
  jintian-xuediansha:latest
```

### 2. 一键生成脱敏发布包（适配知乎 AiWorks 源码上传）

```bash
# 自动剔除 .env、.cache、node_modules、dist 与本地开发残留，生成可直接上传部署的干净发布包
npm run pack:release
```

---

## 安全与开源合规声明

- `ZHIHU_ACCESS_SECRET`、`ZHIHU_OAUTH_APP_KEY`、`KANSHAN_LLM_API_KEY`、`SESSION_SECRET`、`DEMO_JUDGE_PASSWORD` 仅存放于服务端 `.env` 或云平台环境变量 Secret 中，**严禁写入源码、日志、截图或提交至公开仓库**。
- 评委体验专席会话与真实知乎 OAuth 用户会话、开放平台 Access Secret 物理隔离，绝不互相回退或泄露隐私数据。
- 随仓固化的 **210 篇**知乎样本均合法采集自知乎数据开放平台官方接口并保留原始跳转链接与署名，严守并发频控与原创开源协议（MIT）。
