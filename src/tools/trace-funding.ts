import type { HeliusClient } from '../helius/client.js';
import type { FundingNode } from '../utils/types.js';

export async function traceFunding(
  client: HeliusClient,
  address: string,
  maxDepth: number = 3
): Promise<FundingNode> {
  const visited = new Set<string>();
  return traceRecursive(client, address, maxDepth, 0, visited);
}

async function traceRecursive(
  client: HeliusClient,
  address: string,
  maxDepth: number,
  currentDepth: number,
  visited: Set<string>
): Promise<FundingNode> {
  visited.add(address);

  // Get identity for this node
  let label: string | undefined;
  let type: string | undefined;

  try {
    const identity = await client.getIdentity(address);
    if (identity) {
      label = identity.name;
      type = identity.type;
    }
  } catch {
    // Continue without identity
  }

  const node: FundingNode = {
    address,
    label,
    type,
    children: [],
  };

  // Stop recursion conditions
  if (currentDepth >= maxDepth) return node;
  if (label) return node; // Known entity = terminal node (we found the source)

  // Get funding source
  try {
    const funding = await client.getFundedBy(address);

    if (funding && !visited.has(funding.address)) {
      node.amount = funding.amount;
      node.timestamp = funding.timestamp;

      const child = await traceRecursive(
        client,
        funding.address,
        maxDepth,
        currentDepth + 1,
        visited
      );

      node.children.push(child);
    }
  } catch {
    // Dead end
  }

  return node;
}

export function formatFundingTree(node: FundingNode, indent = 0): string {
  const lines: string[] = [];
  const prefix = indent === 0 ? '' : '  '.repeat(indent) + '← ';

  let description = `${prefix}${truncateAddress(node.address)}`;

  if (node.label) {
    description += ` (${node.label})`;
  }

  if (node.type) {
    description += ` [${node.type}]`;
  }

  if (node.amount) {
    description += ` — ${node.amount} SOL`;
  }

  if (node.timestamp) {
    const date = new Date(node.timestamp * 1000).toISOString().split('T')[0];
    description += ` @ ${date}`;
  }

  lines.push(description);

  for (const child of node.children) {
    lines.push(formatFundingTree(child, indent + 1));
  }

  if (node.children.length === 0 && indent < 3 && !node.label) {
    lines.push('  '.repeat(indent + 1) + '← [trail ends — unknown source]');
  }

  return lines.join('\n');
}

function truncateAddress(address: string): string {
  if (address.length <= 12) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}
