# 第 1 层（Explore）参考

开场点击进入后：风筝飞到中央 → 睁眼 → 眨眼换色 → 滚轮展开万花筒。

## 目录

```
layer-1/
├── eye/              眼睛（你画的帧 → 再拷到运行目录）
│   ├── frames/       睁 / 半睁 / 闭（见该夹 README）
│   └── README.md
├── palette/          配色（按阶段分文件夹）
│   ├── 01-pre-blink/     眨眼前
│   ├── 02-post-blink/    眨眼后
│   ├── 03-kaleido-a/     万花筒滚轮前段
│   ├── 04-kaleido-b/     万花筒滚轮后段
│   └── README.md
├── kaleidoscope/     万花筒氛围与构图参考
│   └── README.md
├── motion/           （可选）飞入、外飞动态截帧
│   └── README.md
└── README.md
```

## 重要：参考 vs 运行时

| 放哪 | 用途 |
|------|------|
| `references/layer-1/...` | 只给人看 / 对照，**不会**进网页 |
| `public/assets/layer-1/eye/` | **眼睛帧定稿**放这里，代码会加载 |

配色、万花筒图先丢进 `references/` 即可；眼睛帧画好后请同时放到 `public/assets/layer-1/eye/`（或告诉我你只放了 references，我帮你拷）。
