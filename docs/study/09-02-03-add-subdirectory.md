# 9.2.3　用 add_subdirectory 引入 LAK，哪些代码进了应用？

**2026-12-24　｜　Linux 主机　｜　CMake 3.26.5　｜　Unix Makefiles　｜　GCC 7.5.0**

[上一节　从 main.c 到可执行程序](09-02-02-compile-and-link.md)　·　[学习目录](README.md)

## 1. 从出水阀的链接错误说起

`main()` 调用 `start_water()`，后者再调用 `open_valve()`。三个文件都编译成功，按定义和调用顺序摘出 `nm` 中与题目有关的五条记录。

| 目标文件 | 自己定义的函数 | 需要别处提供的函数 |
|---|---|---|
| `main.o` | `T main` | `U start_water` |
| `water.o` | `T start_water` | `U open_valve` |
| `driver.o` | `T open_valve` | 无 |

若只写 `add_executable(aquafrost main.c water.c)`，这个目标没有安排编译 `driver.c`，链接时也收不到它的实现。假定没有其他库提供该函数，链接器会报告 `undefined reference to 'open_valve'`。

在临时目录里刻意把三个文件都编译成了 `.o`，再只改变链接输入。

```bash
cc main.o water.o -o quiz
cc main.o water.o driver.o -o quiz
```

第一条仍报相同的错误，第二条成功，程序可以运行。**排查时先看谁需要这个符号，谁提供它，再看提供者有没有出现在这次链接中。** 这个方法也能用来检查产品和框架的关系。

## 2. 让 CMake 读到框架的构建规则

9.1 中，Git 子模块把固定版本的 LAK 和 LVGL 放在磁盘上。现在产品根目录的 CMake 只定义了一个可执行目标 `aquafrost`。试着让它再读一份文件。

在 AquaFrost 根目录的 `CMakeLists.txt` 中，保留上节的 C99 配置，在 `add_executable` 上方加一行。下面只展示文件末尾。

```cmake
add_subdirectory(third_party/lvgl_app_kit)

add_executable(aquafrost main.c)
```

参数是相对当前源码目录的路径。配置时，CMake 执行到这一行，立即进入子目录处理其中的 `CMakeLists.txt`。处理完才回到产品根目录，继续执行下一行。这里的先后顺序描述的是读取构建规则的顺序，编译顺序还要看目标之间的依赖。

沿着 AquaFrost 固定的 LAK 版本 `b060e21` 往下找。

| 读到的文件 | 在这里能查到什么 |
|---|---|
| [LAK 顶层，第 11–26 行](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/CMakeLists.txt#L11-L26) | 选择显示后端和示例开关。默认后端 SDL 会查找 SDL2 |
| [LAK 顶层，第 28–37 行](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/CMakeLists.txt#L28-L37) | 检查并引入自己的 LVGL 子模块。产品层无需再加一次 LVGL |
| [LAK 顶层，第 45–55 行](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/CMakeLists.txt#L45-L55) | 依次进入通信、GUI、Linux 端口目录，再根据开关决定是否进入示例目录 |
| [communication/CMakeLists.txt](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/communication/CMakeLists.txt#L1-L7) | 用 `add_library(lak_comm STATIC ...)` 指定通信静态库的四份源文件 |
| [src/CMakeLists.txt](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/src/CMakeLists.txt#L1-L14) | 定义 `lak_navigation`、`lak_gui_worker` 和 `lak_gui`，声明各自依赖 |
| [ports/linux/CMakeLists.txt](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/CMakeLists.txt#L1-L12) | 定义 `lak_linux` 和 `lak_display_linux` |

例如，产品只需知道通信库的目标名 `lak_comm`。以后框架把一个通信源文件拆成两个，只要该目标的用法不变，维护源文件清单的工作就留在框架内部。把清单再抄一份到产品层，升级框架时就容易遗漏新增的实现。

## 3. 动手验证三个不同的问题

从已递归初始化子模块的 AquaFrost 根目录执行。使用上节的 `main.c` 和本节修改后的 `CMakeLists.txt`，另建构建目录 `build-923`，以便和原来的 `build` 对照。先预测每一步会新增哪些文件。

### A. CMake 现在认识哪些目标？

```bash
cmake -S . -B build-923 -G "Unix Makefiles" \
  -DLAK_BACKEND=HEADLESS \
  -DLAK_BUILD_DEMO=OFF \
  -DLAK_BUILD_COMM_EXAMPLE=OFF

cmake --build build-923 --target help | grep -E 'aquafrost|lak_|lvgl'
```

本次使用无显示后端，仅验证构建。两个 `OFF` 分别关闭图形示例和通信示例，通信库仍然保留。`-D` 设置的值记在本次构建目录的 `CMakeCache.txt` 中。若看到 C++ 编译器检测，可以回看 [LAK 顶层第 2 行](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/CMakeLists.txt#L1-L9)，框架启用了 C 和 C++，产品入口仍然用 C99。

本机过滤后的目标列表如下。此时构建目录里还没有生成任何 LAK 静态库。

```text
... aquafrost
... lak_comm
... lak_display_linux
... lak_gui
... lak_gui_worker
... lak_linux
... lak_navigation
... lvgl
```

### B. 只要求构建应用，会编译哪些文件？

```bash
cmake --build build-923 --target aquafrost
./build-923/aquafrost
cat build-923/CMakeFiles/aquafrost.dir/link.txt
```

这次只产生了一个应用目标文件 `main.c.o`。程序输出了 `AquaFrost started successfully`。本机 Unix Makefiles 生成的链接命令如下。

```text
/usr/bin/cc CMakeFiles/aquafrost.dir/main.c.o -o aquafrost
```

`main.c.o` 是显式传入的目标文件，`-o aquafrost` 指定输出名。当前应用没有声明对 LAK 的链接依赖，命令中看不到 LAK 的任何库。编译器驱动仍会处理 C 运行库等默认输入。

### C. 把通信库单独编出来，应用会自动使用它吗？

```bash
cmake --build build-923 --target lak_comm
ar t build-923/third_party/lvgl_app_kit/communication/liblak_comm.a
cmake --build build-923 --target aquafrost
cat build-923/CMakeFiles/aquafrost.dir/link.txt
```

`ar t` 列出静态库的成员，可以逐项对照前面的 `communication/CMakeLists.txt`。

```text
comm_ringbuffer.c.o
comm_frame_queue.c.o
comm_frame_channel.c.o
comm_link.c.o
```

磁盘上已经有 `liblak_comm.a`。再次构建应用时，链接命令没变，可执行文件的修改时间也没变。只要应用与通信库之间没有建立依赖，单独生成库就不会让应用重新链接。

## 4. 为什么直接构建时还会看到大量 LVGL 编译日志？

在上面的实验后，再运行一次默认构建。

```bash
cmake --build build-923 --parallel 4
find build-923 -name '*.a' -print
cat build-923/CMakeFiles/aquafrost.dir/link.txt
```

省略 `--target` 时，这里构建默认目标 `all`。LAK 的六个库都在默认构建范围内。虽然框架用 `EXCLUDE_FROM_ALL` 引入 LVGL，但 `lak_navigation` 等库依赖 LVGL，构建这些库仍会带上它。

| 完成哪一步 | 构建目录内的 LAK 和 LVGL 静态库总数 | 应用的链接命令中有没有 LAK |
|---|---:|---|
| 只配置并列出目标 | 0 | 没有，链接命令尚未执行 |
| 指定构建 `aquafrost` | 0 | 没有 |
| 单独构建 `lak_comm` 后再构建应用 | 1 | 没有 |
| 默认构建完成 | 7 | 没有，应用也没有重新链接 |

记住三个检查位置。想知道能构建什么就看目标列表，想知道实际产出了什么就查文件，想知道本次应用链接使用了哪些输入就看它自己的链接命令。后续再用 `target_link_libraries` 明确应用要使用的目标。

## 5. 本节练习

1. 把你执行得到的目标列表和 `aquafrost` 的链接命令放在一起。哪些证据表明通信库可构建？哪些证据表明当前链接没有使用它？
2. 如果只关掉 `LAK_BUILD_COMM_EXAMPLE`，`lak_comm` 和 `lak_comm_echo` 各自会怎样？从 LAK 顶层找出控制它们的两处代码。
3. 默认构建时出现了 LVGL 的编译日志。沿着 `lak_navigation` 找到触发它的依赖，解释为什么只构建 `aquafrost` 时没有同样的日志。

**验证边界**　使用产品练习文件的副本和固定版本的框架在 Linux 主机上编译运行。出水阀实验使用空函数，仅验证符号解析。未调用真实阀门、串口或显示接口，未在 SAT62455 上运行。
