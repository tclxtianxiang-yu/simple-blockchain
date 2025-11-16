import './style.css'
import { DirectSecp256k1HdWallet } from '@cosmjs/proto-signing'
import { SigningStargateClient, coins } from '@cosmjs/stargate'
import { Tendermint37Client } from '@cosmjs/tendermint-rpc'
import Long from 'long'
import { Buffer } from 'buffer'

window.Buffer = Buffer
window.Long = Long

const app = document.querySelector('#app')

const state = {
  restEndpoint: 'http://localhost:1317',
  rpcEndpoint: 'http://localhost:26657',
  transferSubmitting: false,
}

app.innerHTML = `
  <main class="mx-auto max-w-6xl px-6 py-12 space-y-8">
    <header class="glass-card relative overflow-hidden">
      <div class="absolute inset-0 bg-gradient-to-r from-sb-accent/30 to-sb-accent-2/20 opacity-60 blur-3xl"></div>
      <div class="relative space-y-3">
        <p class="text-xs uppercase tracking-[0.4em] text-slate-400">Simple Blockchain</p>
        <h1 class="text-3xl font-semibold text-white">Web Explorer</h1>
        <p class="status-text text-base">基于 Cosmos SDK / CometBFT 的本地节点控制台，内置账户、交易、区块与转账操作。</p>
        <div class="flex flex-wrap gap-4 pt-4 text-sm text-slate-400">
          <span class="inline-flex items-center gap-2 rounded-full border border-sb-border px-4 py-2">REST 1317</span>
          <span class="inline-flex items-center gap-2 rounded-full border border-sb-border px-4 py-2">RPC 26657</span>
          <span class="inline-flex items-center gap-2 rounded-full border border-sb-border px-4 py-2">CosmJS / SIGN_MODE_DIRECT</span>
        </div>
      </div>
    </header>

    <section class="glass-card space-y-6">
      <div class="grid gap-6 md:grid-cols-2">
        <label class="input-wrapper flex flex-col">
          <span>REST API 地址</span>
          <input id="restEndpoint" type="text" value="${state.restEndpoint}" />
        </label>
        <label class="input-wrapper flex flex-col">
          <span>RPC API 地址</span>
          <input id="rpcEndpoint" type="text" value="${state.rpcEndpoint}" />
        </label>
      </div>
      <div class="flex flex-wrap items-center gap-4">
        <button class="primary-btn" id="refreshEndpoints">刷新数据</button>
        <span class="status-text">最后刷新：<span id="lastRefresh">尚未刷新</span></span>
      </div>
      <p class="status-text">请确保 <code class="text-emerald-300">simple-blockchaind start --api.enable --api.enabled-unsafe-cors</code> 已在本地运行。</p>
    </section>

    <section class="glass-card">
      <div class="tabs flex gap-2 border-b border-sb-border/60 pb-2">
        <button class="active" data-tab="accounts">账户信息</button>
        <button data-tab="transactions">交易记录</button>
        <button data-tab="blocks">区块信息</button>
        <button data-tab="validators">打包/验证者</button>
        <button data-tab="transfer">发起转账</button>
      </div>

      <div class="tab-panel active" id="tab-accounts">
        <div class="mt-6 space-y-2">
          <div class="flex items-center justify-between">
            <h2 class="text-xl font-semibold">账户列表与余额</h2>
          </div>
          <p class="status-text">数据源：<code class="text-indigo-300">/cosmos/auth/v1beta1/accounts</code> 与 <code class="text-indigo-300">/cosmos/bank/v1beta1/balances/{address}</code></p>
        </div>
        <div class="mt-6 overflow-hidden rounded-2xl border border-sb-border">
          <table class="table-dark">
            <thead>
              <tr>
                <th>地址</th>
                <th>用户名</th>
                <th>类型</th>
                <th>余额</th>
              </tr>
            </thead>
            <tbody id="accountsTable"></tbody>
          </table>
        </div>
      </div>

      <div class="tab-panel" id="tab-transactions">
        <div class="mt-6 flex flex-wrap items-center justify-between gap-4">
          <h2 class="text-xl font-semibold">最新交易</h2>
          <button class="primary-btn" id="refreshTx">刷新</button>
        </div>
        <p class="status-text">默认展示最近 20 笔交易；来自 RPC <code class="text-indigo-300">tx_search</code> 与 REST 详情。</p>
        <div class="mt-6 overflow-hidden rounded-2xl border border-sb-border">
          <table class="table-dark">
            <thead>
              <tr>
                <th>高度</th>
                <th>Tx Hash</th>
                <th>时间</th>
                <th>消息摘要</th>
              </tr>
            </thead>
            <tbody id="txTable"></tbody>
          </table>
        </div>
      </div>

      <div class="tab-panel" id="tab-blocks">
        <div class="mt-6 space-y-4">
          <h2 class="text-xl font-semibold">区块高度与详情</h2>
          <div class="grid gap-4 md:grid-cols-3">
            <div class="stats-card">
              <span class="label">最新高度</span>
              <div class="value" id="latestHeight">-</div>
            </div>
            <div class="stats-card">
              <span class="label">最新提议者</span>
              <div class="value" id="latestProposer">-</div>
            </div>
            <div class="stats-card">
              <span class="label">最新区块交易数</span>
              <div class="value" id="latestTxCount">-</div>
            </div>
          </div>
          <form id="blockSearch" class="flex flex-wrap gap-4">
            <label class="input-wrapper flex-1 min-w-[220px]">
              <span>查询指定高度</span>
              <input type="number" id="blockHeightInput" placeholder="例如 5" />
            </label>
            <button class="primary-btn" type="submit">查询</button>
          </form>
          <pre class="block-detail" id="blockDetail">尚未查询</pre>
        </div>
      </div>

      <div class="tab-panel" id="tab-validators">
        <div class="mt-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 class="text-xl font-semibold">验证者 / 打包信息</h2>
            <p class="status-text">来源：<code class="text-indigo-300">/cosmos/base/tendermint/v1beta1/validatorsets/latest</code></p>
          </div>
          <button class="primary-btn" id="refreshValidators">刷新</button>
        </div>
        <div class="mt-6 overflow-hidden rounded-2xl border border-sb-border">
          <table class="table-dark">
            <thead>
              <tr>
                <th>地址</th>
                <th>投票权</th>
                <th>优先级</th>
              </tr>
            </thead>
            <tbody id="validatorTable"></tbody>
          </table>
        </div>
      </div>

      <div class="tab-panel" id="tab-transfer">
        <div class="mt-6 space-y-3">
          <h2 class="text-xl font-semibold">发起链上转账</h2>
          <p class="status-text">CosmJS SIGN_MODE_DIRECT，本地测试使用，请妥善保管助记词。</p>
        </div>
        <form id="transferForm" class="mt-6 grid gap-5 md:grid-cols-2">
          <label class="input-wrapper">
            <span>Chain ID</span>
            <input id="transferChainId" type="text" value="simple-blockchain-1" required />
          </label>
          <label class="input-wrapper">
            <span>发送者地址</span>
            <input id="transferFrom" type="text" placeholder="cosmos1..." required />
          </label>
          <label class="input-wrapper md:col-span-2">
            <span>发送者助记词（12/24 词）</span>
            <textarea id="transferMnemonic" placeholder="twelve/24 english words" required></textarea>
          </label>
          <label class="input-wrapper">
            <span>接收者地址</span>
            <input id="transferTo" type="text" placeholder="cosmos1..." required />
          </label>
          <label class="input-wrapper">
            <span>转账金额</span>
            <div class="mt-2 flex gap-3">
              <input class="flex-1" type="number" id="transferAmount" value="1000000" min="1" />
              <input class="w-28" type="text" id="transferAmountDenom" value="stake" />
            </div>
          </label>
          <label class="input-wrapper">
            <span>手续费 (gas 固定 200000)</span>
            <div class="mt-2 flex gap-3">
              <input class="flex-1" type="number" id="transferFee" value="5000" min="1" />
              <input class="w-28" type="text" id="transferFeeDenom" value="stake" />
            </div>
          </label>
          <label class="input-wrapper md:col-span-2">
            <span>备注（可选）</span>
            <input type="text" id="transferMemo" placeholder="memo" />
          </label>
          <div class="md:col-span-2 flex flex-wrap items-center gap-4">
            <button class="primary-btn" type="submit" id="submitTransfer">发起交易</button>
            <span class="status-text" id="transferStatus">尚未提交</span>
          </div>
        </form>
      </div>
    </section>
  </main>
`

const tabs = document.querySelectorAll('.tabs button')
const panels = document.querySelectorAll('.tab-panel')

tabs.forEach((btn) => {
  btn.addEventListener('click', () => {
    tabs.forEach((b) => b.classList.remove('active'))
    panels.forEach((panel) => panel.classList.remove('active'))
    btn.classList.add('active')
    document.querySelector(`#tab-${btn.dataset.tab}`).classList.add('active')
  })
})

const restInput = document.getElementById('restEndpoint')
const rpcInput = document.getElementById('rpcEndpoint')
const lastRefresh = document.getElementById('lastRefresh')
const accountsTable = document.getElementById('accountsTable')
const txTable = document.getElementById('txTable')
const validatorTable = document.getElementById('validatorTable')
const blockDetail = document.getElementById('blockDetail')
const latestHeight = document.getElementById('latestHeight')
const latestProposer = document.getElementById('latestProposer')
const latestTxCount = document.getElementById('latestTxCount')

function setTableMessage(tbody, message, cols = 4) {
  tbody.innerHTML = `<tr><td colspan="${cols}" style="text-align:center; padding:18px; color:#64748b;">${message}</td></tr>`
}

function updateLastRefresh() {
  lastRefresh.textContent = new Date().toLocaleString()
}

async function fetchJSON(url) {
  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`请求失败: ${res.status}`)
  }
  return res.json()
}

function extractAddress(account) {
  return (
    account.address ||
    account.base_account?.address ||
    account.base_vesting_account?.base_account?.address ||
    ''
  )
}

function extractName(account) {
  return (
    account.name ||
    account.base_account?.name ||
    account.base_vesting_account?.base_account?.name ||
    '-' )
}

function extractType(account) {
  const raw = account['@type'] || 'unknown'
  return raw.split('.').pop()
}

function formatCoins(balances = []) {
  if (!balances.length) return '0'
  return balances.map((coin) => `${Number(coin.amount).toLocaleString()} ${coin.denom}`).join(', ')
}

async function loadAccounts() {
  setTableMessage(accountsTable, '加载中...')
  try {
    const res = await fetchJSON(`${state.restEndpoint}/cosmos/auth/v1beta1/accounts?pagination.limit=50`)
    const accounts = res.accounts || []
    if (!accounts.length) {
      setTableMessage(accountsTable, '未找到账户')
      return
    }
    const rows = []
    for (const account of accounts) {
      const address = extractAddress(account)
      if (!address) continue
      let balances = []
      try {
        const balRes = await fetchJSON(`${state.restEndpoint}/cosmos/bank/v1beta1/balances/${address}`)
        balances = balRes.balances || []
      } catch (err) {
        balances = [{ amount: 'N/A', denom: err.message }]
      }
      rows.push(`<tr>
        <td style="font-family:monospace; font-size:13px;">${address}</td>
        <td>${extractName(account)}</td>
        <td>${extractType(account)}</td>
        <td>${formatCoins(balances)}</td>
      </tr>`)
    }
    accountsTable.innerHTML = rows.join('') || '<tr><td colspan="4">未找到带余额的账户</td></tr>'
  } catch (err) {
    setTableMessage(accountsTable, `查询失败: ${err.message}`)
  }
}

function summarizeMessage(msg = {}) {
  const type = msg['@type'] || '未知'
  if (msg.amount) {
    const list = Array.isArray(msg.amount) ? msg.amount : [msg.amount]
    return `${type} (${list.map((c) => `${c.amount}${c.denom}`).join(', ')})`
  }
  if (msg.value) return `${type} (${JSON.stringify(msg.value)})`
  return type
}

async function loadTransactions() {
  setTableMessage(txTable, '加载中...', 4)
  try {
    const query = encodeURIComponent('"tx.height>0"')
    const res = await fetchJSON(`${state.rpcEndpoint}/tx_search?query=${query}&per_page=20&order_by=%22desc%22`)
    const txs = res.result?.txs || []
    if (!txs.length) {
      setTableMessage(txTable, '暂无交易', 4)
      return
    }
    const details = await Promise.all(
      txs.map((tx) =>
        fetchJSON(`${state.restEndpoint}/cosmos/tx/v1beta1/txs/${tx.hash}`).catch(() => null)
      )
    )
    const rows = txs.map((tx, idx) => {
      const detail = details[idx]?.tx_response
      const messages = detail?.tx?.body?.messages || []
      return `<tr>
        <td>${detail?.height || tx.height}</td>
        <td style="font-family:monospace; font-size:13px;">${tx.hash}</td>
        <td>${detail?.timestamp || '-'}</td>
        <td>${messages.map((m) => summarizeMessage(m)).join('<br/>') || '-'}</td>
      </tr>`
    })
    txTable.innerHTML = rows.join('')
  } catch (err) {
    setTableMessage(txTable, `查询失败: ${err.message}`, 4)
  }
}

async function loadLatestBlock() {
  try {
    const res = await fetchJSON(`${state.restEndpoint}/cosmos/base/tendermint/v1beta1/blocks/latest`)
    const header = res.block?.header || {}
    latestHeight.textContent = header.height || '-'
    latestProposer.textContent = header.proposer_address || '-'
    latestTxCount.textContent = res.block?.data?.txs?.length || 0
    blockDetail.textContent = JSON.stringify(res.block, null, 2)
  } catch (err) {
    blockDetail.textContent = `查询失败：${err.message}`
    latestHeight.textContent = '-'
    latestProposer.textContent = '-'
    latestTxCount.textContent = '-'
  }
}

async function loadBlockByHeight(height) {
  if (!height) {
    blockDetail.textContent = '请输入区块高度'
    return
  }
  blockDetail.textContent = '查询中...'
  try {
    const res = await fetchJSON(`${state.restEndpoint}/cosmos/base/tendermint/v1beta1/blocks/${height}`)
    blockDetail.textContent = JSON.stringify(res.block, null, 2)
  } catch (err) {
    blockDetail.textContent = `查询失败：${err.message}`
  }
}

async function loadValidatorSet() {
  setTableMessage(validatorTable, '加载中...', 3)
  try {
    const res = await fetchJSON(`${state.restEndpoint}/cosmos/base/tendermint/v1beta1/validatorsets/latest`)
    const validators = res.validators || []
    if (!validators.length) {
      setTableMessage(validatorTable, '未获取到验证者', 3)
      return
    }
    validatorTable.innerHTML = validators
      .map((val) => `<tr>
        <td style="font-family:monospace; font-size:13px;">${val.address}</td>
        <td>${val.voting_power}</td>
        <td>${val.proposer_priority}</td>
      </tr>`)
      .join('')
  } catch (err) {
    setTableMessage(validatorTable, `查询失败：${err.message}`, 3)
  }
}

async function submitTransfer(event) {
  event.preventDefault()
  if (state.transferSubmitting) return
  const statusEl = document.getElementById('transferStatus')
  const chainId = document.getElementById('transferChainId').value.trim()
  const mnemonic = document.getElementById('transferMnemonic').value.trim()
  const fromAddr = document.getElementById('transferFrom').value.trim()
  const toAddr = document.getElementById('transferTo').value.trim()
  const amountValue = document.getElementById('transferAmount').value.trim()
  const amountDenom = document.getElementById('transferAmountDenom').value.trim()
  const feeValue = document.getElementById('transferFee').value.trim()
  const feeDenom = document.getElementById('transferFeeDenom').value.trim()
  const memo = document.getElementById('transferMemo').value.trim()

  if (!mnemonic) {
    statusEl.textContent = '发送失败：请输入助记词'
    statusEl.classList.add('error')
    return
  }

  state.transferSubmitting = true
  statusEl.textContent = '正在签名并广播...'
  statusEl.classList.remove('error')

  try {
    const wallet = await DirectSecp256k1HdWallet.fromMnemonic(mnemonic, { prefix: 'cosmos' })
    const [account] = await wallet.getAccounts()
    if (fromAddr && fromAddr !== account.address) {
      console.warn('输入地址与助记词地址不一致，将使用助记词对应地址')
    }
    const client = await createSigningClient(state.rpcEndpoint, wallet)
    if (chainId) {
      const fetchedChainId = await client.getChainId()
      if (fetchedChainId !== chainId) {
        console.warn(`链 ID 不匹配: 输入 ${chainId}, 节点 ${fetchedChainId}`)
      }
    }

    const sendAmount = coins(Number(amountValue), amountDenom)
    const fee = {
      amount: [
        {
          amount: String(feeValue),
          denom: feeDenom,
        },
      ],
      gas: '200000',
    }

    const result = await client.sendTokens(account.address, toAddr, sendAmount, fee, memo || undefined)
    statusEl.textContent = `成功：高度 ${result.height}, TxHash ${result.transactionHash}`
    statusEl.classList.remove('error')
    event.target.reset()
    document.getElementById('transferChainId').value = chainId
    document.getElementById('transferAmountDenom').value = amountDenom
    document.getElementById('transferFeeDenom').value = feeDenom
  } catch (err) {
    console.error(err)
    statusEl.textContent = `发送失败：${err.message || err}`
    statusEl.classList.add('error')
  } finally {
    state.transferSubmitting = false
  }
}

async function createSigningClient(endpoint, signer) {
  if (!endpoint) {
    throw new Error('请填写 RPC 地址')
  }
  try {
    // Cosmos SDK 0.50+ 默认使用 CometBFT 0.38，需要强制使用 Tendermint37Client
    // 否则 cosmjs 会自动退回到 0.34 解析器，导致 base64 报错
    const tmClient = await Tendermint37Client.connect(endpoint)
    return await SigningStargateClient.createWithSigner(tmClient, signer)
  } catch (err) {
    console.warn('Tendermint37Client 连接失败，尝试使用默认连接', err)
    return SigningStargateClient.connectWithSigner(endpoint, signer)
  }
}

function applyEndpoints() {
  state.restEndpoint = restInput.value.trim() || state.restEndpoint
  state.rpcEndpoint = rpcInput.value.trim() || state.rpcEndpoint
  updateLastRefresh()
  loadAccounts()
  loadTransactions()
  loadLatestBlock()
  loadValidatorSet()
}

// events
document.getElementById('refreshEndpoints').addEventListener('click', applyEndpoints)
document.getElementById('refreshTx').addEventListener('click', loadTransactions)
document.getElementById('refreshValidators').addEventListener('click', loadValidatorSet)
document.getElementById('transferForm').addEventListener('submit', submitTransfer)
document.getElementById('blockSearch').addEventListener('submit', (e) => {
  e.preventDefault()
  const height = document.getElementById('blockHeightInput').value
  loadBlockByHeight(height)
})

applyEndpoints()
