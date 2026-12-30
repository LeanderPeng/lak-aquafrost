# 9.3.2　创建第一个标签，导出第一帧画面

**2026-12-30　｜　66 主机　｜　LVGL 9.6.0　｜　HEADLESS　｜　480 × 480**

[上一节　显示器的创建与销毁](09-03-01-display-lifecycle.md)　·　[学习目录](README.md)

## 1. 标签已经有文字，为什么截图还是空的？

接着 9.3.1 的入口练习，在默认活动屏幕正中间显示一个 `AquaFrost` 标签。只画一帧，保存后沿用已有的 `cleanup` 退出。这个实验用来理解控件怎样变成像素，暂时不涉及导航、常驻循环或正式的开机页面。

先想一个问题。设置文字后，用 `lv_label_get_text(label)` 读到了 `AquaFrost`，这时直接调用 `lak_linux_display_snapshot()`，就一定能看见这行字吗？

## 2. 第一个标签应该挂在哪里？

上一节用 `lv_display_get_screen_active(display) != NULL` 检查活动屏幕是否存在。这一节要保留它返回的指针。

```c
lv_obj_t *screen = lv_display_get_screen_active(display);
```

[这个函数](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/display/lv_display.c#L784-L793) 返回显示器当前的活动屏幕。`lv_display_create()` 内部已经[创建默认活动屏幕](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/display/lv_display.c#L156-L159)，应用不需要再新建一块屏幕。

```text
display    lv_display_t *    显示器，管理分辨率、绘图缓冲区配置和刷新
   │
   └── screen    lv_obj_t *    当前显示的根对象
          │
          └── label    lv_obj_t *    屏幕上的文字控件
```

阅读 [lv_label_create 的实现](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/widgets/label/lv_label.c#L120-L126)。它要求传入一个 `lv_obj_t *parent`。在本节的对象树中，标签的直接父对象就是活动屏幕。

- `display` 指向显示器，类型是 `lv_display_t *`，不能把它强制转换成控件指针来充当父对象。
- 传入 `screen` 时，LVGL 会把新标签加入父对象的[子对象列表](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/core/lv_obj_class.c#L94-L104)。
- 传入 `NULL` 时，固定版本会走[新建屏幕的分支](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/core/lv_obj_class.c#L57-L81)，不会自动把标签挂到当前屏幕上。

## 3. 让标签拥有文字和位置

| 函数 | 看源码时应关注什么 |
|---|---|
| [lv_label_set_text](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/widgets/label/lv_label.c#L132-L137) | 第一个参数是要修改的标签，第二个参数是字符串 |
| [复制外部字符串](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/widgets/label/lv_label.c#L1070-L1086) | 给标签单独分配文字存储空间，复制内容，标记文字需要更新 |
| [lv_obj_center](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/core/lv_obj_pos.c#L1268-L1273) | 等价于相对父对象居中，横向和纵向偏移都是 0 |

本节让标签直接挂在活动屏幕上，所以居中后位于整屏中央。以后如果把标签放入按钮，同样的居中函数会使标签对齐到按钮中央。

### 指针的生命周期

`screen` 和 `label` 都是指针变量。局部变量离开作用域或被重新赋值，不会自动删除已经挂到对象树里的控件。例如，创建标签的函数返回后，只要父对象仍保留这个标签，标签就可以继续参与绘制。

调用普通的 `lv_label_set_text(label, "AquaFrost")` 时，LVGL 保存一份文字副本。另一个接口 [lv_label_set_text_static](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/widgets/label/lv_label.c#L171-L191) 直接记录传入的地址。若传给后者的是函数内的局部字符数组，函数返回后数组的生命周期就结束了，后续绘制时再读取会有问题。本节先用普通接口。

退出时保持上一节的清理顺序。[LAK 销毁显示器](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L123-L141) 时，LVGL [删除屏幕](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/display/lv_display.c#L234-L239)，[递归删除子控件](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/core/lv_obj_tree.c#L690-L695)，[标签析构函数释放动态文字](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/widgets/label/lv_label.c#L801-L808)。在这条路径上无需再单独释放标签，销毁后也不能再通过旧指针查询控件。

## 4. 从控件到像素，再到文件

```text
标签中的文字、样式、位置
    ↓  lv_refr_now(display)
更新布局，重绘需要刷新的区域
    ↓  headless_flush()
把分块绘制的结果复制到整屏像素数组 pixels
    ↓  lak_linux_display_snapshot(path)
把 pixels 的 RGB 分量写入 PPM 文件
```

[lv_refr_now](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/core/lv_refr.c#L88-L103) 主动执行显示刷新，刷新过程中会[更新布局](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/core/lv_refr.c#L410-L418)。[headless_flush](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L30-L39) 将每块绘制结果逐行复制到 `pixels`。观察 [LAK 快照函数](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L143-L159)，它只读取已有的像素并写文件。返回成功只能说明写文件成功。

本节可以参考 [LAK 示例的截图顺序](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/examples/linux/app/demo_app.c#L191-L197)，用一次主动刷新取得静态画面。上一节提到的 `lv_timer_handler()` 仍然用于[持续运行的 GUI 主循环](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/examples/linux/app/demo_app.c#L174-L186)，处理刷新及其他到期的定时器。

## 5. 先预测，再动手

1. 如果已有 `display`、`screen` 和 `label` 三个指针，哪两个类型相同？谁是标签的直接父对象？
2. 已经画出 `AquaFrost`，随后把文字改成 `Ready`。期间没有执行其他刷新。先保存一次，调用 `lv_refr_now(display)`，再保存一次，两张图各显示什么？
3. 主动刷新前只执行 `label = NULL;`，没有删除控件。屏幕上的文字还会出现吗？为什么？

### 自己实现时的检查清单

- 在显示器创建成功后、打印启动成功和设置 `exit_code = 0` 之前安排练习代码。原有显示器失败分支和统一清理段继续保留。
- 取得活动屏幕，检查指针，再创建一个标签。设置文字并居中。
- 对显示器执行一次主动刷新，再保存为 `build-932/first.ppm`。检查快照函数的布尔返回值，失败时报告原因，进入清理段并保留非零退出码。
- 先确认能输出文字，再对照下列样式。颜色来自[项目交互稿](../ui/index.html)，字体已在 [LAK 配置](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/config/lv_conf.h#L19-L22)中启用。样式应在刷新之前设置。

```c
lv_obj_set_style_bg_color(screen, lv_color_hex(0x06090D), 0);
lv_obj_set_style_bg_opa(screen, LV_OPA_COVER, 0);
lv_obj_set_style_text_color(label, lv_color_hex(0x70E4FF), 0);
lv_obj_set_style_text_font(label, &lv_font_montserrat_28, 0);
```

以下命令从工程根目录执行。快照相对路径从程序运行时的工作目录解析。为避免误看上一次的文件，确认本次程序成功退出后再打开图片。

```bash
cmake -S . -B build-932 -G "Unix Makefiles" \
  -DLAK_BACKEND=HEADLESS \
  -DLAK_BUILD_DEMO=OFF \
  -DLAK_BUILD_COMM_EXAMPLE=OFF
cmake --build build-932 --target aquafrost --parallel 6
./build-932/aquafrost && pnmtopng build-932/first.ppm > build-932/first.png
```

66 上的 `pnmtopng` 用于把实际画面转存成方便查看的 PNG。若要单独观察应用退出码，单独运行 `./build-932/aquafrost`，紧接着执行 `echo "$?"`。构建目录和快照都不提交。

## 6. 对照实验与复盘

在临时工程副本里，先单独刷新纯色背景。这样能把背景色的变化和文字的变化分开。每一步保存一张 P6 PPM，读取文件头之后的 RGB 字节进行比较。

| 观察时刻 | 66 主机上的实际结果 |
|---|---|
| 创建显示器、设置背景样式，尚未刷新 | 初始像素全黑 |
| 只刷新背景 | 230,400 个像素均为 `#06090D` |
| 创建标签、设置文字并居中，尚未再次刷新 | 能读回 `AquaFrost`，快照与上一张逐像素相同 |
| 调用 `lv_refr_now(display)` 再保存 | 相对纯色背景有 1,198 个像素发生变化，文字可见 |

标签布局框为 148 × 30，左上角为 (166, 225)，右下角为 (313, 254)。用 `(480 - 148) / 2 = 166`、`(480 - 30) / 2 = 225` 可以复核居中位置。布局框中包含字形周围的空白，发生颜色变化的像素只占其中一部分。

去掉中间的背景刷新和观测步骤后，只在标签设置完成时刷新一次。输出与上表最后一帧逐像素一致。另将路径指向不存在的目录，快照失败，程序销毁显示器、清理 LVGL 并返回 1。

**验证边界**　使用学生 9.3.1 入口的临时副本编译运行。对照实验的 Valgrind 结果为 0 个错误，退出时占用 0 B。本次验证了 HEADLESS 内存渲染和文件导出，未测试 SAT62455 实体屏幕、触摸或串口。实验数字与当前字体和样式有关。
