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

## 5. 增量构建：为什么改了 water.c 还要重新链接？

先做一个预测。假设旧程序显示 150 mL，现在把出水函数改成返回 250。如果只更新它的目标文件，立刻运行原来的程序，能看到哪个数值？

### 5.1 准备三个独立编译的文件

在新的空练习目录里创建下面四个文件。这是一个数值实验，代码没有连接设备。

**CMakeLists.txt**

```cmake
cmake_minimum_required(VERSION 3.16)
project(AquaFrost LANGUAGES C)
set(CMAKE_C_STANDARD 99)
set(CMAKE_C_STANDARD_REQUIRED ON)
set(CMAKE_C_EXTENSIONS OFF)
add_executable(aquafrost main.c water.c ice.c)
```

**main.c**

```c
#include <stdio.h>

int water_ml(void);
int ice_seconds(void);

int main(void)
{
    printf("water=%d mL, ice=%d s\n", water_ml(), ice_seconds());
    return 0;
}
```

**water.c**

```c
int water_ml(void)
{
    return 150;
}
```

**ice.c**

```c
int ice_seconds(void)
{
    return 8;
}
```

上面的函数声明集中写在 `main.c`，便于观察三个源文件的依赖。正式模块可以把对外声明放进相应的头文件。

### 5.2 从空目录到第一次运行

```bash
cmake -S . -B build -G "Unix Makefiles"
cmake --build build
./build/aquafrost
cmake --build build
```

第一次构建编译三个源文件并链接，程序输出 `water=150 mL, ice=8 s`。第二次没有改文件，实测只显示 `[100%] Built target aquafrost`。

```text
main.c  ──→ main.c.o  ─┐
water.c ──→ water.c.o ─┼──→ aquafrost
ice.c   ──→ ice.c.o   ─┘
```

每条箭头表示一种构建依赖。在这个 Makefile 工程里，Make 根据依赖关系、文件是否存在和修改时间等条件判断是否需要重建。例如 `water.c.o` 缺失，或者 `water.c` 比 `water.c.o` 新，都会触发编译。头文件和编译选项的变化也可能触发重建。

节省时间来自复用仍有效的产物。Make 无需先重新编译一遍来判断新旧目标文件内容是否相同。

### 5.3 故意停在链接之前

只将 `water.c` 中的 `return 150;` 改为 `return 250;` 并保存。下面的 `water.o` 是本例 Unix Makefiles 生成器提供的单文件构建目标，实际产物位于 `build/CMakeFiles/aquafrost.dir/water.c.o`。其他生成器的目标名可能不同。

```bash
cmake --build build --target water.o
./build/aquafrost
```

此时新的 `water.c.o` 已经生成。再次运行旧程序，仍然看到 150，因为上次链接时已经将旧的出水函数实现放进了可执行文件。它运行时不会回到构建目录中重新读取 `water.c.o`。

再执行完整的目标构建。

```bash
cmake --build build
./build/aquafrost
```

这次 Make 发现 `water.c.o` 比 `aquafrost` 新，执行链接。两份未变化的目标文件可以直接复用。

| 操作 | 本次重编的源文件 | 本次重新链接 | 实测出水量 |
|---|---|---|---|
| 从空目录第一次构建 | main.c、water.c、ice.c | 是 | 150 mL |
| 没改文件，再构建 | 无 | 否 | 150 mL |
| 改成 250，只构建 water.o | water.c | 否 | 150 mL |
| 接着构建完整程序 | 无 | 是 | 250 mL |

日常改完代码，直接执行一次 `cmake --build build` 就能完成必要的编译和链接。本例拆成两条命令，便于看见中间状态。

**可选实验**　在临时练习目录运行 `touch water.c`，再执行 `cmake --build build`。本机实测，即使源码内容未变，更新时间戳也让 Make 重新编译了 `water.c` 并重新链接。此次前后的目标文件和程序内容分别相同。

### 5.4 如果整个 build 目录丢了

只要源码和构建配置保存在构建目录之外，就可以重新生成。用一个新的空目录即可验证，无需删除旧目录。

```bash
cmake -S . -B build-fresh
cmake --build build-fresh
./build-fresh/aquafrost
```

第一行配置和生成构建规则，第二行编译与链接，第三行运行。曾经通过命令行指定的工具链、后端等非默认选项，需要在新目录重新提供。

## 6. 怎样读懂 nm 中的 U puts？

### 6.1 用自己写的函数理解符号

普通的跨文件函数调用中，编译器和链接器需要通过名字把调用与定义对应起来。这些用于识别函数的名字就是符号的一种。`nm` 可以查看目标文件记录的符号。

在第 5 节的练习目录中运行以下命令。

```bash
nm -A build/CMakeFiles/aquafrost.dir/*.o | grep -E 'water_ml|ice_seconds'
```

省去目录前缀和地址后，可以读到以下信息。

```text
main.c.o    U water_ml
water.c.o   T water_ml
main.c.o    U ice_seconds
ice.c.o     T ice_seconds
```

- **U（Undefined）** 表示当前文件引用了这个符号，但没有在当前文件中给出定义。这里的 `main.c.o` 要调用 `water_ml`。
- **T（Text）** 表示当前文件在代码段中定义了这个全局符号。这里的 `water.c.o` 提供了 `water_ml` 的实现。

只要链接能找到相应实现或建立合法的动态库引用，看到 `U` 就很正常。遗漏了提供实现的目标文件或库，才可能出现上一节的 `undefined reference`。

#### 对照实验：只声明、调用、定义各留下什么记录？

**先选定目标文件，再选定函数名。** 同一份 `main.o` 可以定义 `main`，同时引用另一个文件中的 `get_temperature`。读 `nm` 时，每一行描述一对“目标文件与符号”的关系。

在新的空练习目录里准备以下两个文件，避免覆盖产品入口。

**main.c**

```c
int get_temperature(void);           /* 声明：告诉编译器调用方式 */

int main(void)
{
    int temp = get_temperature();    /* 调用：需要外部实现 */
    return temp;
}
```

**sensor.c**

```c
int get_temperature(void)            /* 定义：这里有函数体 */
{
    return 45;
}
```

在 Linux 上分别编译，再查看两个目标文件中的相关符号。

```bash
gcc -std=c99 -O0 -c main.c -o main.o
gcc -std=c99 -O0 -c sensor.c -o sensor.o
nm -A main.o sensor.o | grep -E ' (main|get_temperature)$'
```

实测结果如下。先从左到右读文件名、字母和函数名，暂时忽略地址。

```text
main.o:                 U get_temperature
main.o:0000000000000000 T main
sensor.o:0000000000000000 T get_temperature
```

| 观察对象 | 含义 |
|---|---|
| `main.o → T main` | 这里有 `main` 的函数体 |
| `main.o → U get_temperature` | 这里调用了 `get_temperature`，需要别处提供定义 |
| `sensor.o → T get_temperature` | 这里提供了 `get_temperature` 的函数体 |

**再验证一次重新链接。** 在普通交互式 Bash 中执行下面三行。`main` 用返回值传递实验数字，没有打印文字。紧跟在程序后面的 `echo $?` 才会显示上条命令的退出状态。这里特意用非零退出状态做实验，正常应用一般用 0 表示成功。

```bash
gcc main.o sensor.o -o demo
./demo
echo $?
```

1. 初次链接，读到 45。
2. 把 `sensor.c` 中的 45 改为 60，只重跑编译 `sensor.o` 的命令，再运行原来的 `./demo` 并检查退出状态，仍然读到 45。
3. 重新执行上面三行，读到 60。

**最后去掉调用。** 保留 `main.c` 第一行声明，将 `main` 的函数体改成只执行 `return 0;`。重新编译 `main.o` 后运行 `nm main.o`，实测只剩下 `T main`。在这次实验中，单独写声明并没有产生对 `get_temperature` 的引用。

### 6.2 puts 是什么函数？

`puts` 是 `<stdio.h>` 声明的 C 标准库函数。它将字符串写到标准输出，然后自动追加一个换行符。它不处理 `%d` 等格式占位符。

```c
printf("AquaFrost started\n");
puts("AquaFrost started");
```

这两行分别执行时，输出的文字和换行相同。若写成 `puts("AquaFrost started\n")`，字符串里已有一个换行，`puts` 又会追加一个换行，因此多出一行空白。

### 6.3 为什么写了 printf，却看到 puts？

下面回到产品的单文件练习。本次 `main.c` 中有五条输出固定字符串的 `printf` 调用，均以换行结尾且没有使用返回值。在当前 GCC 环境下，编译器把这些调用转换成了产生相同输出的 `puts` 调用。具体转换取决于源码、工具链和编译选项。

取其中一条实际代码，下面两行分别输出相同的内容。第二行保留字符串中的一个换行，另一个交给 `puts` 追加。

```c
printf("AquaFrost started successfully\n\n");
puts("AquaFrost started successfully\n");
```

为独立复现，把以下代码保存到另一个空目录的 `main.c`。也可以直接对现有单文件练习运行后面的只读命令。

```c
#include <stdio.h>

int main(void)
{
    printf("AquaFrost started successfully\n\n");
    return 0;
}
```

下面让 GCC 把汇编文本写到标准输出，观察调用的函数名。命令不会改写原有构建文件。

```bash
cc -std=c99 -S main.c -o - | grep -E 'puts|printf'
cc -std=c99 -fno-builtin-printf -S main.c -o - | grep -E 'puts|printf'
```

本机第一条显示对 `puts` 的调用，第二条显示对 `printf` 的调用。`-fno-builtin-printf` 只用于这次对照实验，无需改产品的 CMake 配置。

对产品原始练习另行生成两份目标文件后，`nm` 分别显示 `U puts` 和 `U printf`。链接运行后，两份程序的输出逐字节相同。五次调用只需要引用同一个函数名，因此 `nm` 中只列出一条对应的未定义符号。

本机可执行文件使用动态链接，依赖 `libc.so.6`。即使在最终程序的动态符号表里仍然看到 `U puts`，也可以正常运行，运行时会由 C 标准库提供实现。

## 7. 本节动手题

1. 在现有 AquaFrost 工程根目录中读取 `link.txt`。指出哪一项是链接输入，哪一项指定输出文件名。
2. 假设出水和出冰函数都写好了，只有 `main.c` 定义 `main`。请写一条 CMake 命令，把三个文件构建成一个名为 `aquafrost` 的程序。
3. 如果两个模块各自定义了一个同名的普通全局函数 `reset_device`，并被链接到同一个程序，预期在哪个阶段看到什么错误？
4. 如果只把 water.c 中的 250 改回 150，完成一次完整构建时，会执行哪一次编译、哪一次链接？
5. 如果一个目标文件同时有 `T main` 和 `U puts`，两条记录分别说明什么？能仅凭它们断定链接会失败吗？

**验证边界**　已在 Linux 主机用独立构建目录运行 AquaFrost 的 C 入口，并在临时目录验证重复定义、增量构建、重新链接和 GCC 函数调用转换。未链接 LAK，也未进行显示板或串口验证。
