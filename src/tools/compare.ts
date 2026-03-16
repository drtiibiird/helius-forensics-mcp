import type { HeliusClient } from '../helius/client.js';
import type { WalletComparison } from '../utils/types.js';

export async function compareWallets(
  client: HeliusClient,
  addresses: string[]
): Promise<WalletComparison> {
  if (addresses.length < 2 || addresses.length > 5) {
    throw new Error('compare_wallets requires 2-5 addresses');
  }

  // Fetch transfers and balances for all wallets in parallel
  const walletData = await Promise.all(
    addresses.map(async (addr) => {
      const [transfers, balances] = await Promise.all([
        client.getTransfers(addr, 200).catch(() => []),
        client.getBalances(addr).catch(() => ({ nativeBalance: 0, tokens: [] })),
      ]);
      return { address: addr, transfers, balances };
    })
  );

  // Find shared counterparties
  const counterpartySets = walletData.map((w) => {
    const counterparties = new Set<string>();
    for (const t of w.transfers) {
      if (t.from && t.from !== w.address) counterparties.add(t.from);
      if (t.to && t.to !== w.address) counterparties.add(t.to);
    }
    // Remove the other wallets being compared
    for (const addr of addresses) counterparties.delete(addr);
    return counterparties;
  });

  const sharedCounterparties: string[] = [];
  if (counterpartySets.length >= 2) {
    const first = counterpartySets[0];
    for (const addr of first) {
      if (counterpartySets.every(set => set.has(addr))) {
        sharedCounterparties.push(addr);
      }
    }
  }

  // Find shared tokens
  const tokenSets = walletData.map((w) => {
    const tokens = new Set<string>();
    for (const t of w.balances.tokens) {
      if (t.symbol) tokens.add(t.symbol);
      else if (t.mint) tokens.add(t.mint);
    }
    return tokens;
  });

  const sharedTokens: string[] = [];
  if (tokenSets.length >= 2) {
    const first = tokenSets[0];
    for (const token of first) {
      if (tokenSets.every(set => set.has(token))) {
        sharedTokens.push(token);
      }
    }
  }

  // Timing correlation — do wallets transact around the same times?
  const timingCorrelation = calculateTimingCorrelation(walletData);

  // Heuristic: likely same owner?
  const sameOwnerSignals = [
    sharedCounterparties.length >= 3 ? 0.3 : sharedCounterparties.length >= 1 ? 0.15 : 0,
    sharedTokens.length >= 3 ? 0.2 : sharedTokens.length >= 1 ? 0.1 : 0,
    timingCorrelation > 0.7 ? 0.3 : timingCorrelation > 0.4 ? 0.15 : 0,
  ];

  const confidence = Math.min(sameOwnerSignals.reduce((a, b) => a + b, 0), 1);
  const likelySameOwner = confidence >= 0.5;

  return {
    wallets: addresses,
    sharedCounterparties: sharedCounterparties.slice(0, 20),
    sharedTokens,
    timingCorrelation,
    likelySameOwner,
    confidence,
  };
}

function calculateTimingCorrelation(
  walletData: Array<{ transfers: Array<{ timestamp?: number }> }>
): number {
  if (walletData.length < 2) return 0;

  // Get hourly activity buckets for each wallet
  const hourBuckets = walletData.map((w) => {
    const buckets = new Set<number>();
    for (const t of w.transfers) {
      if (t.timestamp) {
        // Round to nearest hour
        const hour = Math.floor(t.timestamp / 3600);
        buckets.add(hour);
      }
    }
    return buckets;
  });

  // Calculate Jaccard similarity between all pairs
  let totalSimilarity = 0;
  let pairs = 0;

  for (let i = 0; i < hourBuckets.length; i++) {
    for (let j = i + 1; j < hourBuckets.length; j++) {
      const a = hourBuckets[i];
      const b = hourBuckets[j];

      if (a.size === 0 || b.size === 0) continue;

      let intersection = 0;
      for (const hour of a) {
        if (b.has(hour)) intersection++;
      }

      const union = new Set([...a, ...b]).size;
      if (union > 0) {
        totalSimilarity += intersection / union;
        pairs++;
      }
    }
  }

  return pairs > 0 ? totalSimilarity / pairs : 0;
}

export function formatComparison(comparison: WalletComparison): string {
  const lines: string[] = [];

  lines.push(`# Wallet Comparison`);
  lines.push('');
  lines.push(`**Wallets analyzed:** ${comparison.wallets.length}`);
  for (const addr of comparison.wallets) {
    const short = addr.length > 12 ? `${addr.slice(0, 6)}...${addr.slice(-4)}` : addr;
    lines.push(`- \`${short}\``);
  }
  lines.push('');

  // Same owner assessment
  const emoji = comparison.likelySameOwner ? '⚠️' : '✅';
  lines.push(`## ${emoji} Same Owner Assessment`);
  lines.push(`- **Likely same owner:** ${comparison.likelySameOwner ? 'YES' : 'NO'}`);
  lines.push(`- **Confidence:** ${(comparison.confidence * 100).toFixed(0)}%`);
  lines.push('');

  // Shared counterparties
  lines.push(`## Shared Counterparties (${comparison.sharedCounterparties.length})`);
  if (comparison.sharedCounterparties.length > 0) {
    for (const addr of comparison.sharedCounterparties.slice(0, 10)) {
      const short = addr.length > 12 ? `${addr.slice(0, 6)}...${addr.slice(-4)}` : addr;
      lines.push(`- \`${short}\``);
    }
    if (comparison.sharedCounterparties.length > 10) {
      lines.push(`- ... and ${comparison.sharedCounterparties.length - 10} more`);
    }
  } else {
    lines.push(`- None found`);
  }
  lines.push('');

  // Shared tokens
  lines.push(`## Shared Tokens (${comparison.sharedTokens.length})`);
  if (comparison.sharedTokens.length > 0) {
    lines.push(`- ${comparison.sharedTokens.join(', ')}`);
  } else {
    lines.push(`- None found`);
  }
  lines.push('');

  // Timing
  lines.push(`## Timing Correlation`);
  const corrPercent = (comparison.timingCorrelation * 100).toFixed(0);
  lines.push(`- **Correlation:** ${corrPercent}%`);
  if (comparison.timingCorrelation > 0.7) {
    lines.push(`- ⚠️ High timing overlap — wallets are active at similar times`);
  } else if (comparison.timingCorrelation > 0.4) {
    lines.push(`- Moderate timing overlap`);
  } else {
    lines.push(`- Low timing overlap — different activity patterns`);
  }

  return lines.join('\n');
}
