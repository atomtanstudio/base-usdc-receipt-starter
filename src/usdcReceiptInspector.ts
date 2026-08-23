export const BASE_USDC_ADDRESS = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913'
export const ERC20_TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'

export type ReceiptLog = {
  address?: string
  data?: string
  topics?: string[]
  logIndex?: string
}

export type BaseReceipt = {
  transactionHash?: string
  status?: string
  blockNumber?: string
  blockHash?: string
  from?: string
  to?: string | null
  logs?: ReceiptLog[]
}

export type UsdcTransfer = {
  sender: string
  recipient: string
  amountMicros: bigint
  amount: string
  logIndex: number
}

export type ExpectedTransfer = {
  recipient?: string
  amountMicros?: bigint
}

export type MatchResult = {
  state: 'not_requested' | 'matched' | 'not_matched' | 'ambiguous'
  matches: UsdcTransfer[]
}

const TX_HASH = /^0x[0-9a-fA-F]{64}$/u
const ADDRESS = /^0x[0-9a-fA-F]{40}$/u
const WORD = /^0x[0-9a-fA-F]{64}$/u
const HEX_QUANTITY = /^0x[0-9a-fA-F]+$/u

export function normalizeTransactionHash(value: string): string | null {
  const trimmed = value.trim()
  return TX_HASH.test(trimmed) ? trimmed.toLowerCase() : null
}

export function normalizeAddress(value: string): string | null {
  const trimmed = value.trim()
  return ADDRESS.test(trimmed) ? trimmed.toLowerCase() : null
}

export function parseUsdcAmount(value: string): bigint | null {
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,6}))?$/u.exec(value.trim())
  if (!match) return null
  const fraction = (match[2] || '').padEnd(6, '0')
  return BigInt(match[1]) * 1_000_000n + BigInt(fraction || '0')
}

export function formatUsdcMicros(value: bigint): string {
  const whole = value / 1_000_000n
  const fraction = String(value % 1_000_000n).padStart(6, '0').replace(/0+$/u, '')
  return fraction ? `${whole}.${fraction}` : String(whole)
}

function topicAddress(topic: string): string | null {
  if (!WORD.test(topic)) return null
  return `0x${topic.slice(-40)}`.toLowerCase()
}

function logIndex(value: string | undefined, fallback: number): number {
  if (!value || !HEX_QUANTITY.test(value)) return fallback
  const parsed = Number.parseInt(value.slice(2), 16)
  return Number.isSafeInteger(parsed) ? parsed : fallback
}

export function extractOfficialUsdcTransfers(
  receipt: BaseReceipt,
  tokenAddress = BASE_USDC_ADDRESS,
): UsdcTransfer[] {
  const officialToken = tokenAddress.toLowerCase()
  const transfers: UsdcTransfer[] = []
  for (const [index, log] of (receipt.logs || []).entries()) {
    if (String(log.address || '').toLowerCase() !== officialToken) continue
    const topics = log.topics || []
    if (topics[0]?.toLowerCase() !== ERC20_TRANSFER_TOPIC || topics.length < 3) continue
    if (!log.data || !WORD.test(log.data)) continue
    const sender = topicAddress(topics[1] || '')
    const recipient = topicAddress(topics[2] || '')
    if (!sender || !recipient) continue
    const amountMicros = BigInt(log.data)
    transfers.push({
      sender,
      recipient,
      amountMicros,
      amount: formatUsdcMicros(amountMicros),
      logIndex: logIndex(log.logIndex, index),
    })
  }
  return transfers.sort((a, b) => a.logIndex - b.logIndex)
}

export function matchExpectedTransfer(
  transfers: UsdcTransfer[],
  expected: ExpectedTransfer,
): MatchResult {
  if (!expected.recipient && expected.amountMicros === undefined) {
    return { state: 'not_requested', matches: [] }
  }
  const recipient = expected.recipient?.toLowerCase()
  const matches = transfers.filter((transfer) => (
    (!recipient || transfer.recipient === recipient)
    && (expected.amountMicros === undefined || transfer.amountMicros === expected.amountMicros)
  ))
  if (matches.length === 1) return { state: 'matched', matches }
  if (matches.length > 1) return { state: 'ambiguous', matches }
  return { state: 'not_matched', matches: [] }
}
