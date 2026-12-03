# 素材与许可

同窗桥和示例的自有代码采用根目录 MIT 许可。房间渲染器和随附 Three.js 的许可在安装包的 LICENSE 文件与 vendor/three 目录中。小屋自带人物片段的逐一来源在 `dsh-world-room/her/NOTICE.md`。[世界插件与小屋](https://github.com/chenkezhen480/dsh-world)

大肥鱼来自 PC2005-cloud 的 dsh-pet 0.4.9。其上游 README 对代码列 MIT，对素材列「禁止商用；二创在公开渠道须署名」。工作台直接读取原视频、立绘、图标与表情，页面标注作者和来源。字体「上首软糖体」来自同份本机素材；交接文件没有提供该字体的独立再分发许可。源码版通过 npm 依赖取得上游素材。离线预设包和验收截图供本机使用。[dsh-pet 上游及署名说明](https://github.com/PC2005-cloud/dsh-pet)

- 旧版素材目录可统一放在 `presets/dsh-pet/assets/`。也可用 `npm run assets -- "已有目录"` 引用已有安装，或通过 `ONE_ROOM_PET_ASSETS` 覆盖。环境变量优先，本地配置其次，然后查当前项目的 npm 依赖 dsh-pet，再查离线包随附预设。若仍缺失，尝试当前 DSH 档案中已安装的 dsh-pet（DSH_HOME 下的 profiles/desktop）。
- WebM 从 `webm/`、表情从 `memes/` 读取。同窗只公开素材清单和已列入清单的媒体。插件配置、私聊、凭据和记忆不在素材清单。
- 素材库预览支持按名称选择原片，默认十个动作映射在 `sample/pet-assets.mjs`。上游原片逐字节读取，十段默认动作首帧左上角 alpha 为 1/255。
