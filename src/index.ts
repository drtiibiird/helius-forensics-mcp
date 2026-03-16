#!/usr/bin/env node

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { HeliusClient } from './helius/client.js';
import { investigateWallet, formatReport } from './tools/investigate.js';
import { traceFunding, formatFundingTree } from './tools/trace-funding.js';
import { identifyWallets, formatIdentities } from './tools/identify.js';
import { walletRiskScore, formatRiskScore } from './tools/risk-score.js';
import { traceOutflows, formatOutflows } from './tools/trace-outflows.js';
import { compareWallets, formatComparison } from './tools/compare.js';

const apiKey = process.env.HELIUS_API_KEY;
if (!apiKey) {
  console.error('Error: HELIUS_API_KEY environment variable is required.');
  console.error('Get a free key at https://dashboard.helius.dev');
  process.exit(1);
}

const client = new HeliusClient(apiKey);

const server = new McpServer({
  name: 'helius-forensics-mcp',
  version: '0.1.0',
});

// Tool 1: investigate_wallet
server.tool(
  'investigate_wallet',
  'Comprehensive forensics investigation of a Solana wallet. Returns identity, funding source, balances, activity summary, and risk assessment.',
  {
    address: z.string().describe('Solana wallet address to investigate'),
  },
  async ({ address }) => {
    try {
      const report = await investigateWallet(client, address);
      return {
        content: [
          {
            type: 'text' as const,
            text: formatReport(report),
          },
        ],
      };
    } catch (error: any) {
      return {
        content: [{ type: 'text' as const, text: `Error investigating wallet: ${error.message}` }],
        isError: true,
      };
    }
  }
);

// Tool 2: trace_funding
server.tool(
  'trace_funding',
  'Recursively trace the funding source of a Solana wallet. Follows the money upstream through multiple hops to find the original source (exchange, mixer, bridge, etc.).',
  {
    address: z.string().describe('Solana wallet address to trace'),
    depth: z.number().min(1).max(10).default(3).describe('Maximum depth to trace (default: 3, max: 10)'),
  },
  async ({ address, depth }) => {
    try {
      const tree = await traceFunding(client, address, depth);
      const formatted = formatFundingTree(tree);
      return {
        content: [
          {
            type: 'text' as const,
            text: `# Funding Trace: ${address}\n\n\`\`\`\n${formatted}\n\`\`\`\n`,
          },
        ],
      };
    } catch (error: any) {
      return {
        content: [{ type: 'text' as const, text: `Error tracing funding: ${error.message}` }],
        isError: true,
      };
    }
  }
);

// Tool 3: identify_wallets
server.tool(
  'identify_wallets',
  'Batch identify Solana wallets. Look up known labels (exchanges, protocols, institutions) for up to 100 addresses at once.',
  {
    addresses: z.array(z.string()).min(1).max(100).describe('Array of Solana wallet addresses to identify'),
  },
  async ({ addresses }) => {
    try {
      const identities = await identifyWallets(client, addresses);
      return {
        content: [
          {
            type: 'text' as const,
            text: formatIdentities(addresses, identities),
          },
        ],
      };
    } catch (error: any) {
      return {
        content: [{ type: 'text' as const, text: `Error identifying wallets: ${error.message}` }],
        isError: true,
      };
    }
  }
);

// Tool 4: wallet_risk_score
server.tool(
  'wallet_risk_score',
  'Calculate a composite risk score (0-100) for a Solana wallet based on funding source, wallet age, transfer patterns, and counterparty analysis.',
  {
    address: z.string().describe('Solana wallet address to score'),
  },
  async ({ address }) => {
    try {
      const risk = await walletRiskScore(client, address);
      return {
        content: [
          {
            type: 'text' as const,
            text: formatRiskScore(address, risk),
          },
        ],
      };
    } catch (error: any) {
      return {
        content: [{ type: 'text' as const, text: `Error scoring wallet: ${error.message}` }],
        isError: true,
      };
    }
  }
);

// Tool 5: trace_outflows
server.tool(
  'trace_outflows',
  'Follow the money downstream from a Solana wallet. Maps where funds went, showing top destinations by volume with identity labels.',
  {
    address: z.string().describe('Solana wallet address to trace outflows from'),
    limit: z.number().min(1).max(50).default(20).describe('Maximum number of destinations to return (default: 20)'),
  },
  async ({ address, limit }) => {
    try {
      const outflows = await traceOutflows(client, address, limit);
      return {
        content: [
          {
            type: 'text' as const,
            text: formatOutflows(address, outflows),
          },
        ],
      };
    } catch (error: any) {
      return {
        content: [{ type: 'text' as const, text: `Error tracing outflows: ${error.message}` }],
        isError: true,
      };
    }
  }
);

// Tool 6: compare_wallets
server.tool(
  'compare_wallets',
  'Compare 2-5 Solana wallets to find connections. Analyzes shared counterparties, overlapping tokens, timing correlation, and estimates if wallets belong to the same owner.',
  {
    addresses: z.array(z.string()).min(2).max(5).describe('Array of 2-5 Solana wallet addresses to compare'),
  },
  async ({ addresses }) => {
    try {
      const comparison = await compareWallets(client, addresses);
      return {
        content: [
          {
            type: 'text' as const,
            text: formatComparison(comparison),
          },
        ],
      };
    } catch (error: any) {
      return {
        content: [{ type: 'text' as const, text: `Error comparing wallets: ${error.message}` }],
        isError: true,
      };
    }
  }
);

// Start server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
