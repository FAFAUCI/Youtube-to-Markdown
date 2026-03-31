# V to Markdown

一个 Chrome 浏览器扩展，从 YouTube 视频提取字幕转录内容，转换为格式清晰的 Markdown 文件。支持 AI 校准优化。

## 功能

- 一键提取 YouTube 视频字幕（支持自动生成字幕和手动字幕）
- 转换为结构化 Markdown（含 YAML front matter、标题、时间戳）
- AI 校准：通过 LLM API 修正语音识别错误（可选）
- 原始转录和 AI 校准版本独立切换查看
- 一键复制或下载 .md 文件
- 时间戳保留/移除切换
- 专业词库管理（批量导入/导出）
- 浅色/深色主题自动跟随系统
- 多标签页独立运行

## 安装

### 方式一：加载已解压的扩展（开发/分享）

1. 下载或解压 `dist` 文件夹
2. Chrome 打开 `chrome://extensions`
3. 右上角开启「开发者模式」
4. 点击「加载已解压的扩展程序」
5. 选择 `dist` 文件夹

### 方式二：从源码构建

```bash
cd youtube-transcript-markdown
npm install
npm run build
```

构建产物在 `dist/` 目录，按方式一加载即可。

## 使用

1. 打开任意 YouTube 视频页面
2. 点击浏览器工具栏的扩展图标，打开侧边栏
3. 点击「获取转录」提取字幕
4. 可选：点击「AI 校准」优化内容（需配置 API）
5. 点击「复制」或「下载」导出 Markdown

## AI 校准配置

点击侧边栏的「设置」按钮，填写：

| 字段 | 示例 |
|------|------|
| API 端点 | `https://api.moonshot.cn/v1/chat/completions` |
| API 密钥 | `sk-xxxxxxxx` |
| 模型名称 | `moonshot-v1-128k` |

支持所有 OpenAI 兼容格式的 API（Moonshot、OpenAI、DeepSeek 等）。

## 项目结构

```
youtube-transcript-markdown/
├── dist/                  # 构建产物（Chrome 加载此目录）
├── icons/                 # 扩展图标（16/48/128px）
├── src/
│   ├── __tests__/         # 单元测试
│   ├── background.ts      # Service Worker（消息路由、状态管理）
│   ├── content.ts         # Content Script（消息中继）
│   ├── page-script.ts     # MAIN world 脚本（字幕提取）
│   ├── sidepanel.html     # 侧边栏 UI
│   ├── sidepanel.ts       # 侧边栏逻辑
│   ├── markdown-converter.ts  # Markdown 转换
│   ├── llm-calibrator.ts  # LLM 校准
│   ├── glossary-manager.ts    # 词库管理
│   ├── tab-state.ts       # 标签页状态管理
│   ├── preferences.ts     # 用户偏好
│   ├── error-handler.ts   # 错误处理
│   └── types.ts           # 类型定义
├── manifest.json          # Chrome 扩展配置
├── webpack.config.js      # 构建配置
├── tsconfig.json          # TypeScript 配置
├── jest.config.js         # 测试配置
└── package.json
```

## 开发

```bash
# 安装依赖
npm install

# 构建
npm run build

# 运行测试
npx jest
```

## 技术栈

- TypeScript + Chrome Manifest V3
- Webpack 打包
- Jest + fast-check 测试
- YouTube InnerTube API 字幕提取
- OpenAI 兼容 LLM API 校准

## 许可

MIT
