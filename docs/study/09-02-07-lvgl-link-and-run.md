# 9.2.7　让 AquaFrost 运行 LVGL，怎样证明库里的代码执行了？

**2026-12-29　｜　Linux 主机　｜　CMake 3.26.5　｜　Unix Makefiles　｜　GCC 7.5.0　｜　HEADLESS**

[上一节　编译选项、宏定义与头文件路径](09-02-06-cmake-compile-settings.md)　·　[学习目录](README.md)

## 1. 先预测两个结果

1. 程序打印出 `LVGL: 9.6.0`，能证明它从 `liblvgl.a` 中取出了函数吗？
2. 如果 `main.c` 没有调用创建显示器的接口，可以初始化 LVGL 并检查状态吗？

本节用同一份 CMake 配置做两轮实验。第一轮只读取版本，第二轮增加一次 LVGL 初始化和清理。两轮都保留 9.2.6 的产品版本宏和通信库调用，便于观察新增了什么。这里只验证库接入，暂不创建显示器、页面或事件循环。

## 2. 从产品找到 LVGL 目标

当前产品固定 LAK `b060e21`，LAK 固定 LVGL `80ca777e`，对应标签 `v9.6.0`。先在产品根目录看自己检出的版本。

```bash
git submodule status --recursive
```

产品已经通过 `add_subdirectory(third_party/lvgl_app_kit)` 引入 LAK。沿着下面三处源码查找。

| 位置 | 这一步提供了什么 |
|---|---|
| [LAK 顶层第 28–37 行](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/CMakeLists.txt#L28-L37) | 检查 LVGL 子模块，传入配置，再处理 `external/lvgl` |
| [LVGL 的 main.cmake 第 145–146 行](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/env_support/cmake/main.cmake#L145-L146) | 创建实际目标 `lvgl`，并为它定义别名 `lvgl::lvgl` |
| [LAK 的 Linux 端口第 9–12 行](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/CMakeLists.txt#L9-L12) | 创建 `lak_display_linux`，公开依赖 `lvgl::lvgl` 和数学库 `m` |

本次计划调用 LAK Linux 端口的毫秒计时函数，所以产品使用 `lak_display_linux`。注意同一文件里的 `lak_linux` 负责通信端口，两者职责不同。

```text
aquafrost
├── lak_comm
└── lak_display_linux
    ├── lvgl::lvgl  →  lvgl
    └── m
```

根据这条路径，产品可以获得 LVGL 的头文件目录和链接依赖。LVGL 已在 [这里公开目录](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/env_support/cmake/main.cmake#L300-L306)，本机编译命令中显示为 `-isystem`。产品无需再添加一次 LVGL 子目录或手写静态库路径。

## 3. 第一轮　读取头文件里的版本

保留根目录现有的 `add_executable`、`add_subdirectory` 和版本宏配置。在处理完 LAK 子目录后，把原来只链接 `lak_comm` 的一行替换成下面的内容。

```cmake
# 在本机严格 C99 模式下让 LVGL 获得 strnlen 的声明
target_compile_definitions(lvgl PRIVATE _POSIX_C_SOURCE=200809L)

target_link_libraries(aquafrost PRIVATE
    lak_comm
    lak_display_linux
)
```

这里额外设置 `_POSIX_C_SOURCE` 是为了解决实测出现的编译警告。严格 C99 模式下，66 主机的系统头文件默认没有提供 `strnlen` 的声明。[LVGL 的调用位置](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/stdlib/clib/lv_string_clib.c#L77-L82) 出现隐式声明警告。仅给实际目标 `lvgl` 加上这个 POSIX 宏后，重新构建没有该警告。`PRIVATE` 使它只用于该目标。此设置针对本次 Linux 环境，换工具链时应根据实际诊断决定是否保留。

在 `main.c` 顶部原有的头文件附近增加三行，其中 `<inttypes.h>` 和 `"lak/linux_display.h"` 为第二轮计时调用做准备。

```c
#include <inttypes.h>
#include <lvgl.h>
#include "lak/linux_display.h"
```

打开 [版本宏定义](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/include/lvgl/lv_version.h#L9-L12) 和 [三个版本函数](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/include/lvgl/lvgl.h#L259-L272)，先试着在 `return 0;` 前自己写一行，按主版本号、次版本号、补丁号的顺序打印。三个返回值都是 `int`。

```c
printf("LVGL: %d.%d.%d\n",
       lv_version_major(), lv_version_minor(), lv_version_patch());
```

先配置并生成构建规则。新目录名为 `build-927`，这一条命令结束时还没有生成本次实验的可执行程序。

```bash
cmake -S . -B build-927 -G "Unix Makefiles" \
  -DLAK_BACKEND=HEADLESS \
  -DLAK_BUILD_DEMO=OFF \
  -DLAK_BUILD_COMM_EXAMPLE=OFF
```

再构建应用并运行。首次编译 LVGL 需要处理较多源文件。指定应用目标即可，构建系统会按依赖带上 LVGL。

```bash
cmake --build build-927 --target aquafrost --parallel 4
./build-927/aquafrost
```

运行输出中应同时看到产品版本 `Version: 0.1.0` 和 `LVGL: 9.6.0`。产品版本来自根目录的 `project()`。LVGL 版本来自本次编译使用的 LVGL 头文件。可以在 `build-927/CMakeFiles/aquafrost.dir/main.c.o.d` 中搜索 `lv_version.h`，本次记录的文件位于 `external/lvgl/include/lvgl/`。

### 为什么打印版本还不够？

三个版本函数都在头文件中定义为 `static inline`，函数体直接返回版本宏。当前编译单元可以自己提供这些函数的代码。编译器也可能直接用常量代替调用。

在第二轮修改前先执行以下命令，保留输出。

```bash
cat build-927/CMakeFiles/aquafrost.dir/link.txt
nm -A build-927/CMakeFiles/aquafrost.dir/main.c.o build-927/aquafrost \
  | grep -E ' (lv_version_major|lv_init|lv_is_initialized|lv_deinit|lak_linux_tick_ms)$'
```

第一轮的链接命令中已经有 `liblak_comm.a`、`liblak_display_linux.a`、`liblvgl.a` 和 `-lm`。本机 `nm` 显示小写 `t lv_version_major`，表示当前文件内的局部代码符号。这里看不到 `U lv_init` 或 `T lv_init`。若开启优化，版本函数可能连局部符号都不保留。

## 4. 第二轮　调用真实的外部函数

CMake 和头文件保持不变。在版本打印之后、`return 0;` 之前增加以下代码。先预测三次查询分别会得到什么结果。

```c
printf("LAK tick: %" PRIu32 " ms\n", lak_linux_tick_ms());

printf("LVGL ready: %d", lv_is_initialized());
lv_init();
printf(" -> %d", lv_is_initialized());
lv_deinit();
printf(" -> %d\n", lv_is_initialized());
```

[LAK 的毫秒计时函数](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L42-L47) 用 `CLOCK_MONOTONIC` 读取单调时钟，返回类型是 `uint32_t`，每次运行的值都可能不同。`<inttypes.h>` 中的 `PRIu32` 为该整数类型提供适合当前平台的格式。它和相邻的字符串字面量会拼接成一个格式串。

| 调用 | 观察结果 | 源码依据 |
|---|---|---|
| 先查 `lv_is_initialized()` | 0 | [检查当前初始化状态](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/lv_init.c#L148-L156) |
| 调用 `lv_init()` 后再查 | 1 | [初始化完成时设置标志](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/lv_init.c#L397-L404) |
| 调用 `lv_deinit()` 后再查 | 0 | [清理完成后复位标志](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/lv_init.c#L523-L527) |

这里的查询只用于观察固定版本的一次生命周期。没有创建页面或显示器，所以无需销毁这些对象。完整应用会有更多资源，可以对照 LAK 示例中的 [初始化次序](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/examples/linux/app/demo_app.c#L148-L152) 和 [退出次序](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/examples/linux/app/demo_app.c#L199-L205)。

只改了 `main.c`，直接再次构建、运行，随后重复符号检查。

```bash
cmake --build build-927 --target aquafrost --parallel 4
./build-927/aquafrost
nm -A build-927/CMakeFiles/aquafrost.dir/main.c.o build-927/aquafrost \
  | grep -E ' (lv_version_major|lv_init|lv_is_initialized|lv_deinit|lak_linux_tick_ms)$'
```

下面摘自一次实际运行。毫秒值随运行时刻变化。

```text
LVGL: 9.6.0
LAK tick: 286657059 ms
LVGL ready: 0 -> 1 -> 0
```

| 检查位置 | 第二轮看到的记录 | 说明 |
|---|---|---|
| `main.c.o` | `U lak_linux_tick_ms`、`U lv_init`、`U lv_is_initialized`、`U lv_deinit` | 应用向外部请求这些函数 |
| `aquafrost` | 同名的四个大写 `T` | 本机未剥离符号的程序中包含这些函数定义 |
| 运行输出 | `0 -> 1 -> 0` | 程序实际执行了初始化和清理，查询结果随之变化 |

本次增量构建沿用了三个静态库，只重新编译应用入口并链接。版本宏说明编译时使用了哪一版头文件，符号表说明程序包含哪些定义，状态变化则展示运行时发生了什么。

## 5. 本节练习

1. 在产品中只写了 `lak_display_linux` 和 `lak_comm`，为什么应用的链接命令还有 `liblvgl.a`？请指出那条依赖声明。
2. 只执行第一轮，已经能打印 `9.6.0`。为什么仅凭这一行无法断定 `lv_init` 已经链接并执行？
3. 请贴出第二轮 `nm` 中两条以 `lv_init` 结尾的记录，分别解释它们。再说明运行结果中间的 `1` 代表什么。
4. 如果在第二轮的 `lv_init()` 后停留 30 毫秒，能看到第一帧画面吗？还需要哪些步骤？

## 6. 练习复盘　从初始化到第一帧

### 符号在程序里，函数执行过吗？

`lak_display_linux` 通过 `PUBLIC` 把 LVGL 的头文件目录和链接依赖传给使用者。查看 `link.txt`，可以看到 `liblak_display_linux.a` 和 `liblvgl.a` 仍然是两个独立的静态库。头文件里的 `static inline` 版本函数可以直接返回版本宏。

在第二轮的可执行文件上多查一个函数，回顾 9.2.4 讲过的静态库成员提取。

```bash
nm -A build-927/CMakeFiles/aquafrost.dir/main.c.o build-927/aquafrost \
  | grep -E ' (lv_init|lak_linux_tick_ms|lak_linux_display_create)$'
```

| 函数 | 本次的 `main.c.o` | 本次的 `aquafrost` | 运行时的证据 |
|---|---|---|---|
| `lv_init` | U | T | 初始化标志从 0 变为 1 |
| `lak_linux_tick_ms` | U | T | 打印了函数返回的毫秒数 |
| `lak_linux_display_create` | 没有该符号 | T | 入口没有调用它，初始化后查询默认显示器得到 `NULL` |

后两个函数都定义在 [linux_display.c](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L42-L62) 中。为了满足对计时函数的引用，链接器取出对应的目标文件。本次构建也保留了同一文件里的显示器创建函数。因此，`T` 能证明该函数的定义在程序里。要判断这次运行走了哪条路径，还需要观察调用、日志或状态变化。

### 时间过去了，谁来执行刷新？

先看 [LAK 注册时钟的那一行](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L62)。以下两行分别说明两种用法，进入 LAK 的显示器创建流程后，应用无需重复注册。

```c
uint32_t now = lak_linux_tick_ms();  // 立即调用，拿到这一次的毫秒数
lv_tick_set_cb(lak_linux_tick_ms);   // 传入函数指针，供 LVGL 以后读取时间
```

[回调类型](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/include/lvgl/tick/lv_tick.h#L30) 是 `typedef uint32_t (*lv_tick_get_cb_t)(void);`。从名字往外读，`*lv_tick_get_cb_t` 表示指针，右侧的 `(void)` 表示指向的函数不接收参数，左侧的 `uint32_t` 表示返回类型。LVGL [保存函数指针](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/tick/lv_tick.c#L95-L98)，以后每当 [lv_tick_get() 需要时间](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/tick/lv_tick.c#L45-L50)，就通过这个指针调用计时函数。

在当前 HEADLESS 配置中，创建显示器时 LAK 还会[分配缓冲区并注册刷新回调](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L92-L112)。LVGL 会[创建刷新定时器](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/display/lv_display.c#L125)和[默认活动屏幕](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/display/lv_display.c#L156-L159)。接下来由 GUI 主循环反复调用 [lv_timer_handler()](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/misc/lv_timer.c#L58-L102)，检查并执行到期的定时器。即使有了时钟，主线程只睡眠也不会主动执行这些任务。

### 在 66 上观察一次完整刷新

在临时副本中先尝试只调用 `lv_init()` 和一次 `lv_timer_handler()`。接着调用 `lak_linux_display_create(480, 480, NULL, NULL)`，检查创建成功后，把活动屏幕背景设为不透明的 `#2468AC`。通过 `LV_EVENT_FLUSH_START` 记录每次提交的区域，用 `lak_linux_display_snapshot()` 导出前后两张图，逐像素对比。

| 执行到哪一步 | 实测结果 |
|---|---|
| `lv_init()` 返回 | `lv_is_initialized()` 为 1，默认显示器仍为 `NULL` |
| 此时单独调用一次 `lv_timer_handler()` | 默认显示器仍为 `NULL` |
| LAK 创建显示器成功 | 默认显示器、活动屏幕均已存在，时钟回调指向 `lak_linux_tick_ms` |
| 设置背景后等待 30 毫秒 | LVGL 测得已过 30 毫秒，刷新 0 次，快照的 230400 个像素全黑 |
| 再调用一次 `lv_timer_handler()` | 本次整屏共提交 15 块，快照的 230400 个像素全部变为 `#2468AC` |
| 先销毁显示器，再调用 `lv_deinit()` | 默认显示器恢复为 `NULL`，初始化标志回到 0 |

为什么一帧有 15 次回调？本次使用 XRGB8888，每像素 4 字节。完整画面占 `480 × 480 × 4 = 921600` 字节，单个绘图缓冲区只容纳 `480 × 32 × 4 = 61440` 字节。按整屏宽度绘制时，第一块覆盖第 0–31 行，最后一块覆盖第 448–479 行，一共 `480 ÷ 32 = 15` 块。[headless_flush()](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L30-L39) 逐行复制像素，再用 `lv_display_flush_ready()` 告知 LVGL 这一块已经处理完，可以复用缓冲区。

这个次数只对应本次整屏刷新。局部更新时区域可能更小，没有到期的刷新任务或没有需要重绘的内容时，调用处理函数也可能一次都不提交。[LAK 示例主循环](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/examples/linux/app/demo_app.c#L174-L186) 会参考处理函数返回的等待时间，将每次休眠限制在 1–10 毫秒。实验中的 30 毫秒只用来观察等待期间发生的事。

### 自查两处容易写错的地方

- `_POSIX_C_SOURCE=200809L` 中的数字对应 2008 年 09 月。误写成 `20089L` 时，66 上严格 C99 编译会再次出现 `strnlen` 隐式声明警告。
- `lak_linux_tick_ms()` 返回 `uint32_t`，应配 `PRIu32`。`PRId32` 用于有符号整数。本机 GCC 的 `-Wall -Wextra` 没有提示这一处，额外开启 `-Wformat-signedness` 后可以检查出不匹配。

**验证边界**　前两轮实验只验证编译、链接、初始化和清理。复盘实验在 66 的临时副本中创建了 HEADLESS 显示器并核对内存画面。没有在 SAT62455 上验证物理屏幕、触摸或串口。临时工程和快照均已清理。

## 7. 收尾练习　同一个循环，换一种创建方式

假设已经设置好背景色，主循环里只执行 `lak_linux_sleep_ms(10)`。还要补什么？先确认创建显示器时调用了哪个函数。

| 调用位置 | 创建成功时已经具备 | 接下来要做的事 |
|---|---|---|
| 直接使用 LVGL 的 [lv_display_create()](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/display/lv_display.c#L156-L184) | 显示器对象、默认活动屏幕和刷新定时器 | 端口要提供时钟、绘图缓冲区、刷新回调，应用还要驱动定时器 |
| 使用 LAK 的 [lak_linux_display_create()](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L55-L115)，后端为 HEADLESS | 上述 LVGL 对象，加上时钟回调、一块绘图缓冲区、整屏像素存储区和刷新回调 | 在本题已有背景色的前提下，循环只缺 `lv_timer_handler()` |

`lv_tick_set_cb(lak_linux_tick_ms)` 传递函数指针。加上调用括号的 `lv_tick_set_cb(lak_linux_tick_ms())` 会先读取一个 `uint32_t`，其类型与所需的函数指针不匹配。[休眠函数](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L49-L53) 只调用系统的 `nanosleep`，时间在走，仍要由 GUI 线程调用处理函数来[执行到期回调](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/misc/lv_timer.c#L344-L356)。

### 把绘图缓冲区改成 48 行会怎样？

保持 XRGB8888、每次绘制整屏宽度。只在临时副本中同步调整了[容量上限检查、内存分配和传给 LVGL 的缓冲区大小](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L90-L111)。如果只改分配行数，LVGL 仍会按原来告知它的容量绘制。反过来，告知 LVGL 的容量如果超过实际分配大小，就有越界写入的风险。

| 计算项 | 32 行 | 48 行 |
|---|---|---|
| 单个绘图缓冲区 | 480 × 32 × 4 = 61,440 B | 480 × 48 × 4 = 92,160 B |
| 本次整屏提交次数 | 15 | 10 |
| 整屏像素存储区 | 921,600 B | 921,600 B |

增加的是绘图缓冲区的 30,720 B，即 30 KiB。`B` 代表字节，`b` 通常代表比特。两者相差 8 倍。

48 行实验中连续休眠三次，每次 10 ms。实测过去 30 ms，提交次数仍为 0。随后调用一次 `lv_timer_handler()`，第一块覆盖第 0–47 行，最后一块覆盖第 432–479 行，共 10 块。对比快照确认所有像素都变为目标颜色。这个实验验证了分块数量，没有测量渲染耗时或帧率。

[下一节　显示器的创建与销毁](09-03-01-display-lifecycle.md)
