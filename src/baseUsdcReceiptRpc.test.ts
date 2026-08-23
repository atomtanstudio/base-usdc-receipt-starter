import { describe, expect, it } from 'vitest'
import {
  inspectBaseUsdcReceipt,
  type RpcCall,
} from './baseUsdcReceiptRpc'
import { BASE_USDC_ADDRESS, ERC20_TRANSFER_TOPIC } from './usdcReceiptInspector'

const transactionHash = `0x${'a'.repeat(64)}`
const sender = '0x1111111111111111111111111111111111111111'
const recipient = '0x2222222222222222222222222222222222222222'
const blockHash = `0x${'b'.repeat(64)}`

function topic(address: string): string {
  return `0x${address.slice(2).padStart(64, '0')}`
}

function confirmedRpc(overrides: { canonicalHash?: string; latestBlock?: string } = {}): RpcCall {
  return async (method) => {
    if (method === 'eth_getTransactionReceipt') {
      return {
        transactionHash,
        status: '0x1',
        blockNumber: '0x100',
        blockHash,
        logs: [{
          address: BASE_USDC_ADDRESS,
          topics: [ERC20_TRANSFER_TOPIC, topic(sender), topic(recipient)],
          data: `0x${(29_000_000n).toString(16).padStart(64, '0')}`,
          logIndex: '0x0',
        }],
      }
    }
    if (method === 'eth_blockNumber') return overrides.latestBlock || '0x102'
    if (method === 'eth_getBlockByNumber') {
      return { hash: overrides.canonicalHash || blockHash, timestamp: '0x66c92a00' }
    }
    throw new Error(`Unexpected RPC method: ${method}`)
  }
}

describe('public Base USDC receipt RPC inspection', () => {
  it('returns a canonical confirmed receipt and exact expected match', async () => {
    const result = await inspectBaseUsdcReceipt({
      transactionHash: transactionHash.toUpperCase().replace('0X', '0x'),
      expectedRecipient: recipient,
      expectedAmount: '29.00',
      rpc: confirmedRpc(),
    })

    expect(result.state).toBe('confirmed')
    if (result.state !== 'confirmed') throw new Error('Expected a confirmed result')
    expect(result.canonical).toBe(true)
    expect(result.confirmations).toBe('3')
    expect(result.transfers).toHaveLength(1)
    expect(result.expectedMatch.state).toBe('matched')
  })

  it('distinguishes a pending transaction from a missing transaction', async () => {
    const pendingRpc: RpcCall = async (method) => method === 'eth_getTransactionReceipt' ? null : { hash: transactionHash }
    const missingRpc: RpcCall = async () => null

    await expect(inspectBaseUsdcReceipt({ transactionHash, rpc: pendingRpc })).resolves.toMatchObject({ state: 'pending' })
    await expect(inspectBaseUsdcReceipt({ transactionHash, rpc: missingRpc })).resolves.toMatchObject({ state: 'not_found' })
  })

  it('does not label a block-hash mismatch as canonical', async () => {
    const result = await inspectBaseUsdcReceipt({
      transactionHash,
      rpc: confirmedRpc({ canonicalHash: `0x${'c'.repeat(64)}` }),
    })
    expect(result).toMatchObject({ state: 'confirmed', canonical: false, confirmations: '3' })
  })

  it('reports unavailable confirmations when the latest block is behind the receipt', async () => {
    const result = await inspectBaseUsdcReceipt({
      transactionHash,
      rpc: confirmedRpc({ latestBlock: '0xff' }),
    })
    expect(result).toMatchObject({ state: 'confirmed', confirmations: null })
  })

  it('rejects invalid expectations before calling RPC', async () => {
    let calls = 0
    const rpc: RpcCall = async () => {
      calls += 1
      return null
    }

    await expect(inspectBaseUsdcReceipt({
      transactionHash,
      expectedAmount: '1.0000001',
      rpc,
    })).rejects.toThrow('six decimals')
    expect(calls).toBe(0)
  })
})
