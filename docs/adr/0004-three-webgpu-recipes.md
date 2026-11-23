# 3D 配方使用 Three.js WebGPU

## 决策

框架维护的唯一 3D 配方使用 `three/webgpu` 的 `WebGPURenderer`，并要求实际使用 WebGPU 后端。设备初始化失败或实际后端不满足要求时，游戏显示启动错误，检查报告记录失败。框架公共接口保持渲染器中立，Three.js 及其官方 addons 由游戏项目锁定版本，游戏项目仍可选择自己的渲染和打包工具。 [Three.js 渲染器文档](https://threejs.org/docs/pages/WebGPURenderer.html)

基础材质和动画优先使用 Three.js 自带能力。自定义材质效果使用节点材质与 TSL，有实际需求时使用 `RenderPipeline` 组合后处理。训练场的短命中粒子由 Three.js 实现。复杂粒子在游戏出现对应需求且锁定版本通过 WebGPU 实测后使用 `three.quarks/webgpu`。 [Three.js WebGPU 指南](https://threejs.org/manual/pages/webgpurenderer) · [后处理指南](https://threejs.org/manual/pages/webgpu-postprocessing.html) · [three.quarks 上游](https://github.com/Alchemist0823/three.quarks#-webgpu-threejs-webgpurenderer)

统一后端让材质、效果和画面验收只依赖一条受维护的渲染路径。适配器和驱动能否启用 WebGPU 由目标环境决定，因此平台支持以实际打包运行的证据为准。

## 实现状态

Ion Range 训练场是该配方的可运行消费者。训练场作为本地独立项目提供源码与运行说明，使用 `npm pack` 生成的框架包，并采用 electron-vite 构建、electron-builder 打包。 [验收条件](../acceptance.md#real-time-webgpu-path)
