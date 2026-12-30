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

## 7. 练习复盘　文字已经改成 Ready，为什么第一张图还是 AquaFrost？

### 先分清对象的位置和寿命

在普通布局下，`lv_obj_center(label)` 读取[父对象内容区的尺寸](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/core/lv_obj_pos.c#L796-L797)并[计算居中偏移](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/core/lv_obj_pos.c#L880-L884)。假设一个 200 × 100 的按钮没有内边距和边框，左上角位于 (140, 190)。它的中心为 (240, 240)，刚好也是 480 × 480 屏幕的中心。按钮向右平移 40 像素，标签中心也会来到 (280, 240)。参照对象始终是按钮。

在下方实验完成后，另做一次对照。把文字改回 `AquaFrost`，执行 `label = NULL;`，然后刷新显示器。实测局部变量为空，`lv_obj_get_child_count(screen)` 仍返回 1，输出像素与最初的画面完全相同。清空这个变量不会把控件从父对象的子对象列表中移除。退出时由显示器销毁流程连同屏幕一起删除标签。

### 读懂快照函数的参数和返回值

```c
bool lak_linux_display_snapshot(const char *path);
```

[声明](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/include/lak/linux_display.h#L18-L19)中的 `path` 指向一个文件路径字符串。例如从工程根目录运行时，`"build-932/A.ppm"` 会写入已有的 `build-932` 目录。函数以 `"wb"` 打开文件，同名文件会被覆盖，目录不会自动创建。返回 `true` 表示写入和关闭成功。路径无效、像素内存不存在或文件操作失败时返回 `false`。当前实现只有 HEADLESS 支持这个接口。

看[快照函数第 149–154 行](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L149-L154)，循环读取 `pixels[i]` 的红、绿、蓝分量并写入文件。函数没有查询标签文字，也没有主动刷新。负责把绘制结果写回 `pixels` 的是 [headless_flush](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L30-L39)。

### 实测两张快照

前提是已经把 `AquaFrost` 刷新到画面上，操作期间没有其他刷新。以下片段插在第一次刷新之后、设置启动成功之前。

```c
lv_label_set_text(label, "Ready");
if (!lak_linux_display_snapshot("build-932/A.ppm")) goto cleanup;
lv_refr_now(display);
if (!lak_linux_display_snapshot("build-932/B.ppm")) goto cleanup;
```

| 执行位置 | 通过 lv_label_get_text 读取的文字 | 整屏像素里能看到的文字 | 文件内容 |
|---|---|---|---|
| 最初已刷新 | AquaFrost | AquaFrost | 原图 |
| 保存 A 时 | Ready | AquaFrost | A 是 AquaFrost |
| 主动刷新后保存 B | Ready | Ready | B 是 Ready |

在 66 的临时副本中，A 与原图的 230,400 个像素逐个相同。B 和 A 相比有 1,495 个像素发生变化。B 保存完成后重新读取 A，它仍然保留原来的文字。两次保存都成功，程序正常退出，Valgrind 报告 0 个错误，退出时占用 0 B。

**排查思路**　如果输出文件显示旧文字，先检查 `lv_label_get_text()` 是否符合预期，再确认改字到保存之间是否完成了刷新。如果没有生成文件，检查返回值、工作目录和目标目录是否存在，避免把上次的文件误认为本次结果。

## 8. 连续改字时，哪些内容真正画出来了？

先把 `AquaFrost` 刷新到屏幕并保存为 `first.ppm`。随后连续设置 `Water` 和 `Ice`，保存 A。主动刷新一次，保存 B。再把文字改成 `Ready`，直接保存 C。整个过程中只有明确调用 `lv_refr_now(display)` 时才执行刷新。

| 保存位置 | 当前标签文字 | 快照中的文字 | 66 上的文件比较结果 |
|---|---|---|---|
| A | Ice | AquaFrost | A 与 first 完全相同 |
| B | Ice | Ice | B 与 A 不同 |
| C | Ready | Ice | C 与 B 完全相同 |

### 为什么能确定 Water 没画过？

只对比截图能看到保存时的画面。为了确认两次截图之间有没有短暂绘制过其他文字，临时实验还在标签的 `LV_EVENT_DRAW_MAIN` 事件中记录了当时的文字。下面是按执行顺序整理的观察结果。

1. 第一次刷新时，绘制事件读到 `AquaFrost`。
2. 设置 `Water` 后立即读取，确认标签文字已经是 `Water`。下一次设置将它替换为 `Ice`，两次设置之间没有绘制事件。
3. 保存 A 后主动刷新，绘制事件读到 `Ice`。
4. 设置 `Ready` 到保存 C 再到退出，没有新的标签绘制事件。

沿着 LVGL 9.6.0 的源码看，[设置文字时替换当前内容并标记更新](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/widgets/label/lv_label.c#L1070-L1086)。收到[标签绘制事件](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/widgets/label/lv_label.c#L893-L895)后，[绘制函数取出此刻的 label->text](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/widgets/label/lv_label.c#L934-L940)。同一帧分块绘制时可能多次收到绘制事件，所以不能把事件次数直接当成帧数。

**动手顺序**　先完成第 5 节的单张 `build-932/first.ppm`。确认文字居中、退出码为 0，再尝试复现上表。四张图都保存在构建目录时，可以从工程根目录用以下命令自查。

```bash
cmp build-932/first.ppm build-932/A.ppm && echo "first 与 A 相同"
cmp build-932/B.ppm build-932/C.ppm && echo "B 与 C 相同"
```

还要打开 B 确认其中的文字是 `Ice`。如果漏掉了刷新，仅靠两组文件相等也可能误判成功。以上结果来自 HEADLESS 临时副本，本次 Valgrind 检查未发现内存错误，程序退出时占用 0 B。

## 9. 首次实作排错　没有文件、画面全黑、保存失败却返回成功

检查顺序是先看编译警告，再定位程序停在哪一行，最后检查输出像素和退出码。三种现象的原因各不相同。

### 9.1 先查指针的方向

第一版代码能打印 `Active screen: 1`，接着在 `main.c` 第 43 行发生段错误。导致问题的语句如下，仅用于辨认错误。

```c
lv_obj_t *screen = lv_obj_get_display(display);
```

| 查找方向 | 传入 | 返回 |
|---|---|---|
| [lv_display_get_screen_active](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/include/lvgl/display/lv_display.h#L448-L454) | `lv_display_t *` 显示器 | `lv_obj_t *` 活动屏幕 |
| [lv_obj_get_display](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/include/lvgl/core/lv_obj_tree.h#L110-L115) | `const lv_obj_t *` 控件或屏幕 | `lv_display_t *` 所属显示器 |

这行代码触发两条 `-Wincompatible-pointer-types` 警告。传入的是显示器，函数要求的是对象。返回的是显示器指针，左侧却用对象指针接收。第 35 行已经正确查询了活动屏幕，后面可以沿用同一个查询接口，保存返回值并判空。不要用强制类型转换压掉警告。

### 9.2 为什么程序会在找父对象时崩溃？

66 上对原可执行文件的副本运行 GDB，调用顺序如下。为定位到行号，另在临时目录里给入口加上调试信息并核对了内存布局。

```text
main.c 第 43 行
  → lv_obj_get_display()
  → lv_obj_get_screen()
  → lv_obj_get_parent()
  → SIGSEGV
```

[lv_obj_get_display](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/core/lv_obj_tree.c#L289-L308) 会检查传入对象的父指针。如果存在父对象，就[沿着父指针寻找根屏幕](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/core/lv_obj_tree.c#L274-L286)。这时如果传入显示器的地址，同一段内存就会按完全不同的结构解释。

下面是本次 64 位 Linux 构建的实测布局。[显示器的成员定义](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/display/lv_display_private.h#L46-L55)和[控件的成员定义](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/core/lv_obj_private.h#L58-L65)可对照阅读。

| 起始地址后的偏移 | 显示器中实际保存的内容 | 当作控件时该位置对应的成员 |
|---|---|---|
| 0–7 字节 | 水平、垂直分辨率，各 4 字节，均为 480 | `class_p`，8 字节 |
| 8–15 字节 | 两个物理分辨率字段，各 4 字节，均为 -1 | `parent`，8 字节 |

[显示器初始化](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/display/lv_display.c#L85-L88) 时将两个物理分辨率字段设为 -1。GDB 看到偏移 8 和 12 处各为 `0xffffffff`，把这 8 字节当成父指针就读到了 `0xffffffffffffffff`。这个值非空，沿着它继续读取[父对象](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/core/lv_obj_tree.c#L311-L316)时发生段错误。具体偏移和数值只对应本次构建，不能依赖错误类型访问在其他平台产生相同结果。

### 9.3 每次只改一个条件

| 临时副本实验 | 实测结果 |
|---|---|
| 原样重新编译运行 | 两条指针类型警告，运行在快照前崩溃，没有生成 PPM |
| 只换成正确的活动屏幕查询函数 | 程序返回 0，文件为 691,215 字节，230,400 个像素全部为黑色 |
| 再在保存前主动刷新 | 背景为 `#06090D`，1,198 个非背景像素组成居中的 AquaFrost，与第 6 节参考画面一致 |
| 路径改为不存在的子目录，仍然忽略保存结果 | 没有生成文件，却打印启动成功并返回 0 |
| 检查返回值，失败时沿用原有清理段 | 正常路径返回 0，错误路径返回 1，两条路径都销毁显示器并清理 LVGL |

黑图也能有正确的文件大小。这里的 691,215 字节等于 15 字节的文件头加上 `480 × 480 × 3` 字节的 RGB 数据。[像素数组最初由 calloc 清零](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L90-L94)，尚未刷新时，设置好的背景色和文字都还没有写入该数组。

**自己修改时**　先检查 `screen` 再设置背景，创建标签后检查 `lb` 再设置文字。参考[示例的刷新及错误处理](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/examples/linux/app/demo_app.c#L191-L197)，只在快照保存成功后把 `exit_code` 设为 0。原有的 `if (display)` 清理逻辑可以继续使用。

**验证边界**　所有改动均在 66 的 HEADLESS 临时副本中验证。补齐检查后，正常保存和保存失败两次 Valgrind 检查均报告 0 个错误，退出时占用 0 B。未在实板上验证。

## 10. 第二次实作　用地址和文件字节检查自己的理解

### 10.1 强制转换能得到活动屏幕吗？

在 66 的临时副本中分别打印显示器地址、转换后的地址、活动屏幕地址和反向查询结果。用 `printf` 的 `%p` 打印地址时，实参转为 `void *`。以下用 A、B 代表该次运行中两个不同的地址，实际数值会随运行变化。

| 表达式 | 地址 | 执行了什么操作 |
|---|---|---|
| `display` | A | 取得显示器指针 |
| `(lv_obj_t *)display` | A | 在本机改变指针类型，仍指向原来的内存 |
| `lv_display_get_screen_active(display)` | B | [读取显示器保存的 act_scr 成员](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/display/lv_display.c#L784-L793) |
| `lv_obj_get_display(screen)` | A | [从有效的屏幕对象查回所属显示器](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/core/lv_obj_tree.c#L289-L308) |

把 A 转成另一种指针类型不会去读取 `act_scr`，也不会重新排列 A 处的结构体成员。若再把它传给期望控件的函数，函数会按控件布局查找 `parent`。在临时副本里给第一版的参数和返回值都加上强制转换后，编译警告数变成 0，但运行仍收到 `SIGSEGV`。错误类型访问属于未定义行为，其他构建可能出现不同现象。

### 10.2 黑色也要写三个字节

先不创建标签，从刚创建好的 HEADLESS 显示器导出全黑快照。随后创建并刷新标签，导出正式练习图片。两张 PPM 均为 691,215 B。由此可以排除控件数量、标签文字长度和标签尺寸对本次 PPM 大小的影响。

[快照实现](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L143-L154) 先写文件头，再按屏幕分辨率遍历所有像素。

| 写入内容 | 计算 | 字节数 |
|---|---|---:|
| `P6\n` | 两个字符和一个换行 | 3 |
| `480 480\n` | 三个数字、一个空格、三个数字、一个换行 | 8 |
| `255\n` | 三个数字和一个换行 | 4 |
| RGB 像素 | 480 × 480 × 3 | 691,200 |
| 合计 | 15 + 691,200 | 691,215 |

`\n` 在这里写成一个字节 `0A`。本次快照中黑色像素是 `00 00 00`，背景色像素是 `06 09 0D`，每个像素都占 3 字节。内存中的 XRGB8888 每像素占 4 字节，PPM 只写 R、G、B。本次转存的 PNG 为 1,390 B，压缩后的文件大小受画面内容影响。

在项目根目录执行以下命令，可以看到两个文件的实际字节数，以及 PPM 的 15 字节文件头和第一个像素。

```bash
wc -c build-932/first.ppm build-932/first.png
od -An -tx1 -N 18 build-932/first.ppm
```

### 10.3 同样返回 1，清理过程可能不同

本次复编未出现警告，生成的 PPM 和 PNG 均与练习目录中的文件逐字节一致。正常路径返回 0。把保存路径改到不存在的目录后，程序进入 `cleanup` 并返回 1。这两条路径的 Valgrind 结果均为 0 个错误，退出时占用 0 B。

另在副本中分别让 `screen`、`lb` 取空指针，专门测试入口的失败处理。此时显示器已经创建。直接 `return exit_code;` 会离开 `main`，跳过显示器销毁和 `lv_deinit()`。改用 `goto cleanup;` 后仍然返回 1，同时执行了清理。

模拟 `lb` 为空时，直接返回的版本退出时仍有 991,829 B 被引用，Valgrind 归为 `still reachable`。走统一清理的版本为 0 B。这只验证应用层判空分支，没有制造真实的内存耗尽，也不表示正常运行时发生了泄漏。

### 10.4 换成 800 × 480，再加 100 个标签

先看每一项实际存储的内容。[HEADLESS 的内存分配](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L90-L93) 按 `sizeof(uint32_t)` 计算，每个像素 4 B。[保存快照的循环](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L149-L153) 则把 R、G、B 放进 `uint8_t rgb[3]`，每次调用 `fwrite(rgb, 1, sizeof(rgb), file)` 只写出 3 B。

| 内容 | 计算 | 字节数 |
|---|---|---:|
| 32 行绘图缓冲区 | 800 × 32 × 4 | 102,400 |
| 整屏 XRGB8888 像素内存 | 800 × 480 × 4 | 1,536,000 |
| P6 文件 | 800 × 480 × 3 + 15 | 1,152,015 |

实测文件头为 `P6\n800 480\n255\n`，宽高各有三位数字，所以仍是 15 B。尺寸的十进制位数改变时，要重新计算文件头长度。

在 66 的临时副本中先绘制一个 AquaFrost 标签，再增加 100 个 Ice 标签。刷新后逐像素比较，18,900 个像素发生了变化，两张 PPM 都是 1,152,015 B。增加标签需要额外的对象和文字存储空间，但本次文件始终按 384,000 个像素写出。

**入口复测**　最新的 480 × 480 练习已经把两处提前返回改为统一清理。正常运行返回 0，复编后生成的 PPM 和 PNG 分别与练习目录中的图片逐字节一致。模拟活动屏幕和标签指针为空时均返回 1，三条路径的 Valgrind 结果均为 0 个错误，退出时占用 0 B。另测不存在的快照目录，程序执行清理并返回 1。所有测试均使用 HEADLESS。

**换算练习**　把宽度再改为 1024，高度改为 600。32 行绘图缓冲区占 131,072 B，整屏 XRGB8888 占 2,457,600 B。文件头 `P6\n1024 600\n255\n` 多一位数字，长度变为 16 B。按同一格式计算，PPM 为 `1024 × 600 × 3 + 16 = 1,843,216 B`。

[下一节　GUI 主循环与定时刷新](09-03-03-gui-loop.md)
