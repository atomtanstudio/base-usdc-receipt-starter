import {
  extractOfficialUsdcTransfers,
  matchExpectedTransfer,
  normalizeAddress,
  normalizeTransactionHash,
  parseUsdcAmount,
  type BaseReceipt,
  type MatchResult,
  type UsdcTransfer,
} from './usdcReceiptInspector'

export const BASE_PUBLIC_RPC_URL = 'https://mainnet.base.org'

export type RpcCall = (method: string, params: unknown[]) => Promise<unknown>

export type InspectBaseUsdcReceiptInput = {
  transactionHash: string
  expectedRecipient?: string
  expectedAmount?: string
  rpc?: RpcCall
  rpcUrl?: string
  timeoutMs?: number
}

export type UnconfirmedInspection = {
  state: 'not_found' | 'pending'
  transactionHash: string
}

export type ConfirmedInspection = {
  state: 'confirmed'
  transactionHash: string
  succeeded: boolean
  canonical: boolean
  blockNumber: string | null
  confirmations: string | null
  blockTime: string | null
  transfers: UsdcTransfer[]
  expectedMatch: MatchResult
}

export type BaseUsdcReceiptInspection = UnconfirmedInspection | ConfirmedInspection

type JsonRpcResponse<T> = {
  result?: T
  error?: { code?: number; message?: string }
}

type CanonicalBlock = {
  hash?: string
  timestamp?: string
}

function parseHexQuantity(value: string | undefined): bigint | null {
  if (!value || !/^0x[0-9a-f]+$/iu.test(value)) return null
  return BigInt(value)
}

function blockTimestamp(value: string | undefined): string | null {
  const seconds = parseHexQuantity(value)
  if (seconds === null) return null
  return new Date(Number(seconds * 1000n)).toISOString()
}

async function publicBaseRpc(
  method: string,
  params: unknown[],
  rpcUrl: string,
  timeoutMs: number,
): Promise<unknown> {
  const response = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!response.ok) throw new Error(`Base RPC returned HTTP ${response.status}.`)
  const payload = await response.json() as JsonRpcResponse<unknown>
  if (payload.error) throw new Error(payload.error.message || 'Base RPC returned an error.')
  return payload.result
}

export async function inspectBaseUsdcReceipt(
  input: InspectBaseUsdcReceiptInput,
): Promise<BaseUsdcReceiptInspection> {
  const transactionHash = normalizeTransactionHash(input.transactionHash)
  if (!transactionHash) throw new Error('Transaction hash must be 0x followed by 64 hexadecimal characters.')

  let expectedRecipient: string | undefined
  if (input.expectedRecipient?.trim()) {
    const recipient = normalizeAddress(input.expectedRecipient)
    if (!recipient) throw new Error('Expected recipient must be a complete 0x EVM address.')
    expectedRecipient = recipient
  }

  let expectedAmountMicros: bigint | undefined
  if (input.expectedAmount?.trim()) {
    const amount = parseUsdcAmount(input.expectedAmount)
    if (amount === null) throw new Error('Expected amount must be non-negative with no more than six decimals.')
    expectedAmountMicros = amount
  }

  const rpcUrl = input.rpcUrl || BASE_PUBLIC_RPC_URL
  const timeoutMs = input.timeoutMs ?? 12_000
  const rpc: RpcCall = input.rpc || ((method, params) => publicBaseRpc(method, params, rpcUrl, timeoutMs))
  const receipt = await rpc('eth_getTransactionReceipt', [transactionHash]) as BaseReceipt | null
  if (!receipt) {
    const transaction = await rpc('eth_getTransactionByHash', [transactionHash])
    return { state: transaction ? 'pending' : 'not_found', transactionHash }
  }

  const [latestBlockHex, block] = await Promise.all([
    rpc('eth_blockNumber', []) as Promise<string>,
    receipt.blockNumber
      ? rpc('eth_getBlockByNumber', [receipt.blockNumber, false]) as Promise<CanonicalBlock | null>
      : Promise.resolve(null),
  ])
  const receiptBlock = parseHexQuantity(receipt.blockNumber)
  const latestBlock = parseHexQuantity(latestBlockHex)
  const confirmations = receiptBlock !== null && latestBlock !== null && latestBlock >= receiptBlock
    ? String(latestBlock - receiptBlock + 1n)
    : null
  const canonical = Boolean(block?.hash && receipt.blockHash && block.hash.toLowerCase() === receipt.blockHash.toLowerCase())
  const transfers = extractOfficialUsdcTransfers(receipt)

  return {
    state: 'confirmed',
    transactionHash,
    succeeded: receipt.status === '0x1',
    canonical,
    blockNumber: receiptBlock === null ? null : String(receiptBlock),
    confirmations,
    blockTime: blockTimestamp(block?.timestamp),
    transfers,
    expectedMatch: matchExpectedTransfer(transfers, {
      recipient: expectedRecipient,
      amountMicros: expectedAmountMicros,
    }),
  }
}
