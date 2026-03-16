import type { HeliusClient } from '../helius/client.js';
import type { WalletIdentity } from '../utils/types.js';

export interface OutflowDestination {
  address: string;
  identity?: WalletIdentity;
  totalAmount: number;
  transactionCount: number;
  lastTransfer?: number;
  tokens: string[];
}

export async function traceOutflows(
  client: HeliusClient,
  address: string,
  limit: number = 20
): Promise<OutflowDestination[]> {
  // Get transfer history
  const transfers = await client.getTransfers(address, 200);

  // Aggregate outflows by destination
  const outflowMap = new Map<string, {
    totalAmount: number;
    txCount: number;
    lastTransfer?: number;
    tokens: Set<string>;
  }>();

  for (const transfer of transfers) {
    // Only outflows (from this wallet)
    if (transfer.from !== address) continue;

    const dest = transfer.to;
    if (!dest || dest === address) continue;

    const existing = outflowMap.get(dest) || {
      totalAmount: 0,
      txCount: 0,
      tokens: new Set<string>(),
    };

    existing.totalAmount += transfer.amount || 0;
    existing.txCount++;
    if (transfer.timestamp) {
      existing.lastTransfer = Math.max(existing.lastTransfer || 0, transfer.timestamp);
    }
    if (transfer.symbol) existing.tokens.add(transfer.symbol);
    if (transfer.mint) existing.tokens.add(transfer.mint);

    outflowMap.set(dest, existing);
  }

  // Sort by total amount descending
  const sorted = [...outflowMap.entries()]
    .sort((a, b) => b[1].totalAmount - a[1].totalAmount)
    .slice(0, limit);

  // Batch identify destinations
  const destAddresses = sorted.map(([addr]) => addr);
  const identities = await client.getBatchIdentity(destAddresses).catch(() => new Map());

  return sorted.map(([addr, data]) => ({
    address: addr,
    identity: identities.get(addr),
    totalAmount: data.totalAmount,
    transactionCount: data.txCount,
    lastTransfer: data.lastTransfer,
    tokens: [...data.tokens],
  }));
}

export function formatOutflows(address: string, outflows: OutflowDestination[]): string {
  const lines: string[] = [];

  lines.push(`# Outflow Analysis: ${address}`);
  lines.push('');
  lines.push(`**Top ${outflows.length} destinations by volume:**`);
  lines.push('');

  for (let i = 0; i < outflows.length; i++) {
    const dest = outflows[i];
    const label = dest.identity?.name || 'Unknown';
    const shortAddr = dest.address.length > 12
      ? `${dest.address.slice(0, 6)}...${dest.address.slice(-4)}`
      : dest.address;

    lines.push(`### ${i + 1}. ${shortAddr} — ${label}`);
    lines.push(`- **Total sent:** ${dest.totalAmount}`);
    lines.push(`- **Transactions:** ${dest.transactionCount}`);
    if (dest.lastTransfer) {
      lines.push(`- **Last transfer:** ${new Date(dest.lastTransfer * 1000).toISOString().split('T')[0]}`);
    }
    if (dest.tokens.length) {
      lines.push(`- **Tokens:** ${dest.tokens.slice(0, 5).join(', ')}`);
    }
    lines.push('');
  }

  if (outflows.length === 0) {
    lines.push('No outflows found for this wallet.');
  }

  return lines.join('\n');
}
