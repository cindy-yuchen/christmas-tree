# 璀璨圣诞树 · Merry Christmas

一个 3D 圣诞树网页：手势互动、音乐、星光粒子，以及**扫码上传照片**——手机扫码把照片传到云端，车机 / 平板 / 其他设备自动显示。

> 基于 [nobody-r/christmas-tree](https://github.com/nobody-r/christmas-tree) 改造。

## 功能

- 🎄 3D 圣诞树（Three.js）：拖动旋转、滚轮/双指缩放、星光粒子
- 🖐️ 摄像头手势识别（MediaPipe Hands）：挥手、捏合抓取照片
- 🎵 背景音乐 + 音频可视化
- 📷 照片展示：默认占位卡 + 上传的照片
- 🔗 **扫码上传照片**（解决车机无法选文件的问题）

## 扫码上传是怎么工作的

1. 打开网页 → 自动生成一个「邀请码」+ 二维码
2. 用手机扫二维码 → 打开上传页 → 选照片上传到 Cloudflare R2
3. 网页每 5 秒轮询一次，自动把新照片显示到圣诞树上

照片按邀请码隔离，别人不知道你的码就看不到你的照片；照片 24 小时后自动删除。

## 部署

### 前端（GitHub Pages）

1. Fork 本仓库
2. 开启 GitHub Pages：`Settings → Pages → Source: main 分支`
3. 访问 `https://<你的用户名>.github.io/<仓库名>/`

### 后端（Cloudflare Worker + R2）

1. 在 [Cloudflare 后台](https://dash.cloudflare.com) 开通 **R2**（免费）
2. 部署 Worker：

```bash
cd workers
wrangler r2 bucket create christmas-tree-photos
wrangler deploy
```

3. 记下部署输出的 Worker 地址（形如 `https://christmas-tree-api.<子域>.workers.dev`）
4. 把 `index.html` 和 `upload.html` 里的 `API_BASE` 改成你的 Worker 地址
5. 提交推送，GitHub Pages 自动更新

## 隐私

- 照片按邀请码隔离，仅凭码访问，无任何公开索引
- 24 小时自动过期（查询时逻辑过滤 + 每天物理清理）
- 不收集、不存储任何用户身份信息

## License

[MIT](./LICENSE)
