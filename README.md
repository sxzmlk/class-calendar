# 班级事务日历（双端 + Supabase 云端实时同步）

适配微信 / QQ 手机端与桌面端的班级事务日历系统，包含纯净只读的**同学端**与密码保护的**管理员后台**：

- **同学端（发群置顶短链接）**：https://sxzmlk.github.io/class-calendar/
- **管理员后台（导入通知 & 实时发布）**：https://sxzmlk.github.io/class-calendar/#/admin

## 接入免费 Supabase 云端后端（仅需 2 分钟）

1. 打开 [Supabase](https://supabase.com/dashboard) 免费新建项目（区域推荐选择 **Singapore** 或 **Tokyo**，国内微信打开更快）。
2. 在左侧打开 **SQL Editor → New query**，复制本仓库中的 [`supabase/schema.sql`](./supabase/schema.sql) 全文粘贴并点击 **Run**（默认初始管理员密码为 `admin123456`，执行前可在 SQL 中修改，或登录后台后在「设置」里随时在线修改）。
3. 在 Supabase 项目 **Project Settings → Data API / API Keys** 中复制 **Project URL** 和 **Publishable / anon public key**。
4. 在本仓库 `docs/` 目录下创建 `docs/config.json`：

```json
{
  "supabaseUrl": "https://你的项目ID.supabase.co",
  "supabaseAnonKey": "你的_anon_public_key"
}
```

提交后等待约 30 秒，同学端与管理员端即可全员实时云端同步！

## 安全机制说明

- 数据库开启严格 Row Level Security（RLS），公开匿名密钥仅允许查询日程，完全禁止未授权写入。
- 管理员密码采用 PostgreSQL `pgcrypto` bcrypt 哈希存储，登录验证在数据库服务端完成并签发 7 天有效、可随时退出吊销的随机令牌。
- 可选大模型 API Key 仅存储在管理员本机浏览器的 `localStorage`，绝不上传至云端数据库。

## 本地开发

```bash
npm install
npm test         # 运行解析、分享与后端客户端单元测试
npm run dev      # 启动本地开发预览
npm run build    # 构建单文件 dist/index.html（同步上线需复制覆盖到 docs/index.html）
```
