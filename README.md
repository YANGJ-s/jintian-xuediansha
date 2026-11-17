# 今天学点啥 · 网站源代码

> 口号：**那件一直想学的事，还来得及。**  
> 赛道：知乎黑客松 S3 · **AI × 知识与探索**

本目录为「今天学点啥」前后端一体化（npm workspaces）工程根目录，严格对齐 [网站设计方案.md](../../07_素材/设计稿/网站设计方案.md) 与 [知乎开放平台与技术指南摘要.md](../../00_赛事资料/知乎开放平台与技术指南摘要.md)。版本管理约定见上一级 [版本管理说明.md](../版本管理说明.md)。

## 目录结构（中文化业务命名规范）

```text
02_可运行Demo/源代码/
├── .gitignore                        # 忽略 node_modules/、dist/、.env 等敏感与构建产物
├── .env.example                      # 环境变量配置模板（绝不含真实密钥）
├── package.json                      # npm workspaces 根调度脚本
├── 前端界面/                         # React 18 + TypeScript + Vite + Three.js r160
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts                # /api 本地代理至 http://localhost:3001
│   └── 源码/
│       ├── 主入口.tsx                # 复古亚麻实证大报启动校样页（网关检校 + 评委隔离登录 + 五维试算）
│       ├── 样式与资源/
│       │   ├── 复古亚麻报面变量.css
│       │   └── 内联矢量印章与图标.tsx
│       ├── 数据类型/
│       │   └── 专刊契约.ts
│       ├── 舞台与道具/
│       │   └── 胡桃木书桌舞台.tsx
│       └── 状态管理/
│           └── 本地定制与计量引擎.ts # 五维活字 0ms 周期重算、样本算比与破冰提问电报生成
└── 后端服务/                         # Node.js + TypeScript + Express 轻量 BFF 网关
    ├── package.json
    ├── tsconfig.json
    └── 源码/
        ├── 服务入口.ts               # /api/health、/api/quota、/api/auth/zhihu/*、/api/workspace/*
        ├── 环境配置.ts               # .env 加载与脱敏就绪自检（自动探测本机 zhihu-cli.exe）
        ├── 数据类型/
        │   └── 专刊契约.ts           # TopicWorkspace 与知乎开放平台真实 HTTP 类型
        ├── 接口接入/
        │   ├── 知乎开放平台客户端.ts # Bearer + 秒级时间戳鉴权、搜索/热榜/直答SSE/问题/额度 + CLI桥接
        │   ├── 知乎OAuth认证.ts      # 兼容 authorization_code 换 code、防 64 位 uid 精度丢失、评委隔离会话
        │   └── 限流令牌桶.ts         # 全局 Access Secret + 单 IP 频控保护
        └── 管线/
            └── 确定性防幻觉校验器.ts # Sample-Counted 按篇数算比 + 现场新词 URL 白名单拦截
```

## 环境要求与快速启动

- **运行环境**：Node.js `>= 20.0.0`（本机验证版本 `v22.14.0`）、npm `>= 10.0.0`。
- **1. 配置环境变量**：

```powershell
Copy-Item .env.example .env
# 按需填入 ZHIHU_ACCESS_SECRET、ZHIHU_OAUTH_APP_ID / KEY、KANSHAN_LLM_API_KEY 等真实配置
```

- **2. 安装依赖与编译检查**：

```powershell
npm install
npm run typecheck
npm run build
```

- **3. 本地启动与健康自检**：

```powershell
# 同时启动前后端（后端 http://localhost:3001，前端 http://localhost:5173）
npm run dev

# 单独校验后端健康与凭证脱敏就绪状态
npm run healthcheck
```

## 生产单端口构建与启动（适配知乎 AiWorks / 云容器部署）

生产环境或云容器（如知乎 AiWorks）无需同时维护两个端口，可通过后端网关直接单端口托管前端静态产物与 `/api/*` 接口：

```powershell
# 1. 编译后端服务（后端服务/dist）并打包前端静态产物（前端界面/dist）
npm run build

# 2. 启动单端口生产服务（等价于 npm run start --workspace=后端服务）
npm start

# 3. 浏览器直接单端口访问完整应用
# http://localhost:3001/
```

- **单端口静态托管与路由隔离**：当检测到 `前端界面/dist/index.html` 存在时，后端自动挂载静态资源缓存托管与 SPA 前端路由回退，同时对未知 `/api/*` 请求严格返回标准 JSON `404`；可通过 `GET /api/health` 中的 `frontendStaticBuilt: true` 一键核验托管就绪态。
- **同域 CORS 与 OAuth 生产回跳**：内置同源与本地回环自适应放行，单端口模式下知乎 OAuth 回调（`/api/auth/zhihu/callback`）自动安全回跳至当前站点根路径 `/?oauth=success`（若显式配置公网 `FRONTEND_ORIGIN` 则优先使用配置值）。
- **打卡与五维偏好落盘持久化**：评委/用户的单课「朱砂核讫章」打卡记录与五维定制偏好自动持久化至 `后端服务/.cache/用户打卡进度.json`（保留最近 500 个会话键），服务重启不丢失进度。

## 安全红线提醒

- `ZHIHU_ACCESS_SECRET`、`ZHIHU_OAUTH_APP_KEY`、`KANSHAN_LLM_API_KEY`、`DEMO_JUDGE_PASSWORD` 仅保存在本地 `.env` 或云平台环境变量 Secret 中，**严禁写入源码、日志或提交至 Git 仓库**。
- 评委测试账号会话与真实知乎 OAuth 用户会话、平台 `Access Secret` 本人数据物理隔离，绝不互相回退。
