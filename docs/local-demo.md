# Simple Blockchain 本地操作手册

目标：使用本仓库的 `simple-blockchaind` 完成“代币生产 → 创建两个用户 → 用户 1 向用户 2 转账 → 验证者出块（挖矿）→ 查询块高度和区块信息”的流程。命令均在 Unix Shell 中执行，示例默认已安装 Ignite CLI 与 Go 1.21+。

## 1. 编译二进制并设置环境

```bash
ignite chain build                               # 生成 simple-blockchaind
export SBC_HOME="$HOME/.simple-blockchain"      # 数据目录
export SBC_CHAIN_ID="simple-blockchain-1"
export SBC_DENOM="stake"                        # 见 config.yml 的 default_denom
rm -rf "$SBC_HOME"                              # 如需全新环境先清空

# 初始化节点配置（moniker 可自定义，这里使用 demo-node）
simple-blockchaind init demo-node --chain-id $SBC_CHAIN_ID --home $SBC_HOME

# 通过 config set 写入 client 配置（命令实际存在于 simple-blockchaind config set）
simple-blockchaind config set client chain-id $SBC_CHAIN_ID --home $SBC_HOME
simple-blockchaind config set client keyring-backend test --home $SBC_HOME
simple-blockchaind config set client node tcp://localhost:26657 --home $SBC_HOME
```

> `simple-blockchaind config` 只接受 `set/get` 等子命令，不能直接写 `config chain-id`。上面对 `client` 配置文件逐项赋值是 Cosmos SDK 0.50+ 的正确方式。

## 2. 创建两个用户并“生产”代币

1. 创建用户密钥（保存在 test keyring 中，命令来自 `simple-blockchaind keys` 模块）：

   ```bash
   simple-blockchaind keys add user1 --keyring-backend test --home $SBC_HOME
   - address: cosmos1uzfjxygldhrpeczj76n5jas3nglvh85jaaw4s8
   name: user1
   pubkey: '{"@type":"/cosmos.crypto.secp256k1.PubKey","key":"AvmjqKcRf4qJ6qicpD+nGS8U1sTi5Ns2wdQt33weRK2k"}'
   type: local


   **Important** write this mnemonic phrase in a safe place.
   It is the only way to recover your account if you ever forget your password.

   admit mirror donkey ring behind payment buffalo crew near march tone curtain soul custom deputy cannon umbrella marriage sure omit table tooth drastic reduce

   ---

   simple-blockchaind keys add user2 --keyring-backend test --home $SBC_HOME
   - address: cosmos1vpcc4t2r04r3m9hyxayn4fmwel5asadv25k74s
   name: user2
   pubkey: '{"@type":"/cosmos.crypto.secp256k1.PubKey","key":"Apw+M51ZWkDzI34xdOeQrJVRATC71MiuGpw02ycgRqr5"}'
   type: local


   **Important** write this mnemonic phrase in a safe place.
   It is the only way to recover your account if you ever forget your password.

   chief armed peace culture unhappy eternal shine pond scene flag cover brother reopen six winner receive horse army hip struggle immune kangaroo solve lizard

   ---

   USER1_ADDR=$(simple-blockchaind keys show user1 -a --keyring-backend test --home $SBC_HOME)
   USER2_ADDR=$(simple-blockchaind keys show user2 -a --keyring-backend test --home $SBC_HOME)
   ```

2. 使用 `simple-blockchaind genesis add-genesis-account` 把代币写入创世文件，相当于“生产”代币并创建余额：

   ```bash
   simple-blockchaind genesis add-genesis-account $USER1_ADDR 100000000$SBC_DENOM,500token --home $SBC_HOME
   simple-blockchaind genesis add-genesis-account $USER2_ADDR 50000000$SBC_DENOM,500token --home $SBC_HOME
   ```

## 3. 创建独立矿工节点并启动网络

```bash
# 先为矿工创建专用密钥
simple-blockchaind keys add miner --keyring-backend test --home $SBC_HOME
- address: cosmos1rpskn4n9mf99cg58f9nux9n40mzvq5t9jajzgh
  name: miner
  pubkey: '{"@type":"/cosmos.crypto.secp256k1.PubKey","key":"AugONluosObdp08BAACm25Wjfjho5+vpCThchtgoh/JY"}'
  type: local


**Important** write this mnemonic phrase in a safe place.
It is the only way to recover your account if you ever forget your password.

top poet behind symbol life upset copy ostrich bonus eye festival tiny remember spot matter news enroll grape merge index kiss awesome fan shallow

--- 

MINER_ADDR=$(simple-blockchaind keys show miner -a --keyring-backend test --home $SBC_HOME)

# 给矿工账户追加初始代币（确保有足够抵押和手续费）
simple-blockchaind genesis add-genesis-account $MINER_ADDR 150000000$SBC_DENOM --home $SBC_HOME

# 由 miner 生成 self-delegation gentx
simple-blockchaind genesis gentx miner 100000000$SBC_DENOM \
  --chain-id $SBC_CHAIN_ID \
  --home $SBC_HOME \
  --keyring-backend test

# 收集 gentx 并写回创世文件
simple-blockchaind genesis collect-gentxs --home $SBC_HOME

# 启动节点，miner 验证者开始出块（即“挖矿”），Cosmos SDK 要求设置最低 gas price
simple-blockchaind start --home $SBC_HOME --minimum-gas-prices 0.025$SBC_DENOM --api.enable --api.enabled-unsafe-cors
```

> 若未指定 `--minimum-gas-prices`，Cosmos SDK 会因为缺少最低 gas price 设置而拒绝启动，并提示 “set min gas price in app.toml or flag”。可以通过启动参数设置，或手动编辑 `$SBC_HOME/config/app.toml` 的 `minimum-gas-prices` 字段。

保持 `start` 进程运行，另开一个终端继续后续操作（命令默认都指向 `tcp://localhost:26657`）。

## 4. 用户 1 向用户 2 转账

```bash
AMOUNT=1000000$SBC_DENOM

simple-blockchaind tx bank send $USER1_ADDR $USER2_ADDR $AMOUNT \
  --from user1 \
  --chain-id $SBC_CHAIN_ID \
  --node tcp://localhost:26657 \
  --keyring-backend test \
  --home $SBC_HOME \
  --gas auto --gas-adjustment 1.3 --fees 5000$SBC_DENOM

# 查询交易上链情况，需把 HASH 替换为实际的 txhash（比如 FF1C...），不能直接输入单词 HASH
TX_HASH=替换为实际哈希
simple-blockchaind query tx $TX_HASH --node tcp://localhost:26657 --home $SBC_HOME

# 查看两位用户余额变化
simple-blockchaind query bank balances $USER1_ADDR --node tcp://localhost:26657 --home $SBC_HOME
simple-blockchaind query bank balances $USER2_ADDR --node tcp://localhost:26657 --home $SBC_HOME
```

## 5. 查看块高度与区块信息

```bash
# 最新块高度。CLI 的 `status` 文本格式在不同版本间差异较大，建议直接走 RPC：
curl -s http://localhost:26657/status | jq -r '.result.sync_info.latest_block_height'

# 最新区块
simple-blockchaind query block --node tcp://localhost:26657 --home $SBC_HOME

# 指定高度（示例高度 5），务必设置 --type=height，否则 CLI 会按哈希解析参数
simple-blockchaind query block --type=height 5 --node tcp://localhost:26657 --home $SBC_HOME

# 也可直接走 CometBFT RPC
curl -s http://localhost:26657/block | jq .result.block.header
```

至此，代币生产、账户创建、转账、验证者出块、区块查询均已完成。若需重新实验，停止节点后删除 `$SBC_HOME` 并从第 1 步重新执行即可。
