import { describe, expect, it } from 'vitest'
import {
  BASE_USDC_ADDRESS,
  ERC20_TRANSFER_TOPIC,
  extractOfficialUsdcTransfers,
  formatUsdcMicros,
  matchExpectedTransfer,
  normalizeAddress,
  normalizeTransactionHash,
  parseUsdcAmount,
  type BaseReceipt,
} from './usdcReceiptInspector'

const sender = '0x1111111111111111111111111111111111111111'
const recipient = '0x2222222222222222222222222222222222222222'

function topic(address: string): string {
  return `0x${address.slice(2).padStart(64, '0')}`
}

function receiptWith(amountMicros: bigint, overrides: Record<string, unknown> = {}): BaseReceipt {
  return {
    status: '0x1',
    blockNumber: '0x100',
    blockHash: `0x${'a'.repeat(64)}`,
    logs: [{
      address: BASE_USDC_ADDRESS,
      topics: [ERC20_TRANSFER_TOPIC, topic(sender), topic(recipient)],
      data: `0x${amountMicros.toString(16).padStart(64, '0')}`,
      logIndex: '0x2',
      ...overrides,
    }],
  }
}

describe('Base USDC receipt inspector', () => {
  it('normalizes a valid transaction hash and rejects malformed values', () => {
    expect(normalizeTransactionHash(`0x${'A'.repeat(64)}`)).toBe(`0x${'a'.repeat(64)}`)
    expect(normalizeTransactionHash('0x1234')).toBeNull()
  })

  it('normalizes EVM addresses without accepting partial addresses', () => {
    expect(normalizeAddress(recipient.toUpperCase().replace('0X', '0x'))).toBe(recipient)
    expect(normalizeAddress(recipient.slice(0, -1))).toBeNull()
  })

  it('parses USDC amounts with no more than six decimal places', () => {
    expect(parseUsdcAmount('29')).toBe(29_000_000n)
    expect(parseUsdcAmount('0.000001')).toBe(1n)
    expect(parseUsdcAmount('1.0000000')).toBeNull()
    expect(parseUsdcAmount('-1')).toBeNull()
  })

  it('formats six-decimal USDC values without floating-point rounding', () => {
    expect(formatUsdcMicros(29_120_000n)).toBe('29.12')
    expect(formatUsdcMicros(1n)).toBe('0.000001')
  })

  it('extracts the canonical token transfer sender, recipient, and amount', () => {
    expect(extractOfficialUsdcTransfers(receiptWith(29_000_000n))).toEqual([{
      sender,
      recipient,
      amountMicros: 29_000_000n,
      amount: '29',
      logIndex: 2,
    }])
  })

  it('ignores a lookalike token contract and malformed transfer data', () => {
    const lookalike = receiptWith(29_000_000n, { address: '0x3333333333333333333333333333333333333333' })
    const malformed = receiptWith(29_000_000n, { data: '0x01' })
    expect(extractOfficialUsdcTransfers(lookalike)).toEqual([])
    expect(extractOfficialUsdcTransfers(malformed)).toEqual([])
  })

  it('matches one exact expected recipient and amount', () => {
    const transfers = extractOfficialUsdcTransfers(receiptWith(29_000_000n))
    expect(matchExpectedTransfer(transfers, { recipient, amountMicros: 29_000_000n }).state).toBe('matched')
    expect(matchExpectedTransfer(transfers, { recipient, amountMicros: 30_000_000n }).state).toBe('not_matched')
  })

  it('labels duplicate matching transfers as ambiguous', () => {
    const first = extractOfficialUsdcTransfers(receiptWith(29_000_000n))[0]
    expect(matchExpectedTransfer([first, { ...first, logIndex: 3 }], {
      recipient,
      amountMicros: 29_000_000n,
    }).state).toBe('ambiguous')
  })
})
