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

**验证边界**　在 66 的临时工程副本中完成两轮编译、运行和符号检查。使用 HEADLESS，未调用 `lak_linux_display_create()`，没有建立帧缓冲区、显示画面或测试 SAT62455 的显示、触摸和串口。
