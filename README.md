# Zotero 父分类同步

适用于 Zotero 10.0.x。将条目加入子分类时，插件会在同一个文献库中为它补齐各级父分类。例如，将 PDF 导入「A → B → C」，同一条目也会出现在「A」和「B」。从文件导入、拖拽文件或把已有条目加入子分类都会触发此操作。

## 风险提示

本插件使用AI生成，未经过完整充分的测试，对数据可靠性和安全性不做任何保证，请在知悉风险后下载。

## 安装和使用

从 [GitHub Releases](https://github.com/jianjue1/zotero-parent-collections/releases/latest) 下载 `.xpi` 安装包。

1. 打开 Zotero 的 **工具 → 插件**，点击齿轮菜单中的 **从文件安装插件**（Install Plugin From File），选择 `Zotero-Parent-Collections-1.0.0.xpi`。
2. 安装启用后，新加入子分类的条目会自动处理。
3. 要处理已有文献，选择 **工具 → 补齐已有文献的父分类**。插件会扫描个人库和有编辑权限的群组库，完成后显示更新的条目数与分类归属数。可以重复运行。

分类归属属于同一个 Zotero 条目，文件只保存一份。论文条目及独立导入的 PDF 等顶层附件会参与补齐。条目下的笔记和附件随条目一起显示。插件只增加缺失的分类归属，因此从子分类移除条目后，已添加的父分类归属仍会保留。

## 重新打包

在本目录运行下面的命令。

```sh
zip -FS Zotero-Parent-Collections-1.0.0.xpi manifest.json bootstrap.js
```
