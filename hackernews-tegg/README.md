# tegg app

[Hacker News](https://news.ycombinator.com/) showcase using [tegg HTTPController](https://eggjs.org/basics/controller)

## QuickStart

### Development

```bash
npm i
npm run dev
open http://localhost:7001/
```

### Deploy

已有数据库升级阅读统计时，只需执行 `db/post_reads.sql`。此迁移可重复执行，保留现有文章和计数。

```bash
npm run build
npm start
```

### Npm Scripts

- Use `npm run lint` to check code style
- Use `npm test` to run unit test
- se `npm run clean` to clean compiled js at development mode once

### Requirement

- Node.js >= 18.x
- Typescript >= 5.x

## 站内问答

访问 `/ask` 提问。可以问「这个框架是什么」「StartServer 和 StartHost 有什么区别」。回答下方的原文依据可以跳到文章或框架章节。文章页的「问这篇」限定在当前文章，资料不足时会提示找不到依据。

站内问答使用已发布文章和当前框架文档。改动框架文档后，在仓库根目录运行 `python scripts/build-framework-chat-guide.py`，从公开的功能模块总览和详情页重新生成 `app/module/blog/data/frameworkGuide.ts`。生成的索引随 Egg 一起部署，每条依据都带对应的框架页面链接。

### BGE-M3 语义检索

用 Ollama 下载并运行 `bge-m3`，然后在后端 `.env` 中配置模型服务的 Embeddings 端点。运行 `ollama pull bge-m3` 前需启动 Ollama 服务。

```dotenv
BLOG_CHAT_EMBEDDING_URL=http://127.0.0.1:11434/v1/embeddings
BLOG_CHAT_EMBEDDING_MODEL=bge-m3
# 仅在模型服务要求鉴权时填写 BLOG_CHAT_EMBEDDING_API_KEY
```

也可以用支持 OpenAI `/v1/embeddings` 接口的服务运行 BGE-M3。使用 llama.cpp 时，在模型服务启用 `--embeddings`，并用 `--alias bge-m3` 配置模型名。

本地 Windows 便携版放在后端 `.local-models/bge-m3` 时，在后端目录运行以下命令，并把 `.env` 中的 Embeddings 端点设为 `http://127.0.0.1:9931/v1/embeddings`。

```powershell
.\.local-models\bge-m3\runtime\llama-server.exe --model .\.local-models\bge-m3\bge-m3.gguf --alias bge-m3 --embeddings --host 127.0.0.1 --port 9931 --cors-origins localhost --ctx-size 4096 --batch-size 4096 --ubatch-size 4096 --parallel 1
```

重启后端后，首次提问会在后台为文章段落建立内存索引，期间使用关键词检索。索引完成后，BGE-M3 根据问题和文章段落的语义相似度选择原文。编辑文章后会补算变化的段落。下架内容从下次查询起就不再参与检索。模型暂时不可用时回退到关键词检索。

### 根据博客内容生成回答

在后端 `.env` 中配置支持 JSON Schema 输出的 Chat Completions 端点，然后重启后端。本地可以使用 Qwen2.5-1.5B-Instruct，与 BGE-M3 分别运行在不同端口。

```dotenv
BLOG_CHAT_API_URL=http://127.0.0.1:9932/v1/chat/completions
BLOG_CHAT_MODEL=qwen2.5-blog
# 仅在聊天模型服务要求鉴权时填写 BLOG_CHAT_API_KEY
```

本地 Windows 便携版在后端目录运行以下命令。

```powershell
.\.local-models\bge-m3\runtime\llama-server.exe --model .\.local-models\qwen2.5\qwen2.5-1.5b-instruct-q4_k_m.gguf --alias qwen2.5-blog --host 127.0.0.1 --port 9932 --cors-origins localhost --ctx-size 6144 --parallel 1
```

后端把问题和相关段落交给聊天模型，校验返回的依据编号，再提供站内摘录和对应链接。依据不足时提示未找到答案，模型暂时不可用时可以查看相关原文。
