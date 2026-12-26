# 9.2.5　PRIVATE、PUBLIC、INTERFACE 分别让谁获得头文件目录？

**2026-12-26　｜　Linux 主机　｜　CMake 3.26.5　｜　Unix Makefiles　｜　GCC 7.5.0**

[上一节　用 target_link_libraries 链接通信库](09-02-04-target-link-libraries.md)　·　[学习目录](README.md)

## 1. 先看一个容易读反的 PRIVATE

上一节的五种通信接口可以打包成同一份静态库。实测制库一次，归档中有 5 个成员。三个应用分别取出了 1 个、2 个、3 个成员。同一份库可以供编译环境兼容的多个产品使用。

现在看 AquaFrost 使用通信库时遇到的另一个问题。产品根目录写了下面这行。

```cmake
target_link_libraries(aquafrost PRIVATE lak_comm)
```

既然这里用了 `PRIVATE`，为什么产品的 `main.c` 仍然能直接包含 `comm_ringbuffer.h`？

读一条 CMake 命令时，先圈出括号里的第一个目标名。上面这条命令的主体是 `aquafrost`，它自己使用 `lak_comm`，可以获得该库公开给使用者的头文件目录。接下来要找的是通信库在哪里公开了这个目录。

## 2. 先确定当前目标，再问两个问题

打开 [communication/CMakeLists.txt 第 6–7 行](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/communication/CMakeLists.txt#L6-L7)。

```cmake
target_include_directories(lak_comm PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}/include")
target_compile_options(lak_comm PRIVATE -Wall -Wextra -Werror -Wpedantic)
```

这里两条命令的主体都是 `lak_comm`。`CMAKE_CURRENT_SOURCE_DIR` 在这个位置对应 LAK 的 `communication` 源码目录。先只讨论第一行中的头文件搜索目录。

1. 编译 `lak_comm` 自己的源文件时，编译器需要这个目录吗？
2. 编译使用 `lak_comm` 的目标时，编译器也需要这个目录吗？

| 关键字 | 当前目标自己获得目录 | 使用它的目标获得目录 |
|---|---|---|
| `PRIVATE` | 是 | 否 |
| `PUBLIC` | 是 | 是 |
| `INTERFACE` | 否 | 是 |

两个问题中的“自己”都指命令的第一个目标。换了命令，先重新确认这个目标是谁。

例如，只有库内部的 `.c` 文件要包含的辅助头文件目录，可以用 `PRIVATE`。库和应用都要用的 API 目录，可以用 `PUBLIC`。如果一个目标只负责向使用者提供头文件，自己没有源文件要编译，就可以用 `INTERFACE`。这类配置控制编译器的搜索路径，不会自动执行 `#include`。

## 3. 两份源文件，为什么都需要同一条路径？

[comm_ringbuffer.c 第 1 行](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/communication/src/comm_ringbuffer.c#L1) 和产品练习的 `main.c` 都包含了同一行。

```c
#include "comm_ringbuffer.h"
```

```text
产品根目录
├── main.c                                         ← aquafrost 编译
└── third_party/lvgl_app_kit/communication/
    ├── src/comm_ringbuffer.c                      ← lak_comm 编译
    └── include/comm_ringbuffer.h                  ← 两边都要找到
```

两个源文件都不和这个头文件放在同一目录。当前工程没有给它们另配搜索路径，因此它们都需要 `-I.../communication/include`。前面两个问题的答案都是“是”，所以目录设为 `PUBLIC`。

在产品中，`target_link_libraries(aquafrost PRIVATE lak_comm)` 让应用自己使用这份公开配置。此处的 `PRIVATE` 不会取消 `lak_comm` 已经提供给应用的目录。

## 4. 在自己的构建目录取证

从上一节已经配置过的 AquaFrost 根目录执行。以下命令只读生成文件。先猜两份文件的 `C_INCLUDES` 和 `C_FLAGS` 哪些相同，哪些不同。

```bash
grep -E '^(C_INCLUDES|C_FLAGS) =' \
  build-924/third_party/lvgl_app_kit/communication/CMakeFiles/lak_comm.dir/flags.make

grep -E '^(C_INCLUDES|C_FLAGS) =' \
  build-924/CMakeFiles/aquafrost.dir/flags.make
```

本机读取的结果如下，省略绝对路径前缀。

| 编译哪个目标 | C_INCLUDES | C_FLAGS |
|---|---|---|
| `lak_comm` | `-I.../communication/include` | `-std=c99 -Wall -Wextra -Werror -Wpedantic` |
| `aquafrost` | `-I.../communication/include` | `-std=c99` |

两个目标都有头文件目录。只有通信库带上了四个警告选项，因为 [第 7 行](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/communication/CMakeLists.txt#L7) 把它们设为 `PRIVATE`。两个目标都使用 C99，单看这一项无法证明它来自通信库。

### 为什么库自己的警告选项通常放在 PRIVATE？

另做一次只改第 7 行的实验。保持头文件目录为 `PUBLIC`，把通信库的四个警告选项从 `PRIVATE` 改成 `PUBLIC`。产品仍然使用 `target_link_libraries(aquafrost PRIVATE lak_comm)`。

本次产品入口保留了 `main(int argc, char const *argv[])`，函数体没有读取这两个参数。实测应用的 `C_FLAGS` 也增加了四个选项，随后编译器在 `main.c` 报错。

```text
error: unused parameter ‘argc’ [-Werror=unused-parameter]
error: unused parameter ‘argv’ [-Werror=unused-parameter]
```

当前组合下，编译器检查到了未用参数，`-Werror` 又把警告提升为错误。让库自行决定它的警告策略，产品也能独立选择自己的编译选项。项目中没有修改这行配置。

## 5. 把同一条配置分别改成三个关键字

本次实测在产品和固定版本 LAK 的临时副本中进行。三个构建目录互相独立，均设置 HEADLESS 并关闭两个示例。产品链接行和 C 源码保持不变，只替换通信库 `target_include_directories` 中的关键字。

| 头文件目录的设置 | 库有 -I | 应用有 -I | 单线程构建 aquafrost 的结果 |
|---|---|---|---|
| `PRIVATE` | 有 | 无 | 库生成成功，应用在 `main.c` 第 2 行找不到头文件 |
| `PUBLIC` | 有 | 有 | 两边均成功，程序运行，接口返回 0 |
| `INTERFACE` | 无 | 有 | 构建库时，`comm_ringbuffer.c` 第 1 行先报错，应用尚未编译 |

两种失败都发生在处理 `#include` 时，报错的头文件名称也相同。

```text
fatal error: comm_ringbuffer.h: No such file or directory
```

定位这类问题时，先读报错开头的源文件路径。确定是哪个目标正在编译它，再查该目标的 `flags.make`。如果是 `INTERFACE` 这一组，应用的编译规则虽然已经带有正确的目录，库本身却无法通过预处理。

## 6. 再往前看一层，目录能否通过中间库传过来？

先看真实源码。[lak_linux 的配置](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/CMakeLists.txt#L2-L7) 公开依赖 `lak_comm`。它的公开头文件 [comm_transport_fd.h 第 8 行](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/comm_transport_fd.h#L8) 又包含了通信库的 `comm_link.h`。应用只要包含这个端口头文件，预处理器就还需要找到里面引用的通信头文件。

```cmake
target_link_libraries(lak_linux PUBLIC lak_comm Threads::Threads)
```

在另一个临时对照中，应用只直接依赖 `lak_linux`，去掉原先直接使用 `lak_comm` 的那条路径。保留 `lak_comm` 自身的 `PUBLIC` 头文件目录和线程依赖。

```text
aquafrost  ──使用──▶  lak_linux  ──使用──▶  lak_comm
```

| 中间库如何使用 lak_comm | lak_linux 获得通信目录 | aquafrost 获得通信目录 |
|---|---|---|
| `PUBLIC` | 是 | 是，应用编译运行成功 |
| `PRIVATE` | 是 | 否，应用在 `main.c` 处理头文件时失败 |

这组结果只回答头文件目录是否传递。在这个静态库例子里，两组生成的应用链接命令都列出了 `liblak_comm.a`。不能根据链接命令中是否出现库名判断编译器有没有获得头文件目录。

## 7. 自测

1. 通信库新增一个 `internal/` 目录，只有它自己的 `.c` 文件要包含其中的头文件。给 `lak_comm` 设置这个目录时应该选哪个关键字？
2. 假设 `af_protocol` 自己编译时需要 `lak_comm` 的头文件，应用包含 `af_protocol.h` 时也需要这些头文件。应用只直接依赖 `af_protocol`。请补全 `target_link_libraries(af_protocol ____ lak_comm)` 并解释原因。
3. 如果把通信库头文件目录误设为 `INTERFACE`，两份 `flags.make` 中谁有这条路径？单独执行 `--target lak_comm` 会成功吗？

**验证边界**　使用 LAK `b060e21` 和 LVGL 9.6.0，在 Linux 主机上验证了三个关键字的直接使用、两种中间库配置和真实编译诊断。示例程序仅调用通信库函数，未验证串口收发或 SAT62455 硬件。
