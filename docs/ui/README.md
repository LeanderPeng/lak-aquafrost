# AquaFrost 触控界面

**480 × 480　｜　UI V0.3 定版　｜　2026-12-19　｜　SAT62455 显示板 + PC 模拟整机**

本次定版覆盖屏内布局、取水与取冰动效、停止键、设备与系统设置，以及提示和报警交互。后续 LVGL 实现以本版交互稿为准。Wi-Fi 和 OTA 仅预留界面，亮度调节在原型中模拟，实板效果待验证。

[打开交互稿](index.html)　·　[播放 11 秒动效对比](motion.mp4)　·　[查看四种运行画面](motion.png)　·　[停止键与系统设置](controls.png)　·　[通信协议 V0.2](../protocol.md)

用浏览器打开 `index.html`，保留同级的 `dispense.js` 和 `assets` 目录。黑色面板内对应机器屏幕。外侧场景按钮仅供评审，切换场景会重新加载整机示例值，保留本次预览的亮度和 Wi-Fi 开关。窄屏下这些按钮移到面板下方。原型在本地模拟整机反馈，不发送串口指令。

![取水、取冰、四种运行画面、系统设置和提醒](overview.png)

## 试一遍连续与定量出水

1. 点「恢复默认状态」，取水页左下角显示「水量　连续」。直接点「开始出水」，左侧水流从上方落出屏幕，右侧显示实测温度。连续模式没有倒计时，点右下角珊瑚色方块手动停止。
2. 点「水量」，选 350 mL，再选 45 °C。选参数只改变页面，按「开始出水」才发起取水。运行时右侧显示累计毫升数和目标量，水面从底部升起。到量自动停止，也可以随时手停。返回后保留刚才的选择。
3. 对照协议样帧 33～39。第 33 帧的 DATA 为 `0C 2D 01 5E`，分别对应序号、45 °C、350 mL。取到 125 mL 时，进度为 125 ÷ 350 ≈ 36%。原型按 25 mL/s 模拟流量，约 14 秒到量。接入整机时用状态帧的累计量驱动水面，由整机判断何时停水。
4. 再点「水量」切回「连续出水」。试选 80 °C，确认页会注明需要手动停止。选定水量时，确认页改为显示将要取出的毫升数。

## 试一遍冰块与冰沙

1. 点「取冰」，初始为冰块 5 秒。点「冰沙」切换到 8 秒，主图变为碎冰。两种冰型各自记录本次操作中选过的时长。
2. 点「取冰沙」。协议样帧 18 的 DATA 为 `0B 02 08`，分别表示请求序号、冰沙和 8 秒。命令形态 `02` 对应状态任务 `03`，两张枚举表的编号有区别。
3. 剩余 6 秒时可对照样帧 20。冰块较大，冰沙更细密，两者都直接落出屏幕，底部不堆积。可以点珊瑚色方块停止，也可以等倒计时结束。
4. 点齿轮关闭制冰，再回到取冰页。只要冰仓仍有冰，两种形态仍可取。要试空仓，点面板外的「冰仓无冰」，关闭提示后再操作。

## 从点击到停止

| 阶段 | 屏内反馈 | 触发条件 |
|---|---|---|
| 点击启动 | 选项和主图淡出，启动键向右下方收拢，数据和圆形停止键出现。过渡中即可点停止 | 普通取水、取冰按开始，高温取水按确认 |
| 开始运行 | 水束或冰粒从上沿进入，不弹等待提示 | 原型约 260 ms 后模拟任务启动。实机应以匹配本次任务的 `31` 为准 |
| 手动停止 | 停止键防止重复点击。若明确拒绝，保留运行画面并恢复停止键 | 原型约 170 ms 后模拟停止结果。启动途中停止会撤销尚未完成的模拟启动 |
| 停止或完成 | 水束收尾或余冰落下，珊瑚色方块变成对勾。约 470 ms 后淡回原选择页，淡出持续约 230 ms | 实机确认任务结束后再返回。异常中止按对应原因处理 |

以上毫秒数用于浏览器演示，与串口超时时间分开。系统启用「减少动态效果」时省略切页动画，使用静态水束或冰粒，读数及定量水位仍更新。

**试验开关失败**　进入「设备设置」，点面板外的「模拟下次失败」，再点「制热」。开关保留原值并提示「制热关闭失败，整机未接受指令」4 秒。再点一次，成功后只更新开关状态。该模拟按钮只影响下一次控制操作，也可以再按一次取消。真实通信超时需要查询整机状态，不能据此断定整机已拒绝操作。

## 系统设置

从首页右上角齿轮进入「设备设置」，点「清洗与保养」下方的「系统设置」。也可以点面板外的同名预览按钮直接进入。Wi-Fi 和版本信息的返回键均回到系统设置，继续返回到设备设置和首页。

| 项目 | 操作与反馈 | 当前范围 |
|---|---|---|
| Wi-Fi | 点开可查看三条示例网络，关闭开关后收起列表。返回后显示「未连接」或「已关闭」 | 开关只切换预览，不扫描、不连接、不采集口令 |
| 屏幕亮度 | 点按条内任意位置或左右拖动，实时更新蓝色填充、百分比和屏内明暗。范围 0～100%，以 1% 为步长 | 初值 60%，松手后在本次预览内保留。0% 时画面仍可辨认。只调整原型的显示效果，不改变电脑或板端背光 |
| 版本信息 | 查看显示板型号 SAT62455、界面版本 V0.3 和固件版本占位符「--」 | 固件版本尚未接入。「OTA 升级」下的「检查更新」禁用，不查询、不下载、不安装 |

「恢复默认状态」或重新加载页面会恢复初始亮度和 Wi-Fi 预览状态。以上内容归显示端管理，不占用整机协议中的功能开关位，也不触发面板外的「模拟下次失败」。

### 亮度条与 SAT62455 的对应关系

旧工程 `app/pages/page_system.c:327–374` 的亮度条宽 420、高 66，指示区域由 `#003050` 横向渐变到 `#00A1F2`，不显示旋钮。原型保留尺寸和渐变，左侧并排显示太阳图标和「屏幕亮度」，右侧用 40 px 数字配 20 px 百分号。整条均可拖动。

`app/pages/page_system.c:164–185` 在 `LV_EVENT_VALUE_CHANGED` 时刷新数值及背光，在 `LV_EVENT_RELEASED` 时保存。原型对应浏览器的 `input` 和 `change` 事件。拖动过程中只更新现有控件，避免重建页面打断滑动。旧工程 `app/model/configopt.c:37,182–189` 的缺省值为 60，读取时优先使用已保存的值。

旧板 `common/porting/ssd202/port_blpwm.c:458–470` 对界面百分比另做换算，结果为零时将其提升到 1。这里的最低显示效果仅用于评审，尚未在板上测量实际亮度。

## 操作与状态

| 界面 | 用户如何操作 | 交付给通信层的意图 | 如何从状态恢复 |
|---|---|---|---|
| 取水 | 快选冰水、常温、45、80、100 °C，或用加减键选 5、25、35～100 °C。60 °C 起二次确认 | `22` 同时传温度和水量。连续为 0，定量暂设 150、250、350、500 mL | `31` 任务 01，连续显示 OUT_TEMP，缺测显示「--」。定量显示 DISPENSED_ML 和 TARGET_ML |
| 取冰 | 冰块和冰沙均可选 1～15 秒 | `23`，形态 01 冰块、02 冰沙 | `31` 任务 02 或 03，仅显示 LEFT 秒数 |
| 功能开关 | 齿轮进入制冷、制热、制冰，整行可点 | `21`，传功能和目标开关值 | 按 ENABLE 确定开关。查看 READY 判断冷水和余冰 |
| 清洗与保养 | 点顶栏滤芯图标或从设备设置进入，确认后启动 | `24`，01 滤芯、02 制冰机 | `31` 任务 04 或 05。沿用清洗倒计时，清洗完成后保留寿命百分比 |
| 停止 | 前台只显示一个任务，出水和出冰的停止图标位置固定 | `25`，不附带新的操作参数 | 接到 `30` 后等 `31` 确认空闲。`32` 和 LAST 说明这一项的结束原因 |
| 寿命 | 顶栏显示两芯中较低的值，详情分列 PPC、RO | 只读 | 剩余 1～10% 提醒，0% 提示更换。未知值不参与取小值，两项均未知时显示「--」 |
| 提示和报警 | 缺水等提示可关闭。A01～A04 报警页锁定操作 | 只读。关闭提示不清上位机状态 | 从 ALARM、NOTICE、READY 还原。通信中断走 UI 本地状态 |

原型初值为三个功能开启、冷水和冰块就绪、PPC 82%、RO 64%。两项清洗分别模拟 60 / 120 秒。真机的流量计量、停水保护与高温控制策略仍需单独确认。

## 视觉与还原

黑色机身配近黑底。冷色表示常规操作，琥珀色标记高温与提醒，出水与取冰的停止图标用柔和的珊瑚色，报警保留红色。选中状态还用下划线、描边或文字区分。

| 位置 | 480 × 480 画布规格 |
|---|---|
| 顶部 | y = 8～66，取水和取冰放左侧，滤芯和设置在右。触摸区域包含图标外留白 |
| 参数 | x = 24，标题 19 px，数值 100 px，三位数缩为 86 px。加减键各 79 × 50 |
| 主图 | 靠右，237～247 px 方形区域。文字、温度和按钮独立绘制 |
| 快选 | x = 22，y = 317，宽 436，高 57，间隔 8 |
| 主操作 | y = 391，高 68。水量宽 193，开始出水宽 231，中间间隔 12。取冰启动键宽 436 |
| 运行画面 | 水束或冰粒以 x = 138 为中心。数据区中心 x = 362，主数字 73 px，定量数字 66 px。定量水面横跨全屏，右侧加暗以保留文字对比度 |
| 停止 | 触控区仍为 106 × 106，中心 (362, 328)。可见圆盘直径 82，深色半透明底、细灰蓝描边和 26 × 26 的珊瑚色圆角方块，取消红色光晕。图标提供「停止出水」或「停止出冰」的无障碍名称 |
| 字体 | 浏览器以 Noto Sans SC / 微软雅黑配 Bahnschrift 数字预览。字库未打包，板端字形宽度需要重新量测 |

三张 PNG 是选取页的设计源图。浏览器使用混合模式让黑底融入面板。上板时建议预先缩到目标尺寸、合成背景并按实际像素格式转换。按 248 × 248、每像素 4 字节估算，一张解码图约 240 KiB。字体、绘图缓冲和解码器内存另计。

[运行画面绘制](dispense.js) 用 Canvas 计算水束折射、飞溅和波面。冰块和冰沙分别使用程序渲染的 [方冰图集](assets/cubes.webp) 和 [碎冰图集](assets/shards.webp)，每套包含 64 个角度。浏览器按下落时间改变位置和朝向。上板前需实测帧率、内存、刷新面积及触摸延迟，可先评估裁剪后的水束短帧序列、独立水面和小尺寸冰粒图集。动画绘制不负责判断任务完成。

## 板端判断与待验证项

硬件方案适合做这次分层练习。显示板可以跑真实 UI，PC 按协议扮演整机并注入条件，便于区分通信收发、业务判定和显示问题。以下是旧工程的源码线索，均需要在手头这块板上核对。行号来自 sat62395 的 SAT62455 分支工作目录。

| 项目 | 旧工程证据 | 上板检查 |
|---|---|---|
| 平台与分辨率 | `config.mk:9–10` 为 SSD202 ARM Linux。 `app/model/model_common.h:6–14` 选中 SAT62455，逻辑分辨率 480 × 480 | 确认实际方向、可见边界、像素格式、行跨度及工具链运行库 |
| 显示 | `common/porting/ssd202/porting.c:122–153` 使用 /dev/fb0、板级缓冲和 flush。 `common/lvgl/lvgl.h:16–18` 标为 8.3.0 | LAK 使用 LVGL 9.6.0，先验证标准 FBDEV 是否足够，再决定是否需要板级初始化或专用 flush |
| 触摸 | `common/lv_drv_conf.h:452` 指向 /dev/input/event0。 `common/lv_drivers/indev/evdev.h:183–191` 与 `evdev.c:215–224、453–504` 将彩膜热区和屏内坐标分流，LCD 区旧 X 偏移为 660 | 实采四角、中心、两侧彩膜和滑出边界的按下/释放，检查 X=660、1140 附近。先保证屏内操作独立，彩膜不能误触屏内按钮 |
| 串口 | `app/uart_protocol/uart_drv.c:45–68、852–864` 显示灯板 ttyS3 原 115200，电源板 ttyS2 原 9600 | 拟将 ttyS2 接 PC，双方 115200 8N1。核对引脚、电平、端口占用、收发方向及误码。LAK 的非阻塞 fd 约定用 raw、VMIN=1、VTIME=0 |
| 参考协议 | SAT63423 的 `app/model/wp_protocol.h:12–35`、`wp_protocol.c:6–95`，`app/biz/biz_uart.c:255–265` | 对照帧层即可，串口速率和本项目载荷以 [AquaFrost 协议](../protocol.md) 为准 |

目前核验覆盖样帧计算、脚本拆包与浏览器交互。未实现上位机、LAK 应用、实机串口或真实负载控制。浏览器模拟正常路径和单项提示，不演示并发报警、事务丢包及重连时序。

<details>
<summary>主视觉源文件与生成提示词</summary>

使用内置图像生成工具独立生成三张方形素材。原始提示词如下。

[water.png](assets/water.png)

> Square 1:1. A premium appliance's product photography asset. On a pure pitch-black seamless background, a single luminous clear straight-sided tumbler glass, slightly tapered, filled to about two thirds with the purest crystal clear drinking water. A beautiful frozen-in-time curled wave with a few suspended beads, splashing up from inside the tumbler, like a tiny crest rising above the rim on the right. Transparent, weightless, clean and crisp. Sturdy thin polished glass rim, thick refracting base. Shot slightly from above. Entire glass visible, upright and centrally balanced, height approximately 70% of frame, width about 51%. Small subtle mirrored pool of refracted light underneath. Very high-contrast icy white highlights, blue and turquoise edge lighting, realistic ripples, smooth luminous prismatic refractions, cinema studio advertising macro still life for a luxury machine. Dark black everywhere outside the glass, especially margins, for blending into UI. No ice, no hands, no faucet, no text, no labels, no logo, no graphics, no UI.

[ice.png](assets/ice.png)

> Square 1:1. A premium appliance product photography asset. Three large brilliantly clear, wet, realistic rounded rectangular ice cubes each distinctly visible, caught in a playful tumbling cluster in midair, one above two, balanced diagonally. A few tiny suspended droplets, small air bubble trails and fine natural ice fractures. Crisp defined polished edges and dimensional facets, translucent and glistening. Bright arctic-white highlights and turquoise cyan edge lighting with hints of sapphire blue in refracted shadows. High contrast luxury high speed macro photography on a completely pure black seamless background. Centered compact composition, group occupies 77% of image width and 72% of height with all ice cubes completely visible and surrounded on every side by absolute black, no boundaries. A very faint reflected caustic underneath fading to black. No glass, no text, no UI, no labels, no logo, no illustration, no border.

[snow.png](assets/snow.png)

> Square 1:1. Ultra-realistic product photography for a premium ice maker UI. A small sculptural mound of freshly crushed ice, entirely made of many small, irregular sparkling translucent shattered ice flakes and granules, plus a few scattered crystals falling down onto the peak. No cubes. A beautifully defined pointy little mountain of white slush with angular icy flecks. Floating, isolated on absolute pitch BLACK. Cold rim lighting with bright arctic white highlights, luminous turquoise-cyan and sapphire blue glow refracted through the densely packed crushed ice. Very high contrast high speed studio macro shot. Slightly from above. Centered compact group occupies 80% width and 67% height, plenty of absolute black on all sides, a faint light reflection right underneath. No containers, no glass or bowl, no utensils, no snow cones, no text, no UI, no logos, no border.

</details>
