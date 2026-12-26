# 运行、备份与恢复

所有原生命令都在项目根目录运行。Python 启动只监听回环地址。生产构建由一个进程提供网页和 API，不要给同一个工作区启动多个副本或多个 Uvicorn worker。

## 启动和检查

```bash
python manage.py setup
python manage.py start
```

在同一台机器的另一个终端检查健康接口和网页。服务正常时，接口返回包含 `"ok":true` 和 `"app":"yunyu"` 的 JSON，网页包含 `id="root"`。

```bash
curl --fail http://127.0.0.1:3000/api/health
curl --fail http://127.0.0.1:3000/
```

项目根目录的 `.env.example` 提供所有可选配置。系统环境变量优先于 `.env`。首次启动自动创建数据库，后续启动会自动迁移。更新版本前先做一次独立备份。修改前端后运行 `cd frontend && npm run build`，返回项目根目录重启服务。依赖变化时重新执行 `python manage.py setup`。

## 选择合适的保存方式

| 操作 | 产物 | 能恢复什么 |
| --- | --- | --- |
| 单条输出的「保存文件」 | 当前工作区中的 Markdown 副本 | 可编辑副本后独立保存，原始输出继续保留 |
| 单条输出的「导出」 | Markdown、TXT 或 DOCX | 用其他软件打开。Word 支持标题、表格、待办、列表、引用和代码块 |
| 偏好设置的「导出 ZIP」 | JSONL 清单与原始文件 | 供阅读或自行迁移。模型连接清单不含凭据，不能用作数据库恢复包 |
| 命令行备份 | 一致的 SQLite 快照、校验清单、自动生成的工作区密钥（如使用） | 恢复工作区全部持久化内容。登录密码、外部密钥与环境配置须另外保存 |

**备份目录内可能同时存在加密的 API Key 和解密所需的密钥。** 请将它作为敏感资料保存在受保护的存储中。ZIP 也可能包含上传的私密文件、对话以及主动粘贴进正文的秘密。任何形式的导出都不应直接对外分享。

## 原生部署备份

可以在线备份，建议先等生成结束。每次选用全新的目标目录。下面的目录名仅用于演示。

```bash
python manage.py backup backups/first
python manage.py restore backups/first backups/recovered
```

备份使用 SQLite 在线备份接口，一并读取 WAL 中已提交的事务。恢复会检查文件摘要、数据库完整性、关联和密钥匹配。只恢复来自可信来源的备份。校验摘要用于发现损坏，不能证明来源。目标存在时命令会拒绝覆盖。

停止原实例，在 `.env` 中设置 `YUNYU_DATA_DIR=backups/recovered`，然后执行 `python manage.py start`。检查一份文件、一条历史记录和模型配置。恢复前的目录仍在，切回旧配置并重启即可回退。

如果工作区最初使用 `YUNYU_SECRET`，恢复前必须配置相同的值。默认生成的密钥与外部密钥不可直接互换。备份不包含 `.env`，也不会保存工作区登录密码。

## Docker Compose

```bash
docker compose up -d --build --wait
docker compose ps
docker compose logs --tail 80 yunyu
```

容器以普通用户运行，持久化卷挂载在 `/app/data`。默认使用宿主机的 `127.0.0.1:3000`，可在项目根目录的 `.env` 中设置 `PORT=3030` 以更换端口。停止时使用 `docker compose down`。带 `-v` 的命令会删除命名卷，不能用于日常停止和升级。

如果构建环境要求信任组织的证书，在 Linux 上可以通过可选的 Compose 文件挂载可信的公共 CA 证书链，保留 TLS 校验。默认读取 `/etc/ssl/certs/ca-certificates.crt`，可设置 `YUNYU_CA_BUNDLE` 指定其他公共证书包。这只影响构建期，不能作为模型访问授权。

```bash
docker compose -f compose.yaml -f compose.trust.yaml up -d --build --wait
```

### 保留一份宿主机备份

在有 Bash 和 tar 的宿主机上执行。目录名不要和已有备份重复。复制完成后确认本机目录包含 `workspace.db`、`backup.json`，如果采用自动密钥还应有 `workspace.key`。不要只在临时容器内部留存备份。

```bash
mkdir -p backups
docker compose exec -T yunyu python -m app.backup /tmp/snapshot-one
docker compose cp yunyu:/tmp/snapshot-one backups/docker-one
```

### 恢复到卷内的另一目录

将备份作为当前容器用户解包到新目录，避免文件所有者变化造成读写失败。以下命令会保留现有数据。后续再次恢复时请更换两个目录名。

```bash
docker compose exec -T yunyu mkdir -m 700 /tmp/recovery-one
tar -C backups/docker-one -cf - . | docker compose exec -T yunyu tar -C /tmp/recovery-one -xf -
docker compose exec -T yunyu python -m app.backup /app/data/restored-one --restore-from /tmp/recovery-one
```

在项目根目录的 `.env` 中设置 `YUNYU_DOCKER_DATA_DIR=/app/data/restored-one`，再执行 `docker compose up -d --wait`。容器重建后，`/tmp` 里的临时拷贝不会保留，宿主机备份和命名卷内的原数据仍在。移除该配置并重建即可切回默认目录。

## 访问控制

- 默认只在本机使用。如果通过云端运行，浏览器里的本机地址指向浏览器所在设备。请使用所在环境提供的受保护访问方式或已有的 SSH 端口转发。不要把未认证的个人服务绑定到公网。
- 需要反向代理时，请设置足够强的 `YUNYU_PASSWORD`，将外部主机名加入 `YUNYU_HOSTS`。在代理上终止 HTTPS，保留含端口的 Host，仅信任来自受控代理的转发头。流式响应需要关闭缓冲并允许长连接。使用子域名根路径部署。
- 同一密码的所有访问者共享同一个空间和所有文件。登录会话有效期七天。密码修改后重启，旧会话失效。退出登录会清除当前浏览器的会话 Cookie，并通过 BroadcastChannel 通知同一浏览器中同源的工作台页面退出。其他设备不受影响。
- 非本机模型端点必须为 HTTPS。允许列表包含公开的基址，请勿把凭据放进地址。服务不会自动跟随供应商重定向。密钥仅用于对应的服务地址。
- 不信任上传内容和模型输出。文档抽取不执行宏，PDF 和 DOCX 解析在有超时的独立进程中完成。Linux 下还限制内存和 CPU。原件下载后仍应按不可信文件处理。

## 常见问题

| 现象 | 检查方式 |
| --- | --- |
| 页面提示先构建前端 | 在项目根目录执行 `python manage.py setup`，完成后重启 |
| 工作区已被占用 | 找到使用同一目录的实例并正常停止。若两套服务都要保留，给其中一套指定独立的 `YUNYU_DATA_DIR` |
| 模型连接失败 | 核对协议、完整基址、模型 ID、网络准入与密钥权限。无法获取列表时可手动填写模型 ID |
| 模型有响应但生成报错 | 检查流式接口支持、输出长度、温度和 `stream_options`。按需改为推理模式或关闭用量请求 |
| 上传后没有正文 | PDF 需要文本层，图片需先 OCR。旧版 DOC 请另存为 DOCX。文本使用 UTF-8 或 GB18030 |
| 超过输入上限 | 在文件中选择一段，或使用「文档问答」先检索和确认片段。需要完整概括时请先分段总结 |
| API 密钥无法解密 | 检查原本的工作区密钥与数据目录是否匹配。密钥确实丢失时，需要重新填写相关连接的 API Key |
| 用量与服务商账单不一致 | 供应商可能未返回 Token、另计缓存或推理费用。停止生成也可能计费。应用不读取服务商账单 |
