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

**验证边界**　临时副本使用产品练习入口、固定版本 LAK `b060e21` 和 LVGL 9.6.0。已在 Linux 主机上验证协议头文件依赖的几种写法、版本宏、编译警告、错误用法及增量构建。本节打印的是产品版本，尚未读取 LVGL 版本，也未验证硬件。
