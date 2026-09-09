# Base USDC Receipt Verifier Starter

An MIT-licensed, dependency-free TypeScript starter for inspecting one Base mainnet transaction receipt and extracting transfers emitted by Circle's official USDC contract.

This is the reusable verification layer behind Xorvio's free [browser receipt inspector](https://xorvio.com/tools/verify-base-usdc-payment). It connects no wallet, signs nothing, sends no transaction, and stores no data.

## What it checks

- A complete Base transaction hash.
- Successful or reverted receipt status.
- Canonical block-hash agreement.
- Current confirmation count.
- `Transfer` logs from official Base USDC at `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`.
- Token-level sender, recipient, and exact six-decimal amount.
- An optional expected recipient and amount, including ambiguous duplicate matches.

## Run the checks

```sh
npm ci
npm run check
```

## Use the inspector

```ts
import { inspectBaseUsdcReceipt } from './src/baseUsdcReceiptRpc'

const result = await inspectBaseUsdcReceipt({
  transactionHash: '0x…',
  expectedRecipient: '0x…',
  expectedAmount: '29.00',
})

if (result.state === 'confirmed') {
  console.log(result.canonical, result.confirmations, result.expectedMatch)
}
```

By default the helper calls Base's public RPC. That endpoint is rate-limited and intended for development or manual inspection. Supply a custom `rpc` function or `rpcUrl` for controlled infrastructure.

## Choose the layer

- **Public receipt inspection:** use this starter or the [free browser receipt inspector](https://xorvio.com/tools/verify-base-usdc-payment).
- **Verified one-product fulfillment:** preview the [Xorvio Direct checkout](https://xorvio.com/#checkout) at 29 USDC when you need authenticated buyer intent, replay protection, an order ledger, and bounded delivery around that receipt check.

The starter intentionally stops before order state and fulfillment; a successful public receipt lookup is not itself proof of a current order.

## What this starter deliberately omits

A public receipt does not prove which current order it belongs to. Production fulfillment still needs authenticated buyer intent, an expected payer/recipient/amount and time window, a confirmation policy, replay protection, an order ledger, and bounded delivery.

Those application layers are outside this starter. The [Xorvio Direct checkout preview](https://xorvio.com/#checkout) packages them for one Cloudflare Worker and D1 storefront.

## Primary references

- [Circle USDC contract addresses](https://developers.circle.com/stablecoins/usdc-contract-addresses)
- [Base network and public RPC](https://docs.base.org/base-chain/quickstart/connecting-to-base)

Do not paste or store seed phrases, private keys, or wallet passwords. Receipt verification needs only public blockchain data.
