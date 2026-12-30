# 9.3.1　应用入口怎样管理第一块显示器？

**2026-12-29　｜　Linux 主机　｜　HEADLESS　｜　480 × 480　｜　LVGL 9.6.0**

[上一节　链接 LVGL 并运行验证](09-02-07-lvgl-link-and-run.md)　·　[学习目录](README.md)

## 1. 先看一个容易误判的结果

上一节在 `lv_init()` 后读到了 `lv_is_initialized() == 1`。在同一位置再查 `lv_display_get_default()`，会得到 `NULL`。前一个值说明 LVGL 已初始化，后一个值说明当前还没有默认显示器。

这节课只给 AquaFrost 增加一项职责。让 `main()` 创建一个 480 × 480 的无屏显示器，观察它存在的时间范围，然后安全退出。主机不会弹出窗口。本节不要求绘制界面或写常驻循环。

## 2. 先读应用入口，再读函数声明

对照 LAK 示例的 [创建与判空](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/examples/linux/app/demo_app.c#L148-L152) 和 [退出清理](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/examples/linux/app/demo_app.c#L199-L206)。示例有通信、导航和其他模块。先只追踪 `app.display` 这一项。示例宽度为 800，AquaFrost 的[定版屏幕](../ui/README.md)宽度为 480。

从 [linux_display.h](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/include/lak/linux_display.h#L10-L19) 中摘出本节要用的两个声明。

```c
lv_display_t *lak_linux_display_create(int32_t width, int32_t height,
    const char *framebuffer, const char *input);

void lak_linux_display_destroy(lv_display_t *display);
```

- `width` 和 `height` 的单位是像素。宽高必须大于 0。
- `framebuffer` 和 `input` 是设备路径指针。HEADLESS 在内存中工作，两处均传 `NULL`。后端由 CMake 选择。改用 FBDEV 时要根据设备提供路径。
- `lv_display_t *` 是返回类型。成功时获得指向显示器对象的指针，失败时返回 `NULL`。先判断能否使用这个对象，再去查询它的属性。

[LAK 实现](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L55-L62) 先检查参数与运行状态，随后把毫秒时钟交给 LVGL。HEADLESS 分支[分配内存、创建显示器、设置缓冲区和刷新回调](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L89-L115)。应用不用再配置一次。

## 3. 指针变量和它指向的对象

假设在 `main()` 中写了 `lv_display_t *display`，创建成功后再执行 `lv_display_t *other = display;`。两个变量位于不同位置，保存的却是同一个对象的地址。下面的地址仅用于讲解。

```text
main() 的局部变量                 LVGL 管理的对象

display  保存 0x5000 ─────┐
                          ├──→ 0x5000  显示器对象
other    保存 0x5000 ─────┘            ├── 活动屏幕
                                       └── 刷新定时器
```

复制指针只复制地址。默认活动屏幕由 [LVGL 创建](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/display/lv_display.c#L156-L159)，可以通过 `lv_display_get_screen_active(display)` 得到。调用者在显示器有效期间使用它。

调用 `lak_linux_display_destroy(display)` 时，函数参数接收一份地址副本。[LAK 的销毁函数](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L123-L141) 会调用 [lv_display_delete()](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/display/lv_display.c#L197-L259) 删除显示器及相关对象，随后释放 HEADLESS 的绘图缓冲区和整屏像素内存。

销毁后不要再读取旧指针、用它查询分辨率或再次销毁。可以直接给局部变量赋值 `display = NULL;`，防止后面误用这个变量。其他保存过旧地址的变量也要停止使用。不要直接 `free(display)`，那样会绕开对象和端口的清理过程。

## 4. 小练习

1. 第一次创建时把宽度传为 0，观察 [参数检查](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L59)。此时 `display == lv_display_get_default()` 是否可能成立？只检查这个表达式够吗？
2. 如果上图中的两个指针指向同一个对象，使用 `display` 销毁后，能否再通过 `other` 销毁一次？为什么？
3. 在显示器销毁和 `lv_deinit()` 之间，预测默认显示器和 LVGL 初始化标志分别是什么状态。

## 5. 自己在 main.c 完成

以 9.2.7 的练习入口为起点，保留一对 `lv_init()` 和 `lv_deinit()`。在它们之间安排显示器的创建、判空、使用和销毁。先在纸上写成功和失败两条执行路径。

| 观察目标 | 可用接口或表达式 |
|---|---|
| LVGL 是否初始化 | `lv_is_initialized()` |
| 是否有默认显示器 | [lv_display_get_default()](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/display/lv_display.c#L266-L269) `!= NULL` |
| LAK 端口是否处于运行状态 | [lak_linux_display_running()](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L118-L121) |
| 创建成功后是否为默认显示器 | `display == lv_display_get_default()` |
| 是否已有活动屏幕 | [lv_display_get_screen_active(display)](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/display/lv_display.c#L784-L793) `!= NULL` |
| 从显示器读回真实宽高 | [lv_display_get_horizontal_resolution(display) 和 lv_display_get_vertical_resolution(display)](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/display/lv_display.c#L344-L377) |

宽高返回 `int32_t`，可配合 `<inttypes.h>` 中的 `PRId32` 打印。显示器创建失败时给出错误信息、清理已经初始化的 LVGL，返回非零退出码。成功时用 LAK 的接口销毁显示器，再清理 LVGL，返回 0。把启动成功的日志放在创建成功之后，避免失败时也打印成功。

在工程根目录执行。沿用当前 `CMakeLists.txt`，新建构建目录以保留上一节的实验结果。

```bash
cmake -S . -B build-931 -G "Unix Makefiles" \
  -DLAK_BACKEND=HEADLESS \
  -DLAK_BUILD_DEMO=OFF \
  -DLAK_BUILD_COMM_EXAMPLE=OFF
cmake --build build-931 --target aquafrost --parallel 4
./build-931/aquafrost
echo "$?"
```

第一次宽高均为 480。第二次只把宽度改成 0，重新构建并运行，随后恢复为 480 并重新构建。两次运行各自启动一个进程。当前 LAK Linux 端口是单显示器示例，练习中不要在同一进程重复初始化。

## 6. 运行后复盘

以下为 66 上独立临时副本的实测结果。先完成自己的预测和运行，再对照。

| 观察位置 | LVGL 已初始化 | 存在默认显示器 | LAK 端口运行中 |
|---|---|---|---|
| 仅完成 `lv_init()` | 1 | 0 | 0 |
| 创建成功 | 1 | 1 | 1 |
| 销毁显示器，尚未执行 `lv_deinit()` | 1 | 0 | 0 |

正常路径读回 480 × 480，返回的显示器与默认显示器相同，活动屏幕已经存在。执行 `lv_deinit()` 后初始化标志变为 0，进程退出码为 0。

宽度为 0 的独立运行中，创建返回 `NULL`，默认显示器也为 `NULL`，端口没有进入运行状态。失败分支仍然执行了 `lv_deinit()`，初始化标志变为 0，测试程序返回 1。

**验证边界**　两次运行检查了应用入口的资源管理和参数失败分支。未模拟内存分配失败，未进行实板显示、触摸或串口测试。HEADLESS 的默认活动屏幕已经存在，是否有像素提交需要另行观测刷新回调。

## 7. 练习复盘　把指针置空，会销毁显示器吗？

**2026-12-30　｜　66 主机　｜　HEADLESS**

### 两个指针，一个对象

前面的练习先销毁对象，再给指针赋值。为了看清这两件事的区别，下面的对照实验把顺序调过来。进入片段前，已确认 `display` 创建成功。实际程序保留一个负责销毁的指针就够了。

```c
lv_display_t *other = display;
display = NULL;
printf("width=%ld\n", (long)lv_display_get_horizontal_resolution(other));
lak_linux_display_destroy(other);
```

1. 复制地址后，有两个独立的指针变量，仍然只有一个显示器对象。
2. 执行 `display = NULL` 时，只有这个变量被改写。此时对象仍然存在，实测 `other == lv_display_get_default()` 为 1，使用 `other` 仍然读到宽度 480。
3. 通过 `other` 销毁一次后，只查询 LVGL 和 LAK 各自维护的状态。默认显示器已为空，端口运行标志为 0，LVGL 初始化标志仍为 1。最后执行 `lv_deinit()`，初始化标志变为 0。

### 销毁后是否必须写 other = NULL？

回到原题，如果先用 `display` 销毁显示器，再执行 `display = NULL`，这次赋值不会连带改写 `other`。根据 [C99 及技术勘误汇编 N1256 第 6.2.4 节第 2 段](https://www.open-std.org/JTC1/SC22/WG14/www/docs/n1256.pdf#page=44)，对象生命周期结束后，指向它的指针值变为不确定值。不要再读取旧值，包括打印地址、判空或再次销毁。

- 若 `other` 随即离开作用域，且不再读取，可以省略置空。
- 若变量还留在作用域内，直接写 `other = NULL;` 可以让后面的判空有明确含义。这次赋值不读取旧值，也不会再释放一次资源。

### 两个 NULL 也相等

用独立进程分别测试正常宽度和非法宽度。下面两项比较均发生在创建函数刚返回时。

| 传入宽度 | `display == NULL` | `display == lv_display_get_default()` | 本次程序退出码 |
|---|---|---|---|
| 480 | 0 | 1 | 0 |
| 0 | 1 | 1 | 1 |

宽度为 0 时，LAK 在[参数检查](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L55-L62)处返回，尚未分配显示缓冲区。单显示器实验中此时也没有默认显示器，所以两个空指针相等。判断创建成功时先检查返回值是否非空，再比较它是否为默认显示器。

这个失败分支没有取得显示器，跳过显示器销毁。进入创建函数前已经执行了 `lv_init()`，仍需配对调用 `lv_deinit()`。两次运行都在临时副本中完成，全程没有读取已销毁对象的旧指针。

## 8. 入口代码复盘　为什么创建失败了，退出码还是 0？

**2026-12-30　｜　66 主机　｜　HEADLESS　｜　首次实作**

第 6 节记录的是前面用来验证生命周期的独立示例。这次检查自己编写的 `main.c`。在临时副本中先原样编译运行，再只将创建宽度由 480 改成 0，重新编译并启动另一个进程。

| 观察项 | 宽度 480 | 宽度 0 |
|---|---|---|
| 打印分辨率 | 480 × 480 | 跳过 |
| 打印启动成功 | 是 | 否 |
| 打印创建失败原因 | 无须打印 | 缺失 |
| 进入 `lak_linux_display_destroy` | 是，传入有效指针 | 是，传入 `NULL` |
| 打印 `Display destroyed` | 是 | 是，和实际情况不符 |
| `lv_deinit()` 后的初始化标志 | 0 | 0 |
| 进程退出码 | 0 | 0，应为非零 |

### 顺着执行顺序读标签

```text
成功    查询宽高 → 输出启动成功 → 顺序执行到 initfalse
失败    跳过查询和启动成功     → goto initfalse
                                  ↓
                          无条件调用销毁函数
                                  ↓
                           打印已销毁的日志
                                  ↓
                             lv_deinit()
                                  ↓
                              return 0
```

C 的标签标记一条语句的位置。执行到标签时，程序会继续执行它下面的语句。标签名叫 `initfalse` 也不会自动检查初始化结果。共享的清理段可以起名为 `cleanup`，让读者看出两条路径都要经过这里。

### 为什么一次内存检查没有发现这个问题？

宽度为 0 时，[创建函数在分配前返回](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L55-L62)。用 GDB 在销毁函数和 `lv_deinit` 处设断点，确认失败时两处都能停下，传给前者的指针为空。[销毁函数](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L123-L141) 只在指针非空时调用 `lv_display_delete`，后面的端口清理仍会执行。在这个新进程第一次创建就失败的场景中，两个缓冲区指针都为空，释放空指针没有效果。

两条路径运行 Valgrind 均报告 0 个错误，退出时占用 0 字节。错误日志和进程退出码需要单独验证。例如，在终端执行一次失败实验后立即运行 `echo "$?"`，就能看到上一个程序告诉调用者的结果。

### 自己修改时只跟踪两个值

1. **是否拿到了显示器**　有有效的 `display` 才销毁并打印销毁日志。创建失败时应给出明确的错误提示。两条路径都执行过 `lv_init()`，所以都要清理 LVGL。
2. **本次启动是否成功**　用退出码单独记录。对照 LAK 示例的[初始值和失败跳转](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/examples/linux/app/demo_app.c#L148-L152)以及[成功赋值与统一清理](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/examples/linux/app/demo_app.c#L197-L206)。清理完成时，即使启动成功也可能已经把 `display` 置空，不能再靠它判断之前是否成功。

修改后重复第 5 节的两次测试。成功时读回 480 × 480 并返回 0。失败时应看到创建失败提示，没有启动成功和已销毁的日志，LVGL 初始化标志最终为 0，进程返回非零。以上表格保留的是修改前的实测数据。

## 9. 第二版复盘　程序失败了，已经创建的显示器怎么办？

**2026-12-30　｜　66 主机　｜　HEADLESS**

第二版在入口先设置 `int exit_code = 1;`，等启动步骤全部成功才执行 `exit_code = 0;`。这样即使有十个初始化步骤，任一步失败都可以直接跳到 `cleanup`，不必反复设置相同的失败码。两个原有用例均已通过。

### 指针和返回值分别回答什么问题？

- `display` 记录当前是否持有有效的显示器。在本练习里，创建失败返回空指针，成功后销毁并显式置空。
- `exit_code` 记录本次执行的结果。释放资源不应抹掉之前的启动结果。

在临时副本中将最后一行换成 `return display ? 0 : 1;`，重新编译运行，得到下面的结果。

| 路径 | 执行 return 时的 display | 原版 return exit_code | 换成三目表达式 |
|---|---|---|---|
| 宽度 480，正常启动并清理 | NULL | 0 | 1 |
| 宽度 0，创建失败 | NULL | 1 | 1 |

两条路径的条件都为假，三目表达式都选中整数 1。`NULL` 是条件中指针的值。调用者从进程退出状态看到的是 1。

### 反过来，能用退出码判断是否需要销毁显示器吗？

第二版在清理时采用 `if (!exit_code)`。当显示器是唯一可能创建失败的模块时，两条路径恰好都能得到正确结果。参考 [LAK 示例依次创建显示器和通信连接](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/examples/linux/app/demo_app.c#L148-L154)，可以再构造一种情况。

仅在临时副本中，显示器已创建且宽高已读回，打印启动成功并设置退出码之前，主动执行一次 `goto cleanup;`。这模拟了下一个模块初始化失败，没有接入真实的通信模块。

| 场景 | 进入 cleanup 时的 display | exit_code | 是否需要销毁显示器 |
|---|---|---|---|
| 全部成功 | 有效 | 0 | 是 |
| 显示器创建失败 | NULL | 1 | 否 |
| 显示器成功，后续步骤失败 | 有效 | 1 | 是 |

最后两行退出码相同，需要清理的资源却不同。在第三种情况下，保持失败点不变，只替换销毁条件，实测如下。

| 销毁条件 | 清理段末尾的 Display running | Valgrind 退出时仍占用 | 退出码 |
|---|---|---|---|
| `if (!exit_code)` | 1 | 983,040 B，共 2 块 | 1 |
| `if (display)` | 0 | 0 B | 1 |

前一组的两块内存恰好是 [LAK 分配的两块缓冲区](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L90-L98)。整屏存储区占 921,600 B，绘图缓冲区占 61,440 B，合计 960 KiB。静态指针仍然指向这两块内存，所以 Valgrind 将它们归为 `still reachable`，本次 `definitely lost` 为 0 B。

[lv_deinit() 会清理 LVGL 的设备对象](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/lv_init.c#L137-L145)。两块缓冲区由 [LAK 的销毁函数释放](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L123-L141)，运行标志也由它复位。对照[示例的清理段](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/examples/linux/app/demo_app.c#L197-L206)，用资源自身的状态决定是否清理，最后用退出码报告执行结果。

**复习题**　如果显示器和通信连接都已成功创建，随后页面初始化失败，退出码应该是什么？假设页面创建失败时已自行清理，应用还应按什么顺序释放已有资源？

## 10. 最终验证　取反会改变退出码吗？

**2026-12-30　｜　66 主机　｜　C99　｜　HEADLESS**

假设 `exit_code` 初始为 1。初始化中途失败时，`goto cleanup` 跳过了 `exit_code = 0;`，变量仍为 1。把下面两条语句拆开，就能看出 0 是在哪里出现的。

```c
int exit_code = 1;
int condition = !exit_code;
```

`!` 读取操作数并计算逻辑取反的结果。上面第二条语句把结果写给了 `condition`。在 66 上编译运行 C99 小实验，分别让退出码取 1 和 0，得到下表。

| exit_code 原值 | !exit_code 的结果 | 是否进入 if (!exit_code) | 计算后 exit_code 的值 |
|---|---|---|---|
| 1 | 0 | 否 | 1 |
| 0 | 1 | 是 | 0 |

### AquaFrost 第三版

入口现在用 `if (display)` 决定是否销毁显示器，销毁完成后才打印日志，最后返回 `exit_code`。在临时副本中分别编译运行三种情况。

| 场景 | 是否调用显示器销毁函数 | 退出码 | Valgrind 退出时仍占用 |
|---|---|---|---|
| 原样启动，480 × 480 | 是 | 0 | 0 B |
| 宽度改为 0 | 否 | 1 | 0 B |
| 显示器成功，模拟后续步骤失败 | 是 | 1 | 0 B |

第三次实验在打印启动成功之前跳到 `cleanup`，实测 `exit_code=1`、`!exit_code=0`、`display != NULL` 为 1。这三个值可以同时成立。三次运行均未发现 Valgrind 内存错误。

### LAK 示例中的导航初始化失败

AquaFrost 目前尚未接入导航。另取一份 LAK 示例副本，保留成功创建的 `app.display` 和[本地套接字通信连接](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/examples/linux/platform/demo_connection.c#L56-L69)，仅在[调用导航初始化](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/examples/linux/app/demo_app.c#L149-L157)时把第二个参数传为 `NULL`，触发[参数检查失败](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/src/navigation.c#L113-L118)。以下是给示例加观测日志后的输出。

```text
cleanup: exit=1 inverse=0 comm=1 nav=0 display=1 init=1
after comm: comm=0 sockets=-1,-1 running=1
after display: running=0 init=1
end: init=0 exit=1
```

`inverse` 记录的是 `!exit_code`。导航未初始化，首页尚未创建。[清理段](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/examples/linux/app/demo_app.c#L199-L206)检查各模块的状态。已建立的通信连接先关闭，再销毁显示器，最后清理 LVGL。进程返回 1。实验使用本地通信和内存显示，未连接实板或真实串口。
