# 9.2.1　CMake 工程与可执行目标

**2026-12-24　｜　Linux 主机　｜　CMake 3.26.5　｜　GCC 7.5.0　｜　C99**

**本节问题**　一个工程叫 AquaFrost，目录里有 `water.c` 和 `ice.c`。最后会生成哪个程序？要回答这个问题，先找出 CMake 定义了几个可执行目标，再看每个目标用到了哪些源文件。

## 1. 先看真实的 LAK 示例

[LAK 顶层 CMakeLists.txt 第 1～8 行](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/CMakeLists.txt#L1-L8) 声明的工程名是 `lvgl_app_kit`。[Linux 示例第 33～36 行](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/examples/linux/CMakeLists.txt#L33-L36) 中有这两条命令。

```cmake
add_executable(lak_demo main.c)
target_link_libraries(lak_demo PRIVATE demo_app)
```

第一条定义可执行目标 `lak_demo`，列出它直接编译的源文件 `main.c`。第二条让这个目标链接 `demo_app` 库。[示例的 main.c](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/examples/linux/main.c#L3-L6) 只负责调用应用入口。先记住这个对应关系，库的组织与链接会在后续小节展开。

## 2. 从一个能运行的程序开始

下面的实验分别在三个空目录中进行。示例只需要 C 编译器，不依赖串口、LVGL 或显示设备。现阶段先把 CMake 目标与 C 语言入口的关系弄清楚。

### 实验 A　声明工程与创建程序

在第一个目录中创建 `CMakeLists.txt`。

```cmake
cmake_minimum_required(VERSION 3.16)
project(AquaFrost VERSION 0.1.0 LANGUAGES C)

set(CMAKE_C_STANDARD 99)
set(CMAKE_C_STANDARD_REQUIRED ON)
set(CMAKE_C_EXTENSIONS OFF)

add_executable(aquafrost main.c)
```

| 写法 | 它决定了什么 |
|---|---|
| `cmake_minimum_required(VERSION 3.16)` | 配置所需的最低 CMake 版本及相应策略兼容行为 |
| `project(AquaFrost VERSION 0.1.0 LANGUAGES C)` | 工程名、版本及启用的语言 |
| `CMAKE_C_STANDARD 99` | 给随后创建的 C 目标设置默认标准 |
| `CMAKE_C_STANDARD_REQUIRED ON` | 要求指定的标准，避免降级到更早的标准模式 |
| `CMAKE_C_EXTENSIONS OFF` | 关闭编译器的扩展模式。本次编译命令里能看到 `-std=c99` |
| `add_executable(aquafrost main.c)` | 创建名为 `aquafrost` 的可执行目标，并将 `main.c` 纳入该目标 |

同一目录中的 `main.c` 可采用下面的无参数写法。

```c
#include <stdio.h>

int main(void)
{
    puts("========================");
    puts(" AquaFrost");
    puts(" Version: 0.1.0");
    puts("========================");
    puts("AquaFrost started");
    return 0;
}
```

在该目录运行以下命令。

```bash
cmake -S . -B build
cmake --build build --verbose
./build/aquafrost
```

`-S .` 指定源码目录，`-B build` 指定构建目录。第一条命令配置并生成构建规则，第二条按规则编译和链接，第三条执行程序。这里只需要知道三个动作各自产生什么。

```text
========================
 AquaFrost
 Version: 0.1.0
========================
AquaFrost started
```

**对照实验**　保留 `main.c`，仅去掉最后一行 `add_executable`，改用新的空构建目录。实测 CMake 配置成功，构建过程没有生成任何 `.o` 文件，也没有生成 `aquafrost`。仅把文件放进源码目录不会让 CMake 自动选它作为程序入口。旧构建目录可能残留上一次生成的程序，容易误判。

**练习代码复盘**　这次提交笔记前，已将工作区中的原始练习另行编译运行，进程返回 0。原练习使用 `printf`，最后的 `\n\n` 会多留一行空白。附加 `-Wall -Wextra -Wpedantic` 检查时，GCC 提示 `argc` 和 `argv` 未使用。无需读取命令行参数时，推荐上例的 `int main(void)`。将来需要读取参数时，可写成 `int main(int argc, char *argv[])`。

工程版本和程序里打印的版本字符串目前分别写在两个文件中，只改 `project(AquaFrost VERSION ...)` 并不会自动改变 C 程序输出。后续可以再学习如何让 CMake 把版本传给程序。

## 3. 一个工程可以有几个程序？

### 实验 B　两个程序，各有一个入口

在第二个目录中创建以下三个文件。

**CMakeLists.txt**

```cmake
cmake_minimum_required(VERSION 3.16)
project(AquaFrost LANGUAGES C)
add_executable(water water.c)
add_executable(ice ice.c)
```

**water.c**

```c
#include <stdio.h>

int main(void)
{
    puts("water");
    return 0;
}
```

**ice.c**

```c
#include <stdio.h>

int main(void)
{
    puts("ice");
    return 0;
}
```

先指定只构建一个目标，再执行默认构建。

```bash
cmake -S . -B build
cmake --build build --target water
./build/water
cmake --build build
./build/ice
```

| 动作 | 这一刻构建目录里的程序 |
|---|---|
| 第一次指定 `--target water` | 只有 `water` |
| 随后执行默认构建 | `water` 和 `ice`，没有 `aquafrost` |

两个文件都定义了 `main`，为什么没冲突？因为有两次独立的链接，每次只用了一个入口。

```text
water.c  →  water.c.o  →  water
ice.c    →  ice.c.o    →  ice
```

比较下面两种组织方式。假设没有另外设置输出文件名。

| 目标定义 | 默认结果 | 入口要求 |
|---|---|---|
| `add_executable(water water.c)` 和 `add_executable(ice ice.c)` | 两个程序 | 各自有一个 `main` |
| `add_executable(aquafrost main.c water.c ice.c)` | 一个程序 | 三个源文件合起来有一个 `main`，其他文件提供业务函数 |

若直接把实验 B 的两个文件塞到同一个目标，两个 `main` 会在链接时产生重复定义。将来做净水制冰机时，出水与出冰是同一个显示板程序内的两项功能。只有确实需要独立运行的程序，才需要分别定义可执行目标。

## 4. 声明正确，为什么仍然链接失败？

### 实验 C　同一个程序漏掉一份实现

在第三个目录放入以下文件。

**service.h**

```c
int service_value(void);
```

**service.c**

```c
#include "service.h"

int service_value(void)
{
    return 42;
}
```

**main.c**

```c
#include <stdio.h>
#include "service.h"

int main(void)
{
    printf("value=%d\n", service_value());
    return 0;
}
```

**CMakeLists.txt**　先故意漏掉 `service.c`。

```cmake
cmake_minimum_required(VERSION 3.16)
project(AquaFrost LANGUAGES C)
add_executable(aquafrost main.c)
```

```bash
cmake -S . -B build
cmake --build build
```

实测日志节选如下。

```text
[ 50%] Building C object CMakeFiles/aquafrost.dir/main.c.o
[100%] Linking C executable aquafrost
main.c:(.text+0x5): undefined reference to `service_value'
collect2: error: ld returned 1 exit status
```

编译器看到了 `service.h` 中的声明，知道调用时需要什么参数、返回什么类型，因此成功生成 `main.c.o`。链接器需要函数实现，当前目标却只有 `main.c.o`，也没有其他库提供实现。`[100%]` 表示构建任务的进度，最后一步仍可能失败。

将最后一行改为以下内容，然后重新构建。

```cmake
add_executable(aquafrost main.c service.c)
```

```bash
cmake -S . -B build
cmake --build build
./build/aquafrost
```

实测输出为 `value=42`。

**进一步验证**　用 Linux 的 `nm` 查看两个目标文件中的符号。

```bash
nm build/CMakeFiles/aquafrost.dir/main.c.o | grep service_value
nm build/CMakeFiles/aquafrost.dir/service.c.o | grep service_value
```

```text
                 U service_value
0000000000000000 T service_value
```

`U` 表示该目标文件引用了尚待解析的符号，`T` 表示该目标文件在代码段中提供了这个全局符号的定义。链接器把调用和定义关联起来。准确的文件路径、地址和日志格式可能随编译器与生成器而变化。

## 5. 复习与排查

| 现象 | 优先检查 |
|---|---|
| 配置成功却没有程序 | 是否定义了可执行目标？是否构建了该目标？是否查看了正确的构建目录？ |
| 报找不到头文件 | 头文件路径、包含目录、文件名大小写 |
| `undefined reference` | 提供实现的源文件或库是否参加了该目标的链接？符号名是否一致？ |
| `multiple definition of main` | 同一个程序是否包含了两个入口？ |

**练习**

1. 只把实验 B 的工程名改为 `Kitchen`，两份可执行文件的名字会改变吗？
2. 需要把出水和出冰放在同一个程序中时，三个文件应怎样分配 `main` 和业务函数？
3. 实验 C 中，为什么失败以后仍然能找到 `main.c.o`？只把 `service.h` 列入目标能解决问题吗？

本节验证范围为 Linux 主机上的 C 程序与 CMake 构建。实验没有链接 LAK，也未接入串口或实际硬件。后续将沿着 `main.c → main.c.o → aquafrost` 这条路径理解构建过程。
