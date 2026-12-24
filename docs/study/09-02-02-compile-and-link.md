# 9.2.2　从 main.c 到可执行程序：编译和链接在哪里分界？

**2026-12-24　｜　Linux 主机　｜　CMake 3.26.5　｜　Unix Makefiles　｜　GCC 7.5.0**

[上一节　CMake 工程与可执行目标](09-02-01-cmake-targets.md)　·　[学习目录](README.md)

## 1. 先预测，再看证据

假设 `water.c` 和 `ice.c` 各自定义了一个普通的 `main()`。下面这行 CMake 能通过配置吗？构建失败后，能找到几个目标文件？

```cmake
add_executable(aquafrost water.c ice.c)
```

判断这类问题时，先问两件事。

1. 每次编译能看见几份函数定义？
2. 最后一次链接收到了哪些目标文件和库？

这个例子里，编译器每次只看到一个 `main`。链接器把两份目标文件放进同一个程序时，才发现两份定义。下面先沿着正常构建看一遍，再制造冲突。

## 2. 沿着 AquaFrost 的构建目录找证据

本次检查使用 [9.2.1 实验 A](09-02-01-cmake-targets.md) 中的单入口工程。工作区练习使用 `printf` 输出启动信息。还没有练习源码的读者可以先在独立空目录按上一节创建两个文件，然后在该目录运行命令。

### 2.1 配置与生成

```bash
cmake -S . -B build
```

`-S .` 指定当前目录为源码目录，`-B build` 指定构建目录。配置时 CMake 读取工程描述、识别编译工具、处理目标和依赖关系，生成阶段再为选定的构建工具写出规则。这一步可能编译用于检测工具链的小程序。本次在空构建目录中执行后，应用的 `main.c.o` 和 `aquafrost` 都还没有生成。

本机使用 Unix Makefiles。下面的路径对应这次实验，其他生成器的文件布局可能不同。

```text
build/
├── CMakeCache.txt
├── Makefile
└── CMakeFiles/
    └── aquafrost.dir/
        ├── flags.make
        ├── build.make
        └── link.txt
```

| 要查的问题 | 在哪个文件中找 | 本次观察 |
|---|---|---|
| 用什么工具构建？ | `CMakeCache.txt` | `CMAKE_GENERATOR:INTERNAL=Unix Makefiles` |
| 如何触发 aquafrost 目标？ | `Makefile` | 包含 `aquafrost` 的构建规则 |
| C99 是否生效？ | `CMakeFiles/aquafrost.dir/flags.make` | `C_FLAGS = -std=c99` |
| 哪个源文件生成哪个目标文件？ | `CMakeFiles/aquafrost.dir/build.make` | `main.c.o` 依赖 `main.c` |
| 哪些文件参与了最终链接？ | `CMakeFiles/aquafrost.dir/link.txt` | 唯一显式列出的产品目标文件是 `main.c.o` |

这些文件是生成结果。需要改构建规则时，修改源目录中的 `CMakeLists.txt`，避免下次生成时丢失修改。

### 2.2 构建与运行

```bash
cmake --build build --verbose
./build/aquafrost
```

CMake 在这里调用底层构建工具。首次构建中的两条核心命令可简化为下图，路径以当前目录为起点，省略了依赖跟踪参数。

```text
cc -std=c99 -c main.c -o main.c.o
cc main.c.o -o aquafrost
```

第一条带 `-c`，到目标文件为止。第二条由编译器驱动程序 `cc` 调用链接器，生成可执行程序。两条命令都出现 `cc`，从输入、输出和参数就可以分辨它们执行到哪一步。

```text
源文件 main.c
   │ 预处理   展开头文件、宏和条件编译
   ▼
预处理后的翻译单元
   │ 编译     检查语法与类型，生成汇编代码
   ▼
汇编代码
   │ 汇编     形成机器指令、符号及重定位信息
   ▼
目标文件 main.c.o
   │ 链接     结合其他目标文件和库，处理符号引用
   ▼
程序 aquafrost
```

日常说“编译一个源文件”常把从预处理到生成 `.o` 的几个步骤合在一起说。GCC 默认不会为每一步都留下独立的中间文件。

再次执行构建时，文件和规则都没有变化。本次只看到 `[100%] Built target aquafrost`。要观察第一次构建的完整命令，可以选择另一个新的构建目录，保留原有的 `build/`。

### 2.3 自己读一遍现有产物

下面的命令只读取现有文件。

```bash
grep '^CMAKE_GENERATOR:' build/CMakeCache.txt
cat build/CMakeFiles/aquafrost.dir/flags.make
cat build/CMakeFiles/aquafrost.dir/link.txt
nm build/CMakeFiles/aquafrost.dir/main.c.o
```

这次实际的 `link.txt` 只有一行。

```text
/usr/bin/cc CMakeFiles/aquafrost.dir/main.c.o -o aquafrost
```

这里的相对路径以构建目录为基准。完整可执行文件的路径是 `build/aquafrost`。标准库等默认依赖由驱动程序处理，因此这条命令没有逐项列出它们。

**观察细节**　工作区原始练习的 `main.c` 使用 `printf` 输出以换行结尾的固定字符串。本机的 `nm` 却列出了 `U puts`。使用相同的 GCC 给这份文件附加 `-fno-builtin-printf` 重新编译后，才看到 `U printf`。这次编译器把这些调用转换成了等效的 `puts` 调用。`U` 只表示当前目标文件未定义该符号，后续链接还可以从其他目标文件或库中找到实现。

## 3. 对照实验：两个 main 在哪一步冲突？

在另一个空练习目录中，使用上一节实验 B 的 `water.c` 和 `ice.c`。为方便单独复习，下面列出完整内容。不要覆盖产品的 `main.c`。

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

### 3.1 先停在目标文件

```bash
cc -std=c99 -c water.c -o water.o
cc -std=c99 -c ice.c -o ice.o
nm -A water.o ice.o | grep ' T main$'
```

两次编译都成功，下面是实测输出。

```text
water.o:0000000000000000 T main
ice.o:0000000000000000 T main
```

大写 `T` 表示目标文件的代码段中定义了这个全局符号。两个文件都定义了 `main`。前面两个零值是各自目标文件内的符号值，不能直接当成进程运行时地址。

### 3.2 同一对目标文件，换两种链接方式

先把两个目标文件放在同一次链接中。**这一条应当失败。**

```bash
cc water.o ice.o -o aquafrost
```

实测日志节选如下。

```text
/usr/bin/ld: ice.o: in function `main':
ice.c:(.text+0x0): multiple definition of `main'; water.o:water.c:(.text+0x0): first defined here
collect2: error: ld returned 1 exit status
```

接下来不改源码、不重新编译，直接把同一对目标文件分开链接。

```bash
cc water.o -o water
cc ice.o -o ice
./water
./ice
```

两次链接都成功，两个程序分别输出 `water` 和 `ice`。这个对照只改变了一件事，每次链接收到的输入文件集合。

### 3.3 对照 CMake 日志

在上述练习目录创建 `CMakeLists.txt`，故意把两个入口放进同一个目标。

```cmake
cmake_minimum_required(VERSION 3.16)
project(AquaFrost LANGUAGES C)
add_executable(aquafrost water.c ice.c)
```

```bash
cmake -S . -B two-main
cmake --build two-main
```

实测日志中，前两行显示两个目标文件均已生成，第三行说明已经开始链接。

```text
[ 33%] Building C object CMakeFiles/aquafrost.dir/water.c.o
[ 66%] Building C object CMakeFiles/aquafrost.dir/ice.c.o
[100%] Linking C executable aquafrost
```

紧接着出现 `multiple definition of main`。即使显示 100%，构建也可能在最后一步失败。此时还可以查看失败现场。

```bash
cat two-main/CMakeFiles/aquafrost.dir/link.txt
```

```text
/usr/bin/cc CMakeFiles/aquafrost.dir/water.c.o CMakeFiles/aquafrost.dir/ice.c.o -o aquafrost
```

### 3.4 哪种情况在编译阶段就会失败？

把这两份源文件的内容放进同一个新的 `same.c` 中，使编译器在同一个翻译单元内看到两份 `main` 定义。以下命令只在临时练习目录中执行。

```bash
cat water.c ice.c > same.c
cc -std=c99 -c same.c -o same.o
```

第二条命令在生成目标文件前就失败了，实测诊断为 `error: redefinition of ‘main’`。因此，“同一个程序只能有一个普通的 main 定义”说明了约束，判断报错阶段还要看哪一步最先同时看到了两份定义。

## 4. 把本节与上一节的报错放在一起

假设 `service.h` 里只有 `int service_value(void);` 这一条声明，调用点存在且没有其他库提供实现。

| 情况 | 哪一步能发现 | 典型证据 |
|---|---|---|
| 同一翻译单元中两次定义 `main` | 编译 | `redefinition of main` |
| 不同目标文件各定义一个 `main`，共同链接一个程序 | 链接 | `multiple definition of main` |
| 调用了 `service_value`，链接输入中缺少它的实现 | 链接 | `undefined reference to service_value` |
| 两个独立程序各有一个 `main` | 两者都能成功 | 两次链接各有一个入口 |

把 `service.h` 写进 `add_executable` 的源文件列表并不会自动把 `service.c` 加入目标。可以直接加入 `service.c`，也可以链接一个已经包含该实现的库。

## 5. 本节动手题

1. 在现有 AquaFrost 工程根目录中读取 `link.txt`。指出哪一项是链接输入，哪一项指定输出文件名。
2. 假设出水和出冰函数都写好了，只有 `main.c` 定义 `main`。请写一条 CMake 命令，把三个文件构建成一个名为 `aquafrost` 的程序。
3. 如果两个模块各自定义了一个同名的普通全局函数 `reset_device`，并被链接到同一个程序，预期在哪个阶段看到什么错误？

**验证边界**　已在 Linux 主机用独立构建目录运行 AquaFrost 的 C 入口，并在临时目录复现以上三组对照。未链接 LAK，也未进行显示板或串口验证。
