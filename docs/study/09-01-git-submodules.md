# 9.1　AquaFrost 如何固定 LAK 和 LVGL 的版本

**验收日期　2026-12-22**　｜　[产品提交 925378a](https://github.com/LeanderPeng/lak-aquafrost/commit/925378a809c659eac269c9d71a3d4858cc2602ca)　｜　[LAK 外部工程接入说明](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/docs/integration.md)

## 1. 要解决的问题

假设两款产品的 CMake 同时引用同一个绝对路径。产品甲需要新版导航接口，产品乙为了复现旧版本故障，把共用目录切回旧提交。甲的源码没有改变，重新配置时读到的框架却变了。即使两个产品使用不同的构建目录，也仍在共用一份可变的源码。

在 Linux 主机上用临时项目做过一次 CMake 配置实验。LAK 的 `b060e21` 定义了 `lak_gui_worker`，旧提交 `09ced77` 没有此目标。

| 实验 | CMake 读取的 LAK 提交 | 结果 |
|---|---|---|
| 直接引用公共目录 | b060e21 | 找到目标 |
| 将公共目录切回旧提交后重新配置 | 09ced77 | 找不到目标 |
| 新目录按产品固定的子模块提交恢复，公共目录仍在旧提交 | b060e21 | 找到目标 |

这项实验验证依赖选择。是否能在特定硬件上运行，还需要编译、部署和实机验证。

## 2. 三个仓库如何分工

| 仓库 | 该层提交 | 自己直接记录的依赖 |
|---|---|---|
| AquaFrost | `925378a` | `third_party/lvgl_app_kit` 指向 `b060e219` |
| LAK | `b060e219` | `external/lvgl` 指向 `80ca777e` |
| LVGL | `80ca777e`，标签 `v9.6.0` | 直接跟踪 `lvgl.h` 等源码 |

[产品 .gitmodules](https://github.com/LeanderPeng/lak-aquafrost/blob/925378a809c659eac269c9d71a3d4858cc2602ca/.gitmodules) 记录 LAK 的路径和下载地址。[框架 .gitmodules](https://github.com/LeanderPeng/lvgl_app_kit/blob/b060e219c214885c5324e039f2c2823821b0c916/.gitmodules) 记录 LVGL 的路径和下载地址。父仓库树中模式为 `160000` 的条目叫 Gitlink，它保存直接子模块的提交 ID。

先进入 AquaFrost 产品根目录，再执行下面三条命令。

```bash
git ls-tree HEAD third_party/lvgl_app_kit
git -C third_party/lvgl_app_kit ls-tree HEAD external/lvgl
git -C third_party/lvgl_app_kit/external/lvgl ls-files --stage -- lvgl.h
```

前两条查询提交树中的 Gitlink，第三条查询 LVGL 暂存区中的普通文件。完整检出时，本地会出现依赖的源码、示例和文档。产品无需把这些文件逐个提交，是否构建或链接某个目标由 CMake 配置决定。

## 3. 第一次接入与后续恢复

项目维护者首次在尚未添加依赖的工程中执行以下命令。已经完成接入的 AquaFrost 不需要再次执行 `submodule add`。

```bash
git submodule add https://github.com/LeanderPeng/lvgl_app_kit.git third_party/lvgl_app_kit
git submodule update --init --recursive
git diff --cached --submodule=short
git diff --cached --check
```

添加子模块时，Git 会暂存 `.gitmodules` 和直接子模块的 Gitlink。提交前核对实际指向的版本。第一次添加时选中的版本取决于当时检出的提交。

在全新目录恢复这一课的确切版本时，先检出课程提交，再初始化两级依赖。

```bash
git clone https://github.com/LeanderPeng/lak-aquafrost.git af-lesson-91
cd af-lesson-91
git checkout --detach 925378a809c659eac269c9d71a3d4858cc2602ca
git submodule update --init --recursive
git submodule status --recursive
```

只想检出默认分支当前版本时，可改用 `git clone --recurse-submodules https://github.com/LeanderPeng/lak-aquafrost.git`。上面的分离检出用于复现实验，日常产品开发应回到自己的开发分支。

- `init` 在本地注册子模块配置。
- `update` 默认按父仓库暂存区的 Gitlink 检出依赖，必要时取回对象。
- `--recursive` 继续处理嵌套的子模块。只初始化第一层时，LAK 目录可能完整，LVGL 目录仍然为空。
- 查看 `git submodule status --recursive` 时，空格表示版本匹配，`-` 表示尚未初始化，`+` 表示检出版本与暂存区记录不一致，`U` 表示有合并冲突。

## 4. 分离 HEAD 与依赖升级

正常分支状态下，HEAD 经由分支名指向提交。分离状态下，HEAD 直接指向某次提交。为了准确复现依赖版本，子模块执行默认的 `update` 后经常处于分离状态。只读使用依赖时这是正常的。在分离状态下决定继续开发时，应先创建分支，以便保留后续提交。

可以把下面三个查询放在一起比较。它们分别回答产品上次提交、下一次准备提交、子模块当前实际使用哪个版本。

```bash
git rev-parse HEAD:third_party/lvgl_app_kit
git rev-parse :third_party/lvgl_app_kit
git -C third_party/lvgl_app_kit rev-parse HEAD
```

假定 LAK 已经发布一个新版本，产品远端仍然引用旧版本。以下变化已在 Linux 主机的临时仓库中验证。

| 动作 | 产品 HEAD 中的 Gitlink | 产品暂存区 | 子模块检出版本 |
|---|---|---|---|
| 初始状态 | 旧 | 旧 | 旧 |
| 在产品仓库拉取，没有新的产品提交 | 旧 | 旧 | 旧 |
| 在子模块中检出新提交 | 旧 | 旧 | 新 |
| 在产品根目录执行 `git add third_party/lvgl_app_kit` | 旧 | 新 | 新 |
| 在产品仓库提交 | 新 | 新 | 新 |

推荐顺序是先在 LAK 的开发仓库修复、验证、提交、推送。再在产品中的子模块获取并检出目标提交，同步嵌套依赖。产品编译验证通过后，暂存新的 Gitlink，检查差异，提交并推送产品仓库。

如果产品已经指向新提交，而 LAK 的远程仓库还拿不到该提交，新同事可以克隆产品主仓库，恢复子模块时却会失败。临时实验中，仅补齐模拟远端遗漏的框架提交，重新执行子模块更新就恢复成功，产品提交无需变化。

## 5. 排错记录：已注册，为什么克隆仍然失败？

初始化过程中先出现 `registered for path`，随后出现 `Failed to connect to 127.0.0.1`。第一条只说明 Git 已经在本地注册了子模块配置。下载仍然要经过 Git 配置的网络路径。

本次 Linux 主机的 Git 代理指向该主机的回环地址，实际代理运行在 Windows 开发机上。两台机器各有自己的 `127.0.0.1`。SSH 登录端口、服务器的转发监听端口和 Windows 代理端口各有用途。

1. 在执行 Git 命令的机器上，用 `git config --show-origin --get http.proxy` 确认代理地址和配置来源。分享日志时隐去凭据。
2. 使用 `git ls-remote https://github.com/lvgl/lvgl.git refs/tags/v9.6.0` 验证能否取到标签对应的提交。
3. 本次通过临时 SSH 反向端口转发验证了网络路径。下例为示意端口，在 Windows PowerShell 中按实际环境替换服务器别名和两端端口。转发仅在 SSH 连接存续期间有效。

```powershell
ssh -o ExitOnForwardFailure=yes -R 127.0.0.1:10080:127.0.0.1:8080 build-host
```

本例把服务器回环地址上的 10080 转到 Windows 回环地址上的 8080。配置与端口匹配后，重新执行 `git submodule update --init --recursive` 即可继续，无需重复添加子模块。

本次实际检出还利用了服务器上已有的可信本地 Git 仓库。正式 `.gitmodules` 仍保留 GitHub 地址，保证其他开发者能按同一条 Gitlink 获取依赖。

## 6. 验收与复盘

- 2026-12-22 验收时，GitHub 的 `main`、开发机的 `HEAD` 与 `origin/main` 均为 `925378a809c659eac269c9d71a3d4858cc2602ca`。当时再次推送返回 `Everything up-to-date`。
- 已在临时目录使用本地 Git 镜像递归克隆，并核对两级提交、`lvgl.h` 和 `CMakeLists.txt`。另行核对过 GitHub 的 LAK 主分支和 LVGL 版本标签。此项未从 GitHub 全量下载全部源码。
- 9.1 的验收对象是版本关系和源码恢复。9.2 将建立应用自己的 CMake 可执行目标。

**自测**　如果子模块实际版本变了，怎样用上面的三条查询区分尚未暂存、已暂存和已经提交？如果同事拿到的版本不正确，应该先核对哪个仓库的哪个提交？
