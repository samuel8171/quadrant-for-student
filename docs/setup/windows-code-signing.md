# Windows 便携版代码签名与分发说明

## 为什么无签名便携包会触发 SmartScreen？

`electron-builder.yml` 默认设置了 `signAndEditExecutable: false`，目的是保证本地 Windows 环境（无证书、无管理员/开发者模式符号链接权限）也能正常打包便携版 `.exe`。
未经过 Authenticode 签名的 `.exe` 在首次下载运行时会被 Windows Defender SmartScreen 弹出「Windows 已保护你的电脑」提示。

## 默认无签名本地打包

直接运行包装脚本即可（自动将产物先构建至 `tmp/dist-${version}` 再拷入 `dist/`，并生成 `.sha256` 校验文件）：

```powershell
node scripts/package-win.mjs
```

可先用 `--dry-run` 预检当前环境变量与签名模式：

```powershell
node scripts/package-win.mjs --dry-run
```

## 接入代码签名证书（CI / 发布机）

推荐在 CI Secrets 或发布机环境变量中配置标准 `electron-builder` 证书变量，无需改动 `electron-builder.yml`：

| 环境变量 | 说明 |
| :--- | :--- |
| `CSC_LINK` | PFX/P12 证书文件路径或 Base64 内容 |
| `CSC_KEY_PASSWORD` | 证书私钥密码 |
| `WIN_SIGN_ENABLED` | 使用外部签名工具/Azure Trusted Signing 时可设为 `1` |
| `WIN_EDIT_EXECUTABLE` | 无证书但需强制编辑 exe 资源头与图标时设为 `1` |

当检测到 `CSC_LINK + CSC_KEY_PASSWORD` 或 `WIN_SIGN_ENABLED=1` 时，`scripts/package-win.mjs` 会自动附加 `--config.win.signAndEditExecutable=true` 执行签名与元数据注入。

> 提示：若需最大限度降低首次分发拦截，建议使用支持信誉积累的 OV/EV 代码签名证书或 Azure Trusted Signing，并在发布说明中一并附带生成的 `象限-${version}.exe.sha256` 校验值。
