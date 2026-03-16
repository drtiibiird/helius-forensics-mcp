import type { HeliusClient } from '../helius/client.js';
import type { WalletIdentity } from '../utils/types.js';

export async function identifyWallets(
  client: HeliusClient,
  addresses: string[]
): Promise<Map<string, WalletIdentity>> {
  // Deduplicate
  const unique = [...new Set(addresses)];

  if (unique.length === 0) {
    return new Map();
  }

  // Use batch endpoint for efficiency
  if (unique.length > 1) {
    return client.getBatchIdentity(unique);
  }

  // Single address — use direct endpoint
  const result = new Map<string, WalletIdentity>();
  const identity = await client.getIdentity(unique[0]);
  if (identity) {
    result.set(unique[0], identity);
  }
  return result;
}

export function formatIdentities(
  addresses: string[],
  identities: Map<string, WalletIdentity>
): string {
  const lines: string[] = [];

  lines.push(`# Wallet Identities (${addresses.length} addresses)`);
  lines.push('');

  let identified = 0;
  let unidentified = 0;

  for (const addr of addresses) {
    const identity = identities.get(addr);
    if (identity?.name) {
      identified++;
      const tags = identity.tags?.length ? ` [${identity.tags.join(', ')}]` : '';
      const type = identity.type ? ` (${identity.type})` : '';
      lines.push(`- ✅ \`${truncateAddress(addr)}\` → **${identity.name}**${type}${tags}`);
    } else {
      unidentified++;
      lines.push(`- ❓ \`${truncateAddress(addr)}\` → Unknown`);
    }
  }

  lines.push('');
  lines.push(`**Summary:** ${identified} identified, ${unidentified} unknown out of ${addresses.length} addresses`);

  return lines.join('\n');
}

function truncateAddress(address: string): string {
  if (address.length <= 12) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}
