<p align="center">
  <img src="assets/app-icon.png" width="88" alt="Class Island 图标" />
</p>

<h1 align="center">Class Island</h1>

<p align="center"><strong>导入一张课表截图，在 Windows 顶部获得完全本地的课程提醒。</strong></p>

<p align="center">
  支持中英文课表离线 OCR、课前 10/5 分钟提醒、课前备注和上课进度灵动岛。
</p>

<p align="center">
  <a href="https://github.com/dreamdavidmit-glitch/class-island-widget/releases/latest"><strong>已发布版本</strong></a>
  · <a href="README.md">English</a>
  · <a href="https://github.com/dreamdavidmit-glitch/class-island-widget/issues/new?template=ocr-schedule.yml">提交课表样式</a>
</p>

<p align="center">
  <img src="docs/images/today.png" width="900" alt="海岸主题下的今日课程、下课倒计时、备注和本周进度" />
</p>

<table>
  <tr>
    <td width="56%"><img src="docs/images/alert-reminder.png" alt="包含课前备注的十分钟提醒" /></td>
    <td width="44%"><img src="docs/images/class-progress.png" alt="上课期间的课程进度" /></td>
  </tr>
  <tr>
    <td align="center">课前 10/5 分钟弹出提醒和备注</td>
    <td align="center">上课期间显示进度和剩余时间</td>
  </tr>
</table>

**5.1 · 海岸**　[获取 main 构建](https://github.com/dreamdavidmit-glitch/class-island-widget/actions/workflows/ci.yml)：登录 GitHub，打开成功的 main 运行记录，在 Artifacts 下载 ClassIsland-Windows-x64。构建产物保留 14 天，Releases 可能仍为旧版。

## 三步开始使用

1. 从上面的构建产物解压或在[发布页](https://github.com/dreamdavidmit-glitch/class-island-widget/releases)下载 `ClassIsland.exe`。
2. 在今日概览选择「图片导入」识别 PNG/JPG，或手动添加一节课。
3. 校对结果后保存。程序驻留托盘并自动提醒。

无需注册账号，不会上传课表，也不要求另外安装 Python 或 Tesseract。目前支持 Windows 10/11 x64。

## 选择版本与启动方式

- 日常使用推荐安装版 `ClassIsland-Setup-x64.exe`，安装到当前用户，生成开始菜单和桌面快捷方式。
- 便携版 `ClassIsland.exe` 可直接运行。课表仍保存在当前 Windows 用户下，不会跟随 EXE 移动。
- 首次普通启动打开今日页。进入**每周课表**添加课程或展开图片导入。识别为空保留原稿；替换已有草稿需确认；**Ctrl+S** 保存。时间重叠时会提示核对。
- **提醒设置 → 提醒时间**可选课前 10+5、15+5 分钟、仅提前 10 或 5 分钟，或上课时。关闭播放提示音仍有浮岛提醒。保存后再点测试。
- 全新安装默认不开机启动。在**提醒设置 → 开机自动启动**打开后保存，Windows 登录后驻留托盘。开关旁显示系统读取结果。移动便携版后，请从新位置重新开启。
- 主数据文件为 `class-island-data.json`，每次正式修改前保留上一版 `.bak`。解析失败并成功恢复时，损坏原件保留为 `.damaged-时间戳`。手动还原前先退出托盘程序并另存当前文件。

<table>
  <tr>
    <td width="50%"><img src="docs/images/night.png" alt="深色模式 · 今日概览" /></td>
    <td width="50%"><img src="docs/images/week.png" alt="周视图 · 点击课程定位编辑行" /></td>
  </tr>
  <tr><td align="center">深色模式 · 今日概览</td><td align="center">周视图 · 点击课程定位编辑行</td></tr>
</table>

实机截图使用示例课程。

## 核心功能

- 今日页集中显示课程、教室、老师、进度和备注。点本周进度柱可看另一天的课程。点课程旁的备注图标可直达该节课的全部备注，正在编辑的草稿仍会保留。
- 日间和夜间使用同一座灯塔。桌面浮岛在待机、悬停、上课、课间和提醒之间切换。按钮「知道了」收起当前提醒，有多条时依次显示。
- 使用内置中文简体 + 英文 OCR 模型读取课表图片。
- 支持中文星期、英文 Monday–Sunday、节次表和连续时间轴课表。
- 可直接提取 `09:15–10:20` 等具体起止时间。
- 识别结果先进入可编辑表格，确认后才保存为正式课表。
- 默认在课前 10 分钟和 5 分钟，浮空胶囊展开并显示圆形倒计时环，播放本地提示音；停留时长可调（默认 10 秒）。
- 悬停后展开快捷操作（待机、课间或上课中均可，带悬停意图延迟）；提醒时悬停只暂停自动收起，课程时间照常走；胶囊外的透明区域不拦截桌面点击。
- 两节课间隔较近时显示「课间」倒计时：下一节课、上课时间、教室和距上课的 mm:ss 倒计时。
- 管理界面支持浅色 / 深色 / 自动主题，五套强调色（海蓝、星紫、青碧、琥珀、玫瑰），设置页带灵动岛实时预览。
- 课表支持「列表 / 周视图」切换：周视图按周一到周日、时间轴排布课程块，高亮今天，随时间更新当前课进度。重叠课程并排呈现，点击课程块跳回对应行。
- 四种本地提示音（经典 / 玻璃 / 木琴 / 极光），选中即试听。
- 设置里可调灵动岛不透明度（70%–100%）和提醒停留时间（5–30 秒）。
- 上课期间显示课程进度条和精确剩余时间。
- 关联了课程和日期的备注会和对应的提醒一起显示。
- 支持托盘常驻、开机启动、始终置顶和可修改的全局快捷键。
- 课表、设置、备注和提醒历史均保存在本机。

## 默认快捷键

| 功能 | 快捷键 |
| --- | --- |
| 显示或隐藏灵动岛 | `Ctrl + Alt + I` |
| 打开课表管理 | `Ctrl + Alt + S` |
| 添加课前备注 | `Ctrl + Alt + N` |

可以在应用的“提醒设置”中点击按钮，然后录制新的组合键。

## 从源码运行

需要 Node.js 22.12 或更高版本。

```powershell
git clone https://github.com/dreamdavidmit-glitch/class-island-widget.git
cd class-island-widget
npm ci
npm run dev
```

测试和打包：

```powershell
npm test
npm run test:ocr
npm run test:widget
npm run test:manager
npm run build
npm run verify:package
```

两个 EXE 和 SHA256SUMS.txt 校验文件均生成在 `dist/`。

## 隐私说明

图片识别在桌面程序内部完成。项目不会上传导入的课表图片，课程数据保存在 Electron 的本地用户数据目录。向 GitHub 提交识别样例前，请遮盖学生姓名、学号和学校内部信息。

## 按自己的需要修改

项目采用 MIT 许可证。你可以根据自己的学校自由调整提醒时间、提示音、灵动岛尺寸和颜色、快捷键、课程字段及 OCR 规则。具体位置请查看[自定义指南](docs/CUSTOMIZATION.md)。

如果你的学校课表暂时无法识别，欢迎提交一份去除个人信息的课表样式。参阅[贡献指南](CONTRIBUTING.md)和[开发路线](ROADMAP.md)。

## 许可证

[MIT](LICENSE)：可以使用、修改、分发，也可以制作属于自己学校的版本。
