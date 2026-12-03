# 接入自己的院子

随包默认展示官方小屋，运行 `npm run yard` 可单独打开。以下步骤用于接入另外已有的院子服务。[默认小屋与动作映射](upstream.md)

能在动作开始时推送的院子可继续使用 `yard/publish.mjs`。已有状态接口的院子也可以让桥定期读取。两种方式选其一。离线示例无需配置。

## 按状态接口跟随

新配置运行 `node tools/configure.mjs --follow-yard`。已有配置在 `.local/connection.json` 增加 `"followYard": true`，保留现有会话和凭据。重载桥后，工作台会出现“打开已连接的院子”。

桥每次轮询和点击打开时都重新读取本地描述文件。按以下顺序选取：

1. 连接配置里的 `yardSource`。相对路径以 `.local` 为基准。
2. 环境变量 `ONE_ROOM_YARD_CONFIG` 指定的文件。
3. 院子公布的运行文件。可用 `ONE_ROOM_YARD_RUNTIME` 为双方指定同一文件。默认在 DSH 用户目录的 `dsh-pet/yard-runtime.json`，DSH 用户目录由 `DSH_HOME` 指定，未设置时采用用户目录下的 `.dsh`。

如果院子不能自动公布，在 `.local` 建立 `garden.json`，把连接配置中的 `yardSource` 设为 `garden.json`。以下端口和路径是可替换的示例。

```json
{
  "baseUrl": "http://localhost:4321",
  "entryPath": "/garden.html",
  "statusPath": "/api/status",
  "keyFile": "garden.key",
  "activityMap": { "在花圃浇水": "water" }
}
```

`baseUrl` 必须是本机 HTTP 源。两个路径相对于该源，默认分别是根页和 `/api/status`。`keyFile` 相对于描述文件，也支持绝对路径。无需鉴权的服务省略该项。把密钥放在网页目录外，示例服务只把网页入口交给浏览器。接口返回 `{"online":true,"state":{"activity":"water"}}` 即可跟随；如果用自己的动作名称，可在 `activityMap` 映射到套件动作名。页面关闭时返回 `{"online":false}`。

## 服务启动时公布入口

Python 院子可从 `yard/discovery.py` 导入以下两个函数，在服务成功绑定端口且已写好密钥后调用。将脚本放在自己的导入路径即可。

```python
from discovery import announce, choose_entry

entry = choose_entry(web_root)
announce(f"http://127.0.0.1:{server.server_port}", entry, key_file)
```

入口优先选网页目录中的 `index.html`，其次选唯一的 HTML。若有多个入口，用 `choose_entry(web_root, "pages/home.html")` 显式选择。公布操作原子替换运行文件，只包含实际地址、路径和密钥文件位置。切换版本时让新服务写同一个运行文件。多院子并行时给每个院子单独指定运行文件。

## 关页与恢复验收

- 正常读取成功后间隔 4 秒。超时为 1.5 秒。连接被拒、HTTP 错误、无效响应、缺失配置、密钥不可读及页面离线都会进入退避。连续失败依次等待 10 秒、30 秒、60 秒，此后每 60 秒重试。一次成功即恢复 4 秒，下一次故障从 10 秒重新开始。
- 故障及恢复两类日志各自最多每 5 分钟一条。凭据、聊天内容和原始错误都不进入这些日志。重试仅涉及动作，原会话继续可用。
- 运行 `node --test tests/yard.test.mjs` 检查改端口、入口、密钥、断线退避、取消和恢复。实际操作时，先在旧地址浇水，再启动使用新端口和不同文件名的版本，点击工作台入口核对页面。随后关页至退避封顶，再打开并浇水；下一次成功读取后应恢复正常轮询。


## 桌宠暂时离线

设置显式 `ONE_ROOM_YARD_CONFIG` 或连接配置中的 `yardSource` 即启用跟随。桌宠接口前缀可在连接配置设置 `petApiPath`（如 `"/pets"`），默认使用 dsh-pet 的原生前缀，端口由当前 DSH 宿主提供。

院子可读时继续每 4 秒取一次状态。桌宠单独按 10、30、60 秒重试最新动作，每 5 分钟最多一条送达失败日志。恢复时只补当前动作，避免依次播放断线时积下的动作。遇到没有映射的院子活动会暂停动作投递，下一个已知活动即可继续。退出插件会撤销排队的重试。
