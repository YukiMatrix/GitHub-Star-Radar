# GitHub Star Radar

按北京时间追踪每天新增 Star 最多的 50 个 GitHub 公开仓库。切换日期、查看中文简介和项目截图，或从七日趋势中发现持续上榜的项目。

[打开 GitHub Star Radar](https://yukimatrix.github.io/GitHub-Star-Radar/) · [查看工作流](https://github.com/YukiMatrix/GitHub-Star-Radar/actions)

![桌面首页，展示日期栏、每日排名、当日领跑和七日星势](screenshots/desktop.jpg)

## 浏览榜单

- 默认只看未读，已读日期中出现过的仓库会自动折叠，原始名次保留。点击「全部」可按名次查看完整榜单。阅读记录和筛选偏好保存在当前浏览器中。

- 拖动日期栏或滚动鼠标滚轮查看最近 60 个完整自然日，点击「回到最新」返回最近一期。
- 点击项目行打开 GitHub 仓库。截图可单独查看，收藏保存在当前浏览器和站点中。
- 「新进榜」与「排名跃升」对比前一天的前 50 名。「七日常客」统计含所选日在内七天的上榜次数。

### 榜单与趋势

![项目截图与右侧七日星势、新进榜、排名跃升和七日常客](screenshots/details.jpg)

### 手机浏览

<p align="center">
  <img src="screenshots/mobile.jpg" width="320" alt="手机单栏视图，展示日期切换、项目简介、截图与收藏按钮">
</p>

以上截图取自 2026 年 12 月 9 日的历史榜单。

## 本地运行

直接打开 `dist/index.html` 即可使用随仓库附带的榜单。更新数据和运行测试需要 Node.js 22 或更高版本，无需安装依赖。

```sh
node --test refresh.test.mjs
node refresh.mjs
```

刷新脚本通过 ClickHouse 公共数据集查询 GitHub WatchEvent，按北京时间 00:00 至次日 00:00 分组。新增数统计公开加星事件，取消收藏不会扣减。总星数是采集时的快照。数据源延迟时保留已有榜单，缺失的简介和翻译会在后续运行中重试。

## English

Explore the 50 public GitHub repositories with the most star events each day. Browse a rolling 60-day archive, compare seven-day trends, and save favorites in your browser. Daily counts use Asia/Shanghai time and measure star events, not net changes.

## 在线访问与更新

GitHub Actions 每天北京时间 09:17 更新，15:17 再次检查上游数据和待补资料。也可在 Actions 页面手动运行。推送到 main 时直接发布 dist 目录。上游延迟导致刷新失败时，线上继续显示上次成功发布的榜单。

项目代码采用 [MIT 许可证](LICENSE)。仓库介绍及截图归各自项目作者所有。
