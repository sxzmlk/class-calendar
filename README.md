# 班级事务日历

纯前端、零后端、适配微信 / QQ 手机端与桌面端的班级事务日历工具。支持直接粘贴老师群通知，自动拆解截止日期、提交途径链接、邮箱地点、文件命名格式与一文多事，并生成压缩分享链接、群聊播报文案、离线单文件网页与 `.ics` 手机日历。

## 在线访问

- **在线网址**：https://sxzmlk.github.io/class-calendar/
- 在网页中导入并核对老师通知后，点击右上角 **「分享」→「复制分享链接」**，即可直接将链接发到微信/QQ 群给同学们查看（同学打开自动进入清爽只读视图，并可在各自手机本地勾选「我已完成」）。

## 本地开发与更新

```bash
npm install
npm run dev      # 本地预览
npm test         # 运行解析与分享单元测试
npm run build    # 构建单文件 dist/index.html
```

若修改代码后需要同步更新 GitHub Pages，只需重新构建并把 `dist/index.html` 复制覆盖到 `docs/index.html` 后推送至 `main` 分支即可。

### 可选：使用极短固定链接（静态数据模式）

如果希望同学们永远访问极短网址 `https://sxzmlk.github.io/class-calendar/`（不带 `#s=...` 后缀），可在网页中点击 **「分享 → 离线网页/导出 → 下载 JSON」** 获得 `events.json`，然后上传到本仓库的 `docs/data/events.json`，等待约 30 秒 GitHub Pages 更新完成即可。
