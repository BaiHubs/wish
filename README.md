# 愿遇星流 · 繁花彩蝶 · 烟火祝福

一个基于 Electron + Three.js 的全屏粒子视觉项目：从粒子时钟倒计时开始，经过流星、许愿女孩、繁花、蝴蝶与最终烟花，配合粒子文字和背景音乐。

## 项目结构

```text
wish/
├─ assets/
│  ├─ bgm.mp3            背景音乐
│  ├─ clock.jpg          时钟装饰参考图（运行时不加载）
│  └─ girl-cutout.png    女孩参考图裁切/蒙版素材
├─ js/
│  ├─ main-scene.js      深空基座、共享粒子材质、主循环、交互
│  ├─ clock.js           粒子时钟、罗马数字、星轨、时间长河
│  ├─ meteor.js          流星、女孩浮雕、文字聚合
│  ├─ butterfly.js       繁花、蝴蝶生成与飞行
│  ├─ fireworks.js       烟花、冲击波、最终祝福
│  └─ glyphs.js          内嵌汉字轮廓，避免系统字体缺失
├─ wish-text.json        四段祝福文字配置
├─ preload.js            读取 JSON 文本 / 关闭窗口 IPC
├─ main.js               Electron 主进程
├─ index.html            页面与背景音乐元素
├─ README.md
└─ package.json
```

## 运行

```bash
npm install
npm start
```

打包 Windows 单文件：

```bash
npm run build
```

窗口使用的关键设置：

- `preload.js`：读取文本配置、提供关闭接口；
- `sandbox: false`：允许 preload 读取本地 JSON；
- `contextIsolation: true`：页面与 Node 上下文隔离；
- 鼠标不再穿透窗口，点击推进和文字扰动才可用。

## 交互

### 点击推进

时钟倒计时、时钟消散和段落间的化蝶/安静过渡自动播放；从流星画面开始，四个主要画面需要点击继续：

1. 流星 + 女孩 +「愿遇星流」
2. 繁花 +「愿如繁花」
3. 蝴蝶 +「愿如彩蝶」
4. 烟花 +「烟火漫空，节日快乐」

每个画面约 `2.8s` 后底部出现「点击继续」。最终烟花画面点击后播放淡出并关闭窗口。

### 文字粒子扰动

鼠标移动到文字附近时，文字粒子会向外散开；鼠标离开后平滑恢复原字形。

### 背景音乐

`index.html` 中的 `<audio id="bgm">` 使用 `assets/bgm.mp3` 循环播放。

- 页面加载时会尝试自动播放；
- 浏览器或 Electron 拦截自动播放时，第一次鼠标点击会自动开始；
- 音量会渐入到约 `0.32`；
- 替换音乐时保持文件名 `assets/bgm.mp3` 即可。

## 文本配置

编辑根目录的 `wish-text.json`：

```json
{
  "lines": [
    "愿遇星流，所愿皆赴",
    "愿如繁花，静绽芳华",
    "愿如彩蝶，乘风而舞",
    "烟火漫空，节日快乐"
  ]
}
```

> 文本使用 `js/glyphs.js` 中的内嵌汉字轮廓采样。如果换成新的汉字，需要在 `js/glyphs.js` 中补充对应字形，否则该字不会显示。浏览器环境没有 preload 时会回退到内置的默认四句。

## 资源说明

- `assets/girl-cutout.png`：女孩运行时的唯一图像依赖，已烘焙裁切和透明蒙版；
- `assets/clock.jpg`：仅作为时钟造型参考，运行时不会加载；
- `assets/bgm.mp3`：背景音乐；
- `wish-text.json`：文本内容；
- `js/glyphs.js`：内嵌字形数据。

## 备注

- 当前窗口是置顶、无边框、非鼠标穿透窗口。若需要恢复“点击穿透到桌面”，会同时失去点击推进和文字扰动。
- 项目没有单元测试，主要通过 Electron 分段截图、`node --check` 和 `git diff --check` 验证。
- `README` 中的路径均相对于项目根目录。
