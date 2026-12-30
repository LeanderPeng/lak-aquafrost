# 9.3.3　GUI 主循环与定时刷新

**2026-12-30　｜　66 主机　｜　LVGL 9.6.0　｜　HEADLESS　｜　480 × 480**

[上一节　创建标签和导出第一帧](09-03-02-first-label.md)　·　[学习目录](README.md)

## 1. 睡过两个周期，回调会执行几次？

上一节的 `main()` 创建一个居中的标签，主动刷新一次，保存图片，然后销毁显示器。现在保留这个标签，给它安排一个周期为 1000 ms 的普通 LVGL 定时器。应用的回调每执行一次就把文字切换到下一个值。

```text
初始画面           第一次回调          第二次回调
AquaFrost     →     Water       →       Ice
```

两个实验都先调用一次 `lv_timer_handler()` 画出初始画面。接下来的约 2.2 秒，第一组持续运行 GUI 主循环，第二组让主线程睡眠 2200 ms，醒来后再调用一次处理函数。先预测各自的最终画面。

## 2. 跟着 LAK 的主循环读源码

在 [demo_app.c 的主循环](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/examples/linux/app/demo_app.c#L174-L186) 中，先看以下两行。它们之间还有应用自己的工作。

```c
uint32_t delay = lv_timer_handler();
lak_linux_sleep_ms(delay > 10 ? 10 : delay < 1 ? 1 : delay);
```

| 谁在工作 | 作用 |
|---|---|
| [LAK 毫秒时钟](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L42-L47) | 用 Linux 单调时钟提供当前时间。创建显示器时[注册读取函数](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L55-L62) |
| [lv_timer_handler()](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/misc/lv_timer.c#L88-L114) | 在调用它的线程中遍历 LVGL 定时器，检查哪些任务已经到期 |
| [到期回调](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/misc/lv_timer.c#L339-L356) | 先记录本次实际执行时间，再调用注册的函数。回调可以更新标签 |
| [显示刷新定时器](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/display/lv_display.c#L121-L126) | 处理需要重绘的区域。显示器创建时 LVGL 已经为它建立了这个定时器 |
| [lak_linux_sleep_ms()](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L49-L53) | 暂时让当前线程休眠，减少空转。休眠期间，这个线程不会执行新的 LVGL 回调 |

上一节 `lv_refr_now(display)` 用来在指定位置[主动刷新显示器](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/core/lv_refr.c#L88-L103)。本节需要让改字定时器也得到执行机会，所以要反复调用 `lv_timer_handler()`。在本次单线程实验中，回调与主循环在同一条线程上运行。回调做耗时工作，也会推迟该线程后面的刷新和其他定时任务。

## 3. 一次循环和一次回调有什么区别？

创建定时器时，[LVGL 保存周期、函数指针、当前时间和用户数据](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/misc/lv_timer.c#L168-L192)。示意调用中，`change_text` 是函数名，`lb` 是上节已经存在的标签指针。

```c
lv_timer_t *timer = lv_timer_create(change_text, 1000, lb);
```

- 这里传入函数地址，创建时先记录它，等到期再调用。[函数指针类型](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/include/lvgl/core/lv_timer.h#L31-L34) 要求回调接收一个 `lv_timer_t *` 参数，返回 `void`。
- 第三个实参保存的是标签的地址。回调可以用 [lv_timer_get_user_data(timer)](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/misc/lv_timer.c#L309-L313) 取回它。标签没有被复制。
- 本例中的定时器由应用创建，标签由屏幕管理。退出时先[删除应用定时器](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/misc/lv_timer.c#L201-L215)，再销毁显示器，最后调用 `lv_deinit()`。如果清理段可能从创建定时器之前跳入，需要提前把定时器指针初始化为 `NULL`。

定时器是否到期取决于[从上次执行到现在过了多少毫秒](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/misc/lv_timer.c#L391-L398)。假设创建时间为 0 ms，周期为 1000 ms。

| 调用处理函数的时刻 | 调用前的 last_run | 已过时间 | 本轮如何处理这个定时器 |
|---|---|---|---|
| 300 ms | 0 | 300 ms | 还差 700 ms |
| 1000 ms | 0 | 1000 ms | 执行一次，更新 last_run 为 1000 |
| 3200 ms | 1000 | 2200 ms | 执行一次，更新 last_run 为 3200 |
| 3210 ms | 3200 | 10 ms | 还差 990 ms |

关键语句在 [lv_timer.c 第 350 行](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/misc/lv_timer.c#L344-L355)。

```c
timer->last_run = lv_tick_get();
```

普通周期定时器把这次实际处理的时刻作为新起点。在上表条件下，下次最早约为 4200 ms。长时间阻塞后，不能用回调次数推算真实经过的秒数。以后做倒计时，需要区分经过的时间和页面更新的次数。

## 4. 为什么循环要休眠？

[返回值的单位是毫秒](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/include/lvgl/core/lv_timer.h#L45-L49)。正常调度结束时，LVGL 在未暂停的定时器里[寻找最短剩余时间](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/misc/lv_timer.c#L132-L151)。没有可调度的定时器时可能返回 [LV_NO_TIMER_READY](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/include/lvgl/core/lv_timer.h#L25)，值为 `0xFFFFFFFF`。

LAK 示例还有通信轮询等工作，所以把休眠时间限制在 1–10 ms。把三目运算展开后更容易读。

```c
uint32_t sleep_ms = delay;
if (sleep_ms > 10) {
    sleep_ms = 10;
} else if (sleep_ms < 1) {
    sleep_ms = 1;
}
lak_linux_sleep_ms(sleep_ms);
```

返回 0 时休眠 1 ms，返回 7 时休眠 7 ms，返回 980 时也只休眠 10 ms。这里的上下限是示例应用的选择。系统调度和本轮工作都会影响实际间隔。

主循环调用次数、应用回调次数和屏幕刷新次数要分开看。当前配置的[默认刷新周期是 16 ms](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/config/lv_conf.h#L4-L10)。关闭性能监控时，刷新定时器会在[刷新过程中暂停](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/core/lv_refr.c#L394-L401)，收到[重绘请求后恢复](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/display/lv_display.c#L1753-L1765)。即便主循环每 10 ms 运行一次，也不能据此推断每秒绘制 100 帧。

## 5. 先回答，再动手

1. 一个 1000 ms 周期的普通定时器在 0 ms 创建。只在 400、1100、3500、3510 ms 调用处理函数。哪几次会触发这个回调？下次最早何时到期？假设回调耗时可忽略。
2. 当处理函数分别返回 0、6、980 时，按 LAK 示例每次会休眠多久？最后一种情况为什么不直接休眠 980 ms？
3. 回调需要访问标签。如果先删掉标签，仍允许该回调继续运行，此时取回的用户数据还能安全使用吗？

### 编写入口时的检查点

- 保留 9.3.2 已有的显示器、标签创建和失败清理。为新的快照选择 `build-933/` 中的路径，保留旧练习输出。
- 记录开始时刻，使用 [lv_tick_elaps(start)](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/tick/lv_tick.c#L66-L74) 计算真实经过时间。本节练习给主循环设置约 2200 ms 的时限。
- [HEADLESS 的 running 标志](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L114-L121) 创建成功时为真，[销毁时复位](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/ports/linux/linux_display.c#L136-L141)。它没有可用鼠标关闭的窗口。如果只依赖这个标志，又把销毁放在循环之后，就无法按计划退出。
- 在 GUI 循环中处理到期任务，留出休眠时间。记录每次改字的时间与内容，避免每轮都写图片干扰计时。
- 确认所有保存操作成功后才报告成功。正常与异常退出都要按顺序清理资源。

在工程根目录编译，单独运行程序后立即查看退出码。

```bash
cmake -S . -B build-933 -G "Unix Makefiles" \
  -DLAK_BACKEND=HEADLESS \
  -DLAK_BUILD_DEMO=OFF \
  -DLAK_BUILD_COMM_EXAMPLE=OFF
cmake --build build-933 --target aquafrost --parallel 6
./build-933/aquafrost
echo "$?"
```

## 6. 66 主机上的实测结果

在工程临时副本中运行两个独立进程。两组都通过处理函数画出第一帧，观察期间不额外调用 `lv_refr_now()`。记录应用定时器回调、标签绘制事件和快照。以下为一次运行，文件写入也会消耗时间。

| 观察点 | 持续运行主循环 | 先睡眠，再调用一次处理函数 |
|---|---|---|
| 初始画面 | AquaFrost | AquaFrost |
| 第一次改字 | 1000 ms，Water | 2212 ms 醒来时仍是 AquaFrost，保存快照后在 2225 ms 首次改成 Water |
| 第二次改字 | 2000 ms，Ice | 退出前没有第二次 |
| 最终画面 | Ice | Water |
| 处理函数调用次数，含首次 | 221 | 2 |
| 应用定时器回调次数 | 2 | 1 |

正常组前三次处理函数的返回值为 14、980、970 ms，三次实际请求休眠都是 10 ms。正常组在首次处理后、约 1100 ms 和循环结束时各保存一张。三张图片分别与另外一次主动刷新生成的 AquaFrost、Water、Ice 参考图逐像素相同。睡眠组醒来时的图片与首帧相同，再处理一次定时器后，图片与 Water 参考图相同。

**验证边界**　上述时间和调用次数只描述本次调度。正常组的 Valgrind 结果为 0 个错误，退出时占用 0 B。实验验证了 HEADLESS 的定时调度和内存画面，未使用真实显示屏、触摸设备或串口。临时源码与快照均已清理。

## 7. 练习复盘　回调迟到了，下一次从哪一刻算起？

按第 4 节的休眠规则，`delay` 依次为 0、1、5、10、16、1000 ms 时，请求休眠的时间依次为 1、1、5、10、10、10 ms。这里限制的是一次休眠的时长，耗时的回调仍然可能让 GUI 线程很久都回不到主循环。

### 7.1 用可控时钟观察 last_run

在 66 主机的临时程序里，用 `lv_tick_set_cb()` 注册一个返回指定毫秒数的函数。先在 0 ms 创建周期为 1000 ms 的普通定时器，然后依次设置下表中的时刻，每次只调用一次真实的 `lv_timer_handler()`。实验通过私有头文件观察 `last_run`，应用代码无需访问该字段。

| 调用时刻（ms） | 调用前 last_run | 已过去（ms） | 本次回调次数 | 调用后 last_run |
|---:|---:|---:|---:|---:|
| 400 | 0 | 400 | 0 | 0 |
| 1100 | 0 | 1100 | 1 | 1100 |
| 3500 | 1100 | 2400 | 1 | 3500 |
| 3510 | 3500 | 10 | 0 | 3500 |
| 4499 | 3500 | 999 | 0 | 3500 |
| 4500 | 3500 | 1000 | 1 | 4500 |

读 [lv_timer_exec() 的执行顺序](https://github.com/lvgl/lvgl/blob/80ca777e37a2b176770726a02e07a6fb79ef0b39/src/misc/lv_timer.c#L344-L355) 时，注意两个动作。先用 `if` 判断定时器是否到期。到期后，先执行 `timer->last_run = lv_tick_get();`，再通过函数指针调用回调。实验也在回调入口检查了这个值。

3500 ms 时已经过去 2400 ms，本轮执行一次就把计时起点更新到了 3500 ms。可以用下一行反推检查。假设它只更新到 2000 ms，那么 3510 ms 再检查时已经过去 1510 ms，应该又会执行一次。这与实测的 0 次矛盾。

### 7.2 出冰 10 秒，GUI 中途停了 3 秒

假设第 2 秒刚执行完回调，GUI 线程接着阻塞，到第 5 秒才恢复调用处理函数。Linux 单调时钟继续前进。定时器到期后，要等 GUI 线程再次检查它，才有机会调用注册的函数。用可控时钟跳过第 3、4 秒的检查，得到以下结果。

| 时刻 | 累计回调次数 | 每次回调减 1 得到的剩余秒数 | 按已过时间算出的剩余秒数 |
|---:|---:|---:|---:|
| 1 s | 1 | 9 | 9 |
| 2 s | 2 | 8 | 8 |
| 5 s | 3 | 7 | 5 |
| 10 s | 8 | 2 | 0 |

第 5 秒恢复时，3 秒内只执行了 1 次回调，少减了 2 秒。后面每秒都正常执行，误差依然存在。

本地计时练习可以在开始时保存一次 `start_ms = lv_tick_get()`，每次更新时重新计算剩余秒数。以下写法先判断是否到时，避免无符号减法下溢。

```c
uint32_t elapsed_s = lv_tick_elaps(start_ms) / 1000u;
uint32_t left_s = elapsed_s >= 10u ? 0u : 10u - elapsed_s;
```

线程阻塞期间画面依然会停住。恢复后，下一次更新可以直接显示当前应有的秒数。

**产品边界**　[AquaFrost 通信协议](../protocol.md)规定整机 WP 负责出冰计时和到时结束。GUI 从 `0x31` 全量状态的 `DATA[7]` 读取向上取整的剩余秒数 `LEFT`。确认任务结束还要核对整机上报的任务状态，不能凭本地倒计时归零判定整机已停止。上述实验只验证了 LVGL 的调度行为和两种计时算法，未连接整机或实物板卡。
