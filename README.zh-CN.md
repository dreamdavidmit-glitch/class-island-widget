<p align="center">
  <img src="assets/app-icon.png" width="88" alt="Class Island 图标" />
</p>

<h1 align="center">Class Island</h1>

<p align="center"><strong>导入一张课表截图，在 Windows 顶部获得完全本地的课程提醒。</strong></p>

<p align="center">
  支持中英文课表离线 OCR、课前 10/5 分钟提醒、课前备注和上课进度灵动岛。
</p>

<p align="center">
  <a href="https://github.com/dreamdavidmit-glitch/class-island-widget/releases/latest"><strong>下载 Windows 版本</strong></a>
  · <a href="README.md">English</a>
  · <a href="https://github.com/dreamdavidmit-glitch/class-island-widget/issues/new?template=ocr-schedule.yml">提交课表样式</a>
</p>

<p align="center">
  <img src="docs/images/manager.png" width="900" alt="Class Island 课表管理与本地 OCR 界面" />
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

## 三步开始使用

1. 从[最新版本](https://github.com/dreamdavidmit-glitch/class-island-widget/releases/latest)下载 `ClassIsland.exe`。
2. 打开管理页面，导入 PNG/JPG 课表并运行本地识别。
3. 校对结果后保存。程序驻留托盘并自动提醒。

无需注册账号，不会上传课表，也不要求另外安装 Python 或 Tesseract。目前支持 Windows 10/11 x64。

## 核心功能

- 使用内置中文简体 + 英文 OCR 模型读取课表图片。
- 支持中文星期、英文 Monday–Sunday、节次表和连续时间轴课表。
- 可直接提取 `09:15–10:20` 等具体起止时间。
- 识别结果先进入可编辑表格，确认后才保存为正式课表。
- 课前 10 分钟和 5 分钟，浮空胶囊展开并显示圆形倒计时环，播放本地提示音；停留时长可调（默认 10 秒）。
- 悬停后展开快捷操作（待机、课间或上课中均可，带悬停意图延迟）；提醒时悬停会暂停倒计时；胶囊外的透明区域不拦截桌面点击。
- 两节课间隔较近时显示「课间」倒计时：下一节课、上课时间、教室和距上课的 mm:ss 倒计时。
- 管理界面支持浅色 / 深色 / 自动主题，五套强调色（海蓝、星紫、青碧、琥珀、玫瑰），设置页带灵动岛实时预览。
- 课表支持「列表 / 周视图」切换：周视图按周一到周日、时间轴排布课程块，高亮今天，点击课程块跳回对应行。
- 四种本地提示音（经典 / 玻璃 / 木琴 / 极光），选中即试听。
- 设置里可调灵动岛不透明度（70%–100%）和提醒停留时间（5–30 秒）。
- 上课期间显示课程进度条和精确剩余时间。
- 前一天为课程填写的备注会在第二天提醒时显示。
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

需要 Node.js 20 或更高版本。

```powershell
git clone https://github.com/dreamdavidmit-glitch/class-island-widget.git
cd class-island-widget
npm install
npm run dev
```

测试和打包：

```powershell
npm test
npm run build
```

便携版生成在 `dist/ClassIsland.exe`。

## 隐私说明

图片识别在桌面程序内部完成。项目不会上传导入的课表图片，课程数据保存在 Electron 的本地用户数据目录。向 GitHub 提交识别样例前，请遮盖学生姓名、学号和学校内部信息。

## 按自己的需要修改

项目采用 MIT 许可证。你可以根据自己的学校自由调整提醒时间、提示音、灵动岛尺寸和颜色、快捷键、课程字段及 OCR 规则。具体位置请查看[自定义指南](docs/CUSTOMIZATION.md)。

如果你的学校课表暂时无法识别，欢迎提交一份去除个人信息的课表样式。参阅[贡献指南](CONTRIBUTING.md)和[开发路线](ROADMAP.md)。

## 许可证

[MIT](LICENSE)：可以使用、修改、分发，也可以制作属于自己学校的版本。
