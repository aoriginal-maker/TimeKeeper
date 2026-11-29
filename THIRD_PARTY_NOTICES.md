# 第三方组件

时序原创代码和资源采用 MIT 许可证。下列组件保留各自的许可与署名。

- **Electron 和 Chromium**。Windows 成品根目录保留 Electron 自带的 LICENSE 和 LICENSES.chromium.html。
- **Saira**。The Saira Project Authors，SIL Open Font License 1.1。完整许可随字体分发。[Saira 许可](src/ui/fonts/Saira-OFL.txt)
- **OPUS-MT 英译中模型**。Helsinki-NLP 的 Apache-2.0 模型，由 Xenova 转换为 ONNX。时序在分词器中把已有的简体中文语言标记登记为特殊标记。模型目录随附许可和上游版本说明。[上游模型](https://huggingface.co/Helsinki-NLP/opus-mt-en-zh) [模型说明与署名](src/assets/translation-models/opus-mt-en-zh/NOTICE.txt)
- **npm 依赖**。确切版本记录在锁文件中，发布包内包含各运行时依赖自带的许可证文件。[依赖锁文件](package-lock.json)

日报内容来自各信源，应用提供原文链接和信源署名。
