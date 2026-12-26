# 9.2.4　用 target_link_libraries 让 AquaFrost 使用通信库

**2026-12-25　｜　Linux 主机　｜　CMake 3.26.5　｜　Unix Makefiles　｜　GCC 7.5.0**

[上一节　用 add_subdirectory 引入 LAK](09-02-03-add-subdirectory.md)　·　[学习目录](README.md)

## 1. 从上一节的两道题出发

指定 `--target lak_navigation`，为什么会生成 LVGL，却没生成 `aquafrost`？答案在 [LAK 的 src/CMakeLists.txt 第 4 行](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/src/CMakeLists.txt#L4)。

```cmake
target_link_libraries(lak_navigation PUBLIC lvgl::lvgl m)
```

CMake 根据这里声明的目标依赖安排构建。假设有人在 C 源码中增加了对另一个库的调用，CMake 不会仅凭这个调用自动找到并链接对应的库。

在全新构建目录中单独构建导航库，实测先生成 `liblvgl.a`，再生成 `liblak_navigation.a`。没有生成通信库和产品程序。

再看温度函数练习。两个源文件各自编译成功，`main.o` 需要 `get_water_temperature`，`water.o` 提供它。

```text
main.o     U get_water_temperature
water.o    T get_water_temperature
```

只链接 `main.o` 会缺少实现。直接执行 `cc main.o water.o -o aquafrost`，原有的两个目标文件就能生成可执行程序，运行输出 `45`。

本节把同一个问题放回 AquaFrost。通信模块会把四个目标文件打包成 `liblak_comm.a`，怎样让 CMake 在构建应用时自动准备并使用这个库？

## 2. 先加一行，暂时保留原来的 main.c

从上一节的产品根目录出发，保留现有 C99 配置、可执行目标和 LAK 子目录。在两个目标都已经定义后，给根目录 `CMakeLists.txt` 末尾追加这一行。

```cmake
target_link_libraries(aquafrost PRIVATE lak_comm)
```

| 写法 | 在本工程的含义 |
|---|---|
| `aquafrost` | 使用通信库的目标，来自 `add_executable(aquafrost main.c)` |
| `PRIVATE` | 该依赖供应用自身使用，应用无须将它公开给其他目标 |
| `lak_comm` | LAK 在 [communication/CMakeLists.txt 第 1–5 行](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/communication/CMakeLists.txt#L1-L5) 定义的静态库目标 |

这里填写 CMake 目标名。CMake 知道怎样生成这个库，也知道它在当前构建目录中的实际位置。产品层无须维护四个通信源文件的清单或手写 `.a` 的路径。

先预测，指定构建 `aquafrost` 后还会生成哪些库？再从产品根目录执行下面的命令。选用新的 `build-924`，便于和 `build-923` 对照。

```bash
cmake -S . -B build-924 -G "Unix Makefiles" \
  -DLAK_BACKEND=HEADLESS \
  -DLAK_BUILD_DEMO=OFF \
  -DLAK_BUILD_COMM_EXAMPLE=OFF
cmake --build build-924 --target aquafrost
find build-924 -name '*.a' -print
./build-924/aquafrost
```

实测构建目录中只有一份静态库 `third_party/lvgl_app_kit/communication/liblak_comm.a`。此时 `aquafrost` 依赖 `lak_comm`，后者没有要求构建 LVGL。程序仍打印原来的启动信息。

## 3. 为什么编译和链接命令都变了？

先看生成文件。这里用的是 Unix Makefiles，其他生成器的文件布局可能不同。

```bash
grep -E '^(C_INCLUDES|C_FLAGS) =' build-924/CMakeFiles/aquafrost.dir/flags.make
cat build-924/CMakeFiles/aquafrost.dir/link.txt
```

把本机路径前缀简写成 `...`，与上一节相比可以看到两处变化。

| 检查位置 | 加入依赖前 | 加入依赖后 |
|---|---|---|
| `C_INCLUDES` | 空 | `-I.../third_party/lvgl_app_kit/communication/include` |
| `link.txt` 的显式输入 | `main.c.o` | `main.c.o` 和 `third_party/lvgl_app_kit/communication/liblak_comm.a` |

链接命令多了库很容易理解。头文件搜索目录来自哪里？回看 [通信库第 6–7 行](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/communication/CMakeLists.txt#L6-L7)。

```cmake
target_include_directories(lak_comm PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}/include")
target_compile_options(lak_comm PRIVATE -Wall -Wextra -Werror -Wpedantic)
```

- 通信库用 `PUBLIC` 公开头文件目录。应用使用这个库时，编译 `main.c` 也会得到对应的 `-I`。头文件仍需在源码中用 `#include` 引入。
- 通信库把四个编译选项设为 `PRIVATE`，这些选项只用于它自己的源文件。本次应用的 `C_FLAGS` 仍为 `-std=c99`。

这两处可见性分别从各自目标出发。通信库决定向使用者公开哪些配置，应用决定是否继续向外传递这份依赖。应用这边的 `PRIVATE` 不会阻止它使用库已经公开的头文件目录。

## 4. 用一次真实调用验证

先保留未调用通信函数的版本，执行下列命令。想一想，链接命令里已有库名，现在的程序里能找到这个函数吗？

```bash
nm build-924/aquafrost | grep ' comm_ringbuffer_size$' || echo '未找到该符号'
```

本机输出“未找到该符号”。接下来只改 `main.c`，保留原来的启动信息和 `return 0;`。在已有头文件旁加上这一行。

```c
#include "comm_ringbuffer.h"
```

在 `main()` 返回前加上一次调用。

```c
printf("used = %zu\n", comm_ringbuffer_size(NULL));
```

[头文件第 53–54 行](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/communication/include/comm_ringbuffer.h#L53-L54) 规定参数为空时返回 0。[实现第 91–98 行](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/communication/src/comm_ringbuffer.c#L91-L98) 会先检查状态，检查失败就直接返回。这里选用 `NULL` 仅为了隔离验证函数调用，不需要分配缓冲区。`%zu` 用于输出返回值类型 `size_t`。其他指针参数是否允许为空，要看各自的接口约定。

```bash
cmake --build build-924 --target aquafrost
nm build-924/CMakeFiles/aquafrost.dir/main.c.o | grep ' comm_ringbuffer_size$'
nm build-924/aquafrost | grep ' comm_ringbuffer_size$'
./build-924/aquafrost
```

| 实验步骤 | `main.c.o` 中的符号 | `aquafrost` 中的符号 |
|---|---|---|
| 只增加链接依赖 | 无 | 无 |
| 再包含头文件，仍未调用 | 无 | 无 |
| 调用 `comm_ringbuffer_size(NULL)` | `U comm_ringbuffer_size` | `T comm_ringbuffer_size` |

最后一次运行多输出一行 `used = 0`。调用方的目标文件留下了外部引用。链接器从静态库中取出能满足引用的目标文件，生成了包含函数定义的程序。对这里的普通静态链接，提取单位是库中的目标文件，同一个目标文件里的其他函数也可能一起进入程序。

因此可以分两步查证。用 `link.txt` 检查本次命令是否带上了库，用 `nm` 检查本次未剥离符号的可执行文件中是否出现了目标函数。两个检查回答的问题不同。

## 5. 本节练习

1. 只构建 `aquafrost`，为什么会生成 `liblak_comm.a`，却没有生成 `liblvgl.a`？请写出这条依赖关系。
2. 产品写了 `PRIVATE`，为什么 `main.c` 仍能用 `#include "comm_ringbuffer.h"`？具体是哪一行配置提供了搜索目录？
3. 保留链接配置和头文件，仅删除刚加的函数调用。假设没有其他引用，重新构建后，`link.txt` 中的库名和程序中的函数符号分别会怎样？

## 6. 练习复盘　缺头文件、链接库和最终符号怎样分开看？

### 为什么只构建了通信库？

从 `aquafrost` 沿 CMake 声明的依赖往下找，只能到达 `lak_comm`，没有通向 LVGL 的路径。构建系统根据这份依赖关系安排工作。即使把应用中唯一一次通信函数调用删掉，`target_link_libraries(aquafrost PRIVATE lak_comm)` 仍然有效。

### 如果通信库把头文件目录从 PUBLIC 改成 PRIVATE

留意两处命令的第一个参数。产品的 `target_link_libraries` 设置谁使用通信库，通信库的 `target_include_directories` 设置谁能获得头文件搜索目录。本次只在临时副本中修改后一处，保留产品代码中的 `#include "comm_ringbuffer.h"`，也没有另外添加搜索路径。

| 编译哪个文件 | 头文件目录为 PUBLIC | 改成 PRIVATE 后 |
|---|---|---|
| 通信库的 `comm_ringbuffer.c` | 有 `-I.../communication/include` | 仍有该目录，能编译 |
| 应用的 `main.c` | 有同一个目录 | 缺少该目录，处理 `#include` 时失败 |

在全新目录中构建，先成功生成了 `liblak_comm.a`，接下来构建应用时出现下面的错误。

```text
fatal error: comm_ringbuffer.h: No such file or directory
```

处理 `#include` 属于预处理，发生在生成 `main.c.o` 之前。此时没有新的 `main.c.o` 可供链接，应用的链接命令还没执行。对照上节的 `undefined reference`，那一次编译器看到了声明，也已经生成了目标文件，最后才因为缺少实现而链接失败。

### 如果只删除调用，保留头文件和 CMake 配置

把通信库的头文件目录保持为 `PUBLIC`。仅删除调用 `comm_ringbuffer_size(NULL)` 的整行 `printf`，确保应用没有其他地方引用通信库。先预测下表三列，再检查结果。

| 场景 | 磁盘上的 `liblak_comm.a` | 本次应用链接命令含库名 | 应用中有 `T comm_ringbuffer_size` |
|---|---|---|---|
| 有调用，全新构建 | 新生成 | 有 | 有 |
| 删除调用，在原目录增量构建 | 复用已有库 | 有 | 无 |
| 删除调用，换全新目录构建 | 新生成 | 有 | 无 |

三次的 `link.txt` 逐字节相同。变化在 `main.c.o` 内部。删除调用后，`U comm_ringbuffer_size` 消失，链接器无须为了这个引用从静态库中取出 `comm_ringbuffer.c.o`。本例中没有其他引用要求取出该成员。

可以用下面三条只读命令观察正常版本，再在练习副本中删除调用、重新构建并对比。

```bash
grep '^C_INCLUDES' build-924/CMakeFiles/aquafrost.dir/flags.make
cat build-924/CMakeFiles/aquafrost.dir/link.txt
nm -A build-924/CMakeFiles/aquafrost.dir/main.c.o build-924/aquafrost \
  | grep -E ' comm_ringbuffer_(size|free_space)$' || echo '没有匹配的符号'
```

- `flags.make` 可查本次编译配置提供了哪些头文件搜索目录。
- `link.txt` 记录 CMake 为应用生成的链接命令。本次改为 `PRIVATE` 后，应用编译失败，`link.txt` 仍然存在，里面也写着 `liblak_comm.a`。要核实命令有没有执行，查看本次 `cmake --build build-924 --target aquafrost --verbose` 的输出。
- `nm -A` 给每条记录加上文件名，便于区分目标文件中的外部引用和可执行文件里的定义。

**再想一步**　保留对 `comm_ringbuffer_size` 的调用时，实际程序里还能看到 `T comm_ringbuffer_free_space`。这两个函数定义在同一个 `comm_ringbuffer.c` 中。本次普通静态链接把对应的目标文件取了出来。看到一个函数的定义，能证明运行时调用过它吗？

## 7. 静态库叫 libmachine.a，里面就有 machine.o 吗？

用 `ar t` 看静态库里有哪些成员，用链接器生成的 `.map` 文件看这次取出了哪些成员，再用 `nm` 看程序里保留了哪些函数定义。

对照本节的 AquaFrost 工程，在产品根目录执行这条只读命令。

```bash
ar t build-924/third_party/lvgl_app_kit/communication/liblak_comm.a
```

实际列出 `comm_ringbuffer.c.o`、`comm_frame_queue.c.o`、`comm_frame_channel.c.o` 和 `comm_link.c.o`。库名是 `liblak_comm.a`，里面没有名为 `lak_comm.o` 的成员。可以回看 [通信库的四份源文件](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/communication/CMakeLists.txt#L1-L5)。

### 先看三次链接的区别

假设五个函数之间没有相互调用，程序的其他地方也没有引用它们。下面每行都以同样的普通静态链接方式测试。

| 库内成员 | main 调用了什么 | 链接器从这个库取出什么 | 五个函数中哪些进入程序 |
|---|---|---|---|
| `water.o`、`ice.o`、`filter.o` | `start_water()` | `water.o` | `start_water` 和 `stop_water` |
| 同上 | 无 | 无 | 无 |
| 只有 `machine.o`，内含全部五个函数 | `start_water()` | `machine.o` | 五个都在 |

**先找哪个目标文件定义了需要的函数，再看这个目标文件还包含哪些定义。** 库名本身不能告诉我们函数是怎样分组的。

### 实验 A　按源文件分别打包

以下命令在同一终端、一个新建的空临时目录中依次执行。确认下面输出的是新临时目录，再创建实验用的 `main.c`，避免覆盖产品入口文件。函数体留空，这样不会引入其他调用。

```bash
work=$(mktemp -d) && cd "$work" && pwd
```

```bash
cat > water.c <<'EOF'
void start_water(void) {}
void stop_water(void) {}
EOF

cat > ice.c <<'EOF'
void start_ice(void) {}
void stop_ice(void) {}
EOF

cat > filter.c <<'EOF'
void clean_filter(void) {}
EOF

cat > main.c <<'EOF'
void start_water(void);

int main(void)
{
    start_water();
    return 0;
}
EOF

cc -std=c99 -c water.c ice.c filter.c main.c
ar rcs libmachine.a water.o ice.o filter.o
ar t libmachine.a
nm -A libmachine.a | grep ' T '
nm main.o | grep ' U start_water$'
```

`ar rcs` 将列出的三个目标文件装入静态库并建立索引。可以直接核对库成员和每个函数的定义位置。

```text
libmachine.a
├── water.o     T start_water     T stop_water
├── ice.o       T start_ice       T stop_ice
└── filter.o    T clean_filter

main.o          U start_water
```

`main.o` 需要 `start_water`。用 `-Wl,-Map=water.map` 让编译器驱动把生成链接映射文件的选项交给链接器。

```bash
cc main.o libmachine.a -Wl,-Map=water.map -o aquafrost
./aquafrost
head -n 5 water.map
nm aquafrost | grep -E ' T (start_water|stop_water|start_ice|stop_ice|clean_filter)$'
```

本机 GNU ld 生成的 `water.map` 开头有一行非常有用。

```text
libmachine.a(water.o)         main.o (start_water)
```

从右向左读。为了解决 `main.o` 对 `start_water` 的引用，链接器从 `libmachine.a` 取出了 `water.o`。同一个成员里还有 `stop_water`，所以在程序中也能找到它。程序运行时只调用了 `start_water`。符号表中的 `T` 记录的是定义，无法据此判断函数被调用过几次。

### 实验 B　删除唯一一次调用，仍在链接命令中写上库名

下面从原来的 `main.c` 生成一个删除调用的副本，保留函数声明。

```bash
sed '/^    start_water();$/d' main.c > no_call.c
cc -std=c99 -c no_call.c -o no_call.o
cc no_call.o libmachine.a -Wl,-Map=none.map -o idle
./idle
nm idle | grep -E ' T (start_water|stop_water|start_ice|stop_ice|clean_filter)$' || echo '五个函数均未进入程序'
```

函数声明本身没有让 `no_call.o` 产生对 `start_water` 的外部引用。这次链接命令仍列出了 `libmachine.a`，但无需从中取出任何成员。CMake 对照实验也验证了这一点，保留 `target_link_libraries(aquafrost PRIVATE machine)`，删除唯一调用后，构建依赖和 `link.txt` 都保持不变。

### 实验 C　把五个函数放进同一个 machine.o

复用实验 A 的 `main.o`，只换成一个包含单个成员的新库。另取库名 `libsingle.a` 是为了保留原库，便于比较。

```bash
cat water.c ice.c filter.c > machine.c
cc -std=c99 -c machine.c
ar rcs libsingle.a machine.o
ar t libsingle.a
cc main.o libsingle.a -Wl,-Map=single.map -o single
./single
head -n 5 single.map
nm single | grep -E ' T (start_water|stop_water|start_ice|stop_ice|clean_filter)$'
```

这次链接映射显示 `libsingle.a(machine.o)`。同样只调用 `start_water`，五个函数的定义全部进入程序。两次结果的差别来自函数在目标文件中的分组。本实验使用 GCC 7.5.0 与 GNU ld 2.34，未启用链接时优化或未使用节回收。

完成后，在同一终端的实验目录内清理本次产生的文件。

```bash
if [ -n "$work" ] && [ "$PWD" = "$work" ]; then
    rm -- water.c ice.c filter.c main.c no_call.c machine.c \
       water.o ice.o filter.o main.o no_call.o machine.o \
       libmachine.a libsingle.a water.map none.map single.map \
       aquafrost idle single
    cd .. && rmdir -- "$work"
fi
```

### 自测

1. 回到实验 A 的三个库成员。如果主程序只调用 `stop_ice()`，会取出哪个成员？程序中会有哪几个制冰相关的函数定义？
2. 如果把 `start_water` 和 `stop_water` 再拆成两个独立的目标文件，仍只调用 `start_water()`，会取出哪一个？如果连这次调用也删除，链接命令仍保留库名，还会取出几个成员？

## 8. 拆分 RingBuffer 后，为什么取出的成员数还是 1？

先把“库里装了几个文件”和“这次链接取出了几个文件”分开数。第一项看 `ar t`，第二项看链接映射文件。下面只数通信库的成员，省略函数名开头的 `comm_ringbuffer_`。

```text
同一个 main.c.o 只需要 size

原库                                     拆分实验库
✓ comm_ringbuffer.c.o                    · ringbuffer_init.o        → init
  ├─ init                                ✓ ringbuffer_size.o        → size
  ├─ size                                · ringbuffer_free_space.o  → free_space
  └─ free_space                          · frame_queue.o
  其他三个成员未取出                       · comm_link.o
```

左边三个接口在同一个成员里，右边各占一个成员。两边都只要找到定义 `size` 的那一个成员，就能满足调用者的需要。拆分改变了同一成员里包含哪些接口。

### 在当前工程中先检查调用者

```bash
nm build-924/CMakeFiles/aquafrost.dir/main.c.o | grep ' U comm_'
nm build-924/aquafrost | grep -E ' T comm_ringbuffer_(init|size|free_space)$'
```

本机第一条命令只列出 `U comm_ringbuffer_size`，第二条列出三个 `T`。可以直接对照原文件里的 [init](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/communication/src/comm_ringbuffer.c#L51)、[size](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/communication/src/comm_ringbuffer.c#L91) 和 [free_space](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/communication/src/comm_ringbuffer.c#L100)。

### 同一个调用者换两种库

在临时目录中，将 LAK 的三个真实函数分别编译，所需的内部辅助函数留在对应文件内。题目中另外两个不参与调用的成员使用独立空函数模拟，组成五个成员的教学用库 `libsplit.a`。前两次链接复用同一份产品 `main.c.o`。第三次只在入口副本中删除唯一的通信函数调用，仍将同一个实验库传给链接器。

| 场景 | 库内成员总数 | 从库中取出的成员 | 三个接口中保留了哪些 |
|---|---:|---|---|
| 原库，调用 size | 4 | 1 个，`comm_ringbuffer.c.o` | init、size、free_space |
| 拆分后，调用 size | 5 | 1 个，`ringbuffer_size.o` | 只有 size |
| 拆分后，删除调用 | 5 | 0 个 | 都没有 |

第二次的映射文件中，`libsplit.a(ringbuffer_size.o)` 对应 `main.c.o (comm_ringbuffer_size)`。第三次链接不需要从这个库解决任何外部引用，因此没有取出成员。三次都已经在 Linux 主机链接运行，原框架文件保持不变。

### 迁移练习

仍假设成员之间没有额外引用。若同时调用 `size` 和 `free_space`，每种布局各需要取出几个成员？分别写出成员名，并判断 `init` 会不会一起进入程序。

### 对照实验　先制库，再写 main.c

**2026-12-26　｜　Linux 主机　｜　GCC 7.5.0　｜　GNU ld 2.34**

先把两个问题分开。制作一份完整的静态库，需要编译哪些源文件？应用链接时，需要从这份库中取出哪些成员？

沿用上题的三个 RingBuffer 接口。为了只比较文件如何分组，下面两种教学布局都用独立空函数模拟不参与调用的 `frame_queue.o` 和 `comm_link.o`。这里 A 的文件总数和上一张表中的 LAK 原库不同。

```text
A  liblak_comm.a                     B  liblak_comm.a
   ├── ringbuffer.o                     ├── ringbuffer_init.o
   │   包含 init、size、free_space       ├── ringbuffer_size.o
   ├── frame_queue.o                    ├── ringbuffer_free_space.o
   └── comm_link.o                      ├── frame_queue.o
                                        └── comm_link.o
```

在空目录中先编译库源码并归档，再创建应用入口。**创建 `main.c` 之前，用 `ar t` 就已经能列出 A 的 3 个成员和 B 的 5 个成员。** 应用以后会调用哪些函数，不影响这一轮制库。

随后让同一个 `main.o` 分别链接两份库。主程序只调用 `comm_ringbuffer_size(NULL)` 和 `comm_ringbuffer_free_space(NULL)`。下表只计通信库的目标文件，排除应用自己的 `main.o`。

| 观察时机 | 结构 A | 结构 B |
|---|---|---|
| 从零制作整份库，编译几个目标文件 | 3 个 | 5 个 |
| 应用调用两个函数，链接时从库中取几个成员 | 1 个 | 2 个 |
| 链接映射中实际取出的成员 | `ringbuffer.o` | `ringbuffer_size.o` 和 `ringbuffer_free_space.o` |
| 程序是否包含 `init` 的定义 | 有，与另外两个函数同属一个成员 | 没有，单独的成员未被取出 |
| 删除两个调用，保留链接配置，还会提取几个成员 | 0 个 | 0 个 |

这里第一行限定为全新构建。如果库已经是最新的，第二次构建可能不需要重新编译任何文件。另用真实 LAK 的 [communication/CMakeLists.txt](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/communication/CMakeLists.txt#L1-L5) 做了验证。临时工程没有应用入口，只构建 `lak_comm`，首次编译 4 个文件，原样再构建时编译 0 个文件。库里始终保留 4 个成员。

**自测**　假设结构 B 的库还没有制作，应用只用到 `size`。从空目录开始制作完整的库，要编译几个库目标文件？随后链接应用时，要从库里取出几个成员？

**验证边界**　使用产品练习文件的临时副本、LAK `b060e21` 与 LVGL 9.6.0。已在 Linux 主机上验证依赖构建、应用链接、符号表和函数返回值。未测试实际收发、显示、串口或 SAT62455 硬件。
