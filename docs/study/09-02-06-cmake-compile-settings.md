# 9.2.6　让 CMake 把产品版本号传给 main.c

**2026-12-26　｜　Linux 主机　｜　CMake 3.26.5　｜　Unix Makefiles　｜　GCC 7.5.0**

[上一节　PRIVATE、PUBLIC 与 INTERFACE](09-02-05-cmake-visibility.md)　·　[学习目录](README.md)

## 1. 复盘　什么时候应该公开依赖？

假设 `aquafrost` 通过 `af_protocol` 使用 `lak_comm`。先看看别人包含 `af_protocol.h` 时，预处理器还要打开哪些头文件。

| 头文件的使用位置 | 在哪里声明依赖 | 临时工程实测 |
|---|---|---|
| 只有 `af_protocol.c` 包含 `comm_ringbuffer.h` | `af_protocol` 用 `PRIVATE` 声明对 `lak_comm` 的依赖 | 应用没有通信库的 `-I`，仍能编译运行 |
| `af_protocol.h` 包含 `comm_ringbuffer.h` 并使用 `comm_ringbuffer_t` | `af_protocol` 用 `PUBLIC` 公开对 `lak_comm` 的依赖 | 使用 `PRIVATE` 时，编译应用会在协议头文件里报错，改为 `PUBLIC` 后成功 |
| 协议头文件不需要通信库，但 `main.c` 自己也包含通信头文件 | 协议和应用各自声明 `PRIVATE` 依赖 | 补上应用自己的依赖后成功 |

第三种情况中，产品层可以这样声明，前提是这三个目标已经定义。

```cmake
target_link_libraries(af_protocol PRIVATE lak_comm)
target_link_libraries(aquafrost PRIVATE af_protocol lak_comm)
```

实际 LAK 里也有第二种情况。[comm_transport_fd.h 第 8 行](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/comm_transport_fd.h#L8) 包含通信库的头文件，对应 [lak_linux 的 PUBLIC 依赖](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/CMakeLists.txt#L6-L7)。以上协议模块只用于讲解依赖边界，产品模块设计仍留待后续实践。

## 2. 这次只维护一个版本号

目前练习工程在两个文件中写了 `0.1.0`。根目录的 `CMakeLists.txt` 定义产品版本。

```cmake
project(AquaFrost VERSION 0.1.0 LANGUAGES C)
```

而 `main.c` 的启动信息中又写了一次。

```c
printf(" Version: 0.1.0\n");
```

这样只改 CMake 时，程序仍会显示旧版本。本节目标是保留 `project()` 中的版本号，让 CMake 在编译应用时把它传给 C 代码。实际验收时只改一次 CMake 中的版本号，观察程序的输出能否跟着变。

## 3. 三种编译配置各自解决什么问题？

在 9.2.5 的基础上，保留 `target_link_libraries(aquafrost PRIVATE lak_comm)`。在产品根目录的 `CMakeLists.txt` 末尾增加两行。

```cmake
target_compile_options(aquafrost PRIVATE -Wall -Wextra)
target_compile_definitions(aquafrost PRIVATE AF_VERSION="${PROJECT_VERSION}")
```

| 配置 | 在编译命令里看什么 | 本次由谁提供 |
|---|---|---|
| 编译选项 | `-Wall -Wextra`，打开一组警告 | 应用自己的 `target_compile_options` |
| 预处理宏 | `-DAF_VERSION`，给 C 源码一个字符串 | 应用自己的 `target_compile_definitions` |
| 头文件搜索路径 | `-I.../communication/include` | [通信库公开的目录](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/communication/CMakeLists.txt#L6)，应用通过链接这个目标获得 |

两个新命令的第一个参数都是 `aquafrost`。应用的产品版本只给应用自己用。LAK 维护自己的编译选项，产品无需再给通信库加一份头文件目录。

在框架源码中可以对照 [LAK 顶层第 37 行](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/CMakeLists.txt#L37)。它使用同一个命令，把 `LAK_USE_SDL` 和 `LAK_USE_FBDEV` 这样的数值开关传给编译器。

### 从 CMake 变量到 C 字符串

```text
产品 CMakeLists.txt
    project(AquaFrost VERSION 0.1.0 LANGUAGES C)
        ↓ 配置时读取当前工程版本
    ${PROJECT_VERSION}  →  0.1.0
        ↓ target_compile_definitions
    编译 main.c 时定义 AF_VERSION
        ↓ 预处理器展开宏
    printf(" Version: %s\n", "0.1.0");
```

`${PROJECT_VERSION}` 在 CMake 配置阶段展开。C 编译器收到宏定义，效果相当于在源文件开头有一行 `#define AF_VERSION "0.1.0"`。不要再手写第二份宏定义。

这里的双引号要保留。去掉引号以后，编译器看到的宏值变成了 `0.1.0`，编译器无法把它解析为合法的 C 数值。本机在使用该宏的地方报 `too many decimal points in number`。

还要分清两个 `-D`。`cmake` 命令的 `-DLAK_BACKEND=HEADLESS` 给 CMake 设置缓存变量，编译命令里的 `cc -DAF_VERSION=...` 给 C 预处理器定义宏。CMake 缓存中的变量不会自动变成同名 C 宏。

## 4. 先动手，再对照

在 `main.c` 中找到打印版本号的那一行。先自己尝试用 `%s` 和 `AF_VERSION` 替换固定的版本字符串。保留上一节的通信库调用，便于确认它仍能正常工作。

从产品根目录执行以下命令，单独使用 `build-926`。

```bash
cmake -S . -B build-926 -G "Unix Makefiles" \
  -DLAK_BACKEND=HEADLESS \
  -DLAK_BUILD_DEMO=OFF \
  -DLAK_BUILD_COMM_EXAMPLE=OFF
cmake --build build-926 --target aquafrost --verbose
./build-926/aquafrost
```

尝试之后可以对照这一行。

```c
printf(" Version: %s\n", AF_VERSION);
```

如果沿用练习中的 `int main(int argc, char const *argv[])`，本机会报告两个未使用参数警告。原来的代码就没有使用这两个参数，这次打开警告后才显示出来。当前应用没有读取命令行参数的需求，可以将入口改为 `int main(void)`，再构建一次。以后需要解析命令行时，再按需求使用带参数的形式。

### 从生成文件验证

```bash
grep -E '^(C_DEFINES|C_INCLUDES|C_FLAGS) =' build-926/CMakeFiles/aquafrost.dir/flags.make
grep '^C_DEFINES' build-926/third_party/lvgl_app_kit/communication/CMakeFiles/lak_comm.dir/flags.make
```

第一条命令在本机输出以下三项，绝对路径的前缀已简写。

```text
C_DEFINES = -DAF_VERSION=\"0.1.0\"
C_INCLUDES = -I.../third_party/lvgl_app_kit/communication/include
C_FLAGS = -std=c99 -Wall -Wextra
```

反斜杠使双引号在执行编译命令时能保留下来。程序运行时打印的是 `Version: 0.1.0`。第二条命令检查通信库，本次它的 `C_DEFINES` 为空。

## 5. 增量构建验证

在临时副本中只把产品的 `project()` 版本从 `0.1.0` 改为 `0.1.1`，保留 C 源文件不变，再执行下面的命令。两个版本仅用于实验。

```bash
cmake -S . -B build-926
cmake --build build-926 --target aquafrost --verbose
./build-926/aquafrost
```

| 检查对象 | 本机实测 | 原因 |
|---|---|---|
| `main.c` | 内容不变 | 版本号由 CMake 提供 |
| `main.c.o` | 重新编译 | 编译命令里的宏值改变 |
| `liblak_comm.a` | 修改时间不变 | 通信库的源码和编译参数均未变化 |
| `aquafrost` | 重新链接，打印 `Version: 0.1.1` | 新的目标文件包含更新后的字符串 |

在自己的练习工程里做完这组对照后，将演示用的版本号改回 `0.1.0`，再构建并运行一次即可。

## 6. 本节练习

1. 如果只给 CMake 传入 `-DAF_VERSION=0.2.0`，而项目没有把这个缓存变量传给编译器，C 代码能直接使用这个宏吗？从生成文件的哪一行可以查证？
2. 如果把 CMake 里定义的宏值从 `"${PROJECT_VERSION}"` 改成 `${PROJECT_VERSION}`，为什么 `0.1.0` 会报错？同样的写法用于数字开关 `0` 或 `1` 又会怎样？
3. 临时把产品版本改为 `0.1.1` 后，为什么没有改动 `main.c` 也要重新编译它？请根据自己的构建日志说明通信库是否重新编译。

## 7. 练习复盘　把 -D 交给谁，把新版本写进哪个文件？

### 先核对宏名

```c
#define AF_DEBUG 1
#define AF_VERSION "0.1.0"
#define AF_SCREEN_WIDTH 480
```

`WIDTH` 和 `WINDTH` 是两个不同的标识符。即使值都写成 480，定义其中一个也不能让 C 代码使用另一个。

### 同样是 -D，命令开头决定了谁先读它

| 命令 | 谁处理 `-D` | 去哪里确认 |
|---|---|---|
| `cmake -S . -B build-926 -DAF_DEBUG=1` | CMake 设置构建目录中的缓存变量 | `build-926/CMakeCache.txt` |
| `cc -DAF_DEBUG=1 -c main.c` | C 编译器给预处理器定义宏 | 实际编译命令，或让预处理器列出宏 |

先做一个不需要改工程的实验。下面让编译器把空输入当成 C 源码，只运行预处理器，列出宏并过滤结果。

```bash
cc -DAF_DEBUG=1 -dM -E -x c /dev/null | grep AF_DEBUG
```

本机输出 `#define AF_DEBUG 1`。这解释了为什么看到 `-D` 很容易联想到预处理。再把同一个参数传给 CMake，观察它有没有出现在编译器收到的命令里。

在临时副本中给 `main.c` 增加 `printf("AF_DEBUG = %d\n", AF_DEBUG);`。只传 `cmake ... -DAF_DEBUG=1`，保留原来只设置 `AF_VERSION` 的构建规则。首次配置成功，CMake 提示项目没有用到 `AF_DEBUG`。随后编译失败。

| 检查位置 | 实测内容 |
|---|---|
| CMake 缓存 | `AF_DEBUG:UNINITIALIZED=1`，值已经保存，尚未指定缓存类型 |
| 应用 `flags.make` 的 `C_DEFINES` | 有 `AF_VERSION`，没有 `AF_DEBUG` |
| 编译 `main.c` | `error: ‘AF_DEBUG’ undeclared` |

若要让 CMake 的选项控制应用的数值宏，可以在创建 `aquafrost` 目标后加入下面两行。这个实验约定输入只用数字 0 或 1。

```cmake
set(AF_DEBUG 0 CACHE STRING "调试开关，取值为 0 或 1")
target_compile_definitions(aquafrost PRIVATE AF_DEBUG=${AF_DEBUG})
```

第一行给没有传参数的情况提供默认值 0。第二行等号左边是 C 宏名，右边是 CMake 读取的变量值。两边可以用不同的名字。传入 `-DAF_DEBUG=1` 后，应用编译命令出现 `-DAF_DEBUG=1`，程序输出 `AF_DEBUG = 1`。再改成 0，输出也变为 0。通信库没有得到这个宏。

在真实产品上也能找到同样的过程。根目录中的 `AF_VERSION="${PROJECT_VERSION}"` 把 CMake 工程版本提供给 C 源文件。

### 单独编译 main.c.o，旧程序会跟着改变吗？

前提是使用本节的 Unix Makefiles，已经在 `build-926` 中构建过一个版本，然后只改根目录 `project()` 的版本号。可以从 0.1.0 改到 0.1.1，也可以反过来。先记录旧程序的输出。

```bash
./build-926/aquafrost | grep Version
cmake -S . -B build-926
cmake --build build-926 --target main.o --verbose
strings build-926/CMakeFiles/aquafrost.dir/main.c.o | grep -E '^0[.]1[.][01]$'
./build-926/aquafrost | grep Version
```

这里的 `main.o` 是本机 CMake 为 Makefiles 生成的单文件构建目标。它更新应用的目标文件，停在链接之前。现在要求生成完整的程序。

```bash
cmake --build build-926 --target aquafrost --verbose
./build-926/aquafrost | grep Version
```

下面是从 0.1.0 改到 0.1.1 的实测记录。

| 到哪一步 | main.c.o 中的字符串 | 运行 aquafrost 的结果 |
|---|---|---|
| 修改版本号前 | 0.1.0 | 0.1.0 |
| 重新配置并只构建 main.o | 0.1.1 | 0.1.0 |
| 继续构建 aquafrost | 0.1.1 | 0.1.1 |

最后一步只执行了应用链接，日志出现 `Linking C executable aquafrost`。通信库始终未改动。已经生成的程序不会在启动时去读取旁边的 `main.c.o`。

可以打开 `build-926/CMakeFiles/aquafrost.dir/build.make`，找到两条关键依赖。左侧目标依赖右侧文件。

```makefile
CMakeFiles/aquafrost.dir/main.c.o: CMakeFiles/aquafrost.dir/flags.make
aquafrost: CMakeFiles/aquafrost.dir/main.c.o
```

**再练一次**　假设 CMake 缓存变量叫 `SHOW_LOG`，希望 C 代码中使用 `AF_DEBUG`。如何用一行 `target_compile_definitions` 将前者的数值传给后者？如果先只构建 `main.o`，运行旧程序会读到新值吗？

### 迁移练习　从 ENABLE_DEBUG 到 AF_DEBUG

**2026-12-28　｜　只用数字 0 和 1 的开关实验**

上一题的关键是等号右边取谁的值。假设用户在配置时传入 `-DENABLE_DEBUG=1`，C 源码使用 `AF_DEBUG`。下面两种写法在第一次构建时都能开启调试，第二次传入 0 才能看出差别。

| 产品的宏定义写法 | 传入 ENABLE_DEBUG=1 | 改为 ENABLE_DEBUG=0 |
|---|---|---|
| `AF_DEBUG=1` | 编译器收到 `-DAF_DEBUG=1` | 仍是 `-DAF_DEBUG=1` |
| `AF_DEBUG=${ENABLE_DEBUG}` | 编译器收到 `-DAF_DEBUG=1` | 变成 `-DAF_DEBUG=0` |

如果要给未指定开关的首次配置提供默认值，可以在创建 `aquafrost` 之后写下这两行。第一行设置缓存变量的默认值，第二行把它传给应用编译器。

```cmake
set(ENABLE_DEBUG 0 CACHE STRING "调试开关，取值为 0 或 1")
target_compile_definitions(aquafrost PRIVATE AF_DEBUG=${ENABLE_DEBUG})
```

从右往左读，先由 CMake 读取 `${ENABLE_DEBUG}`，再以 `AF_DEBUG` 为名字生成 C 宏。可以对照工程里已有的 `AF_VERSION="${PROJECT_VERSION}"`。版本是字符串，开关是整数，传 0 或 1 时不需要字符串引号。

临时副本中在 `main()` 返回前插入以下片段。第一行用来观察宏值，后面的条件编译用来观察功能是否启用。

```c
printf("AF_DEBUG = %d\n", AF_DEBUG);
#if AF_DEBUG
    printf("调试功能开启\n");
#endif
```

在已配置的练习副本中，用同一构建目录先传 1，再传 0。假设目录名为 `build-debug`，显示后端与示例开关沿用本节设置。

```bash
cmake -S . -B build-debug -DENABLE_DEBUG=1
cmake --build build-debug --target aquafrost
./build-debug/aquafrost

cmake -S . -B build-debug -DENABLE_DEBUG=0
grep '^ENABLE_DEBUG:' build-debug/CMakeCache.txt
grep '^C_DEFINES' build-debug/CMakeFiles/aquafrost.dir/flags.make
cmake --build build-debug --target aquafrost --verbose
./build-debug/aquafrost
```

两组实验分别从干净的构建目录开始。第二次配置时，两组缓存值都变成 0。写死常量的那组未重新编译，仍打印“调试功能开启”。读取缓存变量的那组重新编译了 `main.c` 并重新链接，运行时打印 `AF_DEBUG = 0`，没有调试提示。

### 宽度从 480 改到 800，哪一步能看到新值？

本例只改实验程序的 `AF_SCREEN_WIDTH` 数值宏，不改变产品屏幕配置。表中第三列表示用当时的目标文件单独生成一个临时程序后能读到的值，最后一列是实际执行原来的 `aquafrost` 所看到的值。

| 完成的操作 | 已生成的编译规则中的宽度 | main.c.o 中的宽度 | 运行 aquafrost |
|---|---:|---:|---:|
| 首次完整构建 | 480 | 480 | 480 |
| 只改 CMakeLists.txt | 480 | 480 | 480 |
| 只执行 CMake 配置和生成 | 800 | 480 | 480 |
| 只构建 main.o | 800 | 800 | 480 |
| 重新链接 aquafrost | 800 | 800 | 800 |

**自测**　假设配置时传入 `-DPANEL_WIDTH=800`，C 源码继续使用 `AF_SCREEN_WIDTH`。请独立写出一行 `target_compile_definitions`。然后把参数改为 480，预测重新配置后 `C_DEFINES` 中宽度宏的值。

## 8. 换一组宽高，旧程序在哪一步更新？

**2026-12-28　｜　AquaFrost 练习工程副本　｜　Unix Makefiles**

下面只验证数字如何进入程序，练习值与实机屏幕配置无关。两次都使用同一个构建目录 `build-panel`，并运行该目录里的可执行文件。

### 配置两个数值宏

在临时工程的 `CMakeLists.txt` 中，保留原来的版本宏，在创建 `aquafrost` 目标后追加以下配置。

```cmake
target_compile_definitions(aquafrost PRIVATE
    AF_SCREEN_WIDTH=${PANEL_WIDTH}
    AF_SCREEN_HEIGHT=${PANEL_HEIGHT}
)
```

在 `main()` 返回前加入两行。

```c
printf("width = %d\n", AF_SCREEN_WIDTH);
printf("height = %d\n", AF_SCREEN_HEIGHT);
```

### 第一次，配置并构建 480 × 800

```bash
cmake -S . -B build-panel -G "Unix Makefiles" \
  -DLAK_BACKEND=HEADLESS -DLAK_BUILD_DEMO=OFF -DLAK_BUILD_COMM_EXAMPLE=OFF \
  -DPANEL_WIDTH=480 -DPANEL_HEIGHT=800
cmake --build build-panel --target aquafrost
./build-panel/aquafrost
```

输出宽 480、高 800。下面只改命令行上的两个数，不改这两份源码。

### 第二次，先只配置 1024 × 600

```bash
cmake -S . -B build-panel -DPANEL_WIDTH=1024 -DPANEL_HEIGHT=600
grep -E '^PANEL_(WIDTH|HEIGHT):' build-panel/CMakeCache.txt
grep '^C_DEFINES' build-panel/CMakeFiles/aquafrost.dir/flags.make
./build-panel/aquafrost
```

同一个构建目录里，显式传入的新值会更新原有缓存项。实测 `C_DEFINES` 中已经出现 `-DAF_SCREEN_WIDTH=1024` 和 `-DAF_SCREEN_HEIGHT=600`。这说明下一次编译会得到新值。这一步还没有重新生成 `main.c.o` 和 `aquafrost`，所以此时运行仍输出宽 480、高 800。

### 继续构建并运行

```bash
cmake --build build-panel --target aquafrost --verbose
./build-panel/aquafrost
```

即使 `main.c` 内容没变，传给编译器的宏定义也变了。构建日志中先出现 `Building C object CMakeFiles/aquafrost.dir/main.c.o`，随后出现 `Linking C executable aquafrost`。通信库沿用已有文件。

| 检查时点 | 编译规则中的宽 × 高 | 运行同一个路径下的程序 |
|---|---|---|
| 第一次完整构建后 | 480 × 800 | 480 × 800 |
| 第二次配置和生成后 | 1024 × 600 | 480 × 800 |
| 第二次完整构建后 | 1024 × 600 | 1024 × 600 |

**自测**　从第一次构建完成的状态重新做实验。假设第二次只传 `-DPANEL_WIDTH=1024`，没有传 `PANEL_HEIGHT`。同一个构建目录中，省略的缓存项会保留上一次的值。预测只配置后和完整构建后，程序各打印多少？

### 自测复盘　配置更新时，程序文件变了吗？

沿用上面的练习副本，先把尺寸恢复到 480 × 800 并完成构建。下面用 `cp` 留一份旧程序，用 `cmp` 逐字节比较重新配置前后的可执行文件。

```bash
cmake -S . -B build-panel -DPANEL_WIDTH=480 -DPANEL_HEIGHT=800
cmake --build build-panel --target aquafrost
old=$(mktemp)
cp build-panel/aquafrost "$old"

cmake -S . -B build-panel -DPANEL_WIDTH=1024
grep -E '^PANEL_(WIDTH|HEIGHT):' build-panel/CMakeCache.txt
cmp -s "$old" build-panel/aquafrost && echo '程序文件逐字节相同'
./build-panel/aquafrost

cmake --build build-panel --target aquafrost
./build-panel/aquafrost
rm -- "$old"
```

| 执行到哪一步 | 缓存中的宽 × 高 | 运行程序输出的宽 × 高 |
|---|---|---|
| 首次完整构建 | 480 × 800 | 480 × 800 |
| 在同一目录只重新配置宽度 | 1024 × 800 | **480 × 800** |
| 继续构建应用 | 1024 × 800 | 1024 × 800 |

第二行最值得停下来检查。高度沿用缓存中的 800，宽度的新值 1024 已经出现在 `flags.make` 中，供下次编译使用。此时 `cmp` 确认两份程序内容完全相同。程序中的 `printf` 使用已编译进去的常量，运行时没有读取 `CMakeCache.txt` 的代码。

最后一步的构建日志出现了 `Building C object` 和 `Linking C executable`。这两步让新宽度先进入 `main.c.o`，再进入 `aquafrost`。若怀疑运行的是旧程序，先确认实际执行的路径，再查该路径下的程序是否已经重新链接。

**验证边界**　临时副本使用产品练习入口、固定版本 LAK `b060e21` 和 LVGL 9.6.0。已在 Linux 主机上验证协议头文件依赖的几种写法、版本宏、编译警告、错误用法及增量构建。本节打印的是产品版本，尚未读取 LVGL 版本，也未验证硬件。
