# WART Wallet for Chrome · Beta 0.2

独立的 Manifest V3 扩展，支持 Warthog Legacy 主网。仅限临时测试账户。扩展可以提交真实交易，尚未通过独立安全审计、真实 Chrome 加载和主网端到端验证。请勿导入持有资产的私钥。

## 安装

使用 Chrome 120 或更新版本。解压安装包，在 chrome://extensions 打开开发者模式，点击「加载已解压的扩展程序」，选择直接包含 manifest.json 的文件夹。点击扩展图标打开独立标签页。保留这个目录，移除扩展会清除本地数据。

## 首次使用

1. 选择 Create wallet，设置至少 8 个字符的独立密码。没有助记词或密码找回服务。
2. 在 Manage 里选择 Export .wartbackup，将下载的文件交给 Verify file 核对副本。验证只比对文件内容。将密码和备份分开保管，到另一个隔离的测试配置中用 Restore 验证恢复后再使用。
3. Receive 显示地址和二维码。Send 接受 48 位十六进制地址，最多 8 位小数。核对费用、总额和完整收款地址。点击 Confirm & send 就会本地签名并尝试广播。解锁期间不再要求密码。
4. 交易提交后保留交易 ID。只在账户解锁、页面可见时自动检查。2/2 表示两个节点都验证了至少两次确认。结果未知或长期未确认时，请独立核查链上记录，不要重复发送、清除存储或换端补发。超过交易锚定高度 8300 个区块后，两个节点均查不到交易且链状态一致时，可独立核查交易 ID 并重新输入密码解除本地锁定。解除不会撤销或重发交易。
5. Lock 锁定当前页，Switch account 可创建、导入或切换账户。每个账户默认闲置 2 分钟锁定，可选 5 或 15 分钟。多个标签页分别锁定，离开前请关闭所有钱包标签页。

## 兼容与限制

支持 64 位十六进制私钥导入和 104 字节 WRT3 加密文件。旧 .wart 文件请先在桌面端导出为 .wartbackup。收款白名单、转账上限、待确认记录与其他设备不互通。此版没有白名单、转账限额、Touch ID、扫码输入或 DApp 支持。账户名、地址和待确认交易 ID 在本地可见，私钥以加密文件形式保存在 Chrome 本地存储。解锁后密钥在页面内存中，JavaScript 无法保证彻底擦除内存。

扩展只访问 warthognode.duckdns.org 和 mainnet.wartnode.com。公开节点会看到 IP 和查询的地址。余额和自动手续费经过双节点检查，自动手续费超过 0.3 WART 暂停。活动记录来自一个节点，最多显示 15 条。双节点一致不能替代独立全节点验证。

## 开发

Node 24。运行 npm install、npm run build、npm test。类型检查用 npx tsc。构建产物在 extension。测试采用模拟网络和临时密钥。跨端测试在本项目工作区执行 bash tests/parity.sh，需要相邻的 Android-0.14、mac51、对应的 JDK、JAR 和 Mac Python 环境。安装版不需要这些环境。

This independent community beta is unaudited. Use disposable accounts only. WART transfers are real and irreversible. Third-party notices are in extension/NOTICES.txt and extension/OFL.txt.
