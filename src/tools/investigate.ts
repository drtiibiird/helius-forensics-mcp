import type { HeliusClient } from '../helius/client.js';
import type { InvestigationReport } from '../utils/types.js';
import { calculateRiskScore } from '../utils/risk.js';

export async function investigateWallet(
  client: HeliusClient,
  address: string
): Promise<InvestigationReport> {
  // Fire off parallel requests for speed
  const [identity, fundingSource, balances, transfers, history] = await Promise.all([
    client.getIdentity(address).catch(() => null),
    client.getFundedBy(address).catch(() => null),
    client.getBalances(address).catch(() => ({ nativeBalance: 0, tokens: [] })),
    client.getTransfers(address, 100).catch(() => []),
    client.getHistory(address, 100).catch(() => []),
  ]);

  // Activity summary
  const typeCounts = new Map<string, number>();
  for (const h of history) {
    const type = h.type || 'UNKNOWN';
    typeCounts.set(type, (typeCounts.get(type) || 0) + 1);
  }

  const topTransactionTypes = [...typeCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([type, count]) => ({ type, count }));

  const timestamps = history
    .map(h => h.timestamp)
    .filter((t): t is number => t !== undefined && t !== null)
    .sort((a, b) => a - b);

  const firstActivity = timestamps[0];
  const lastActivity = timestamps[timestamps.length - 1];

  // Risk assessment
  const riskAssessment = calculateRiskScore({
    identity: identity || undefined,
    fundingSource: fundingSource || undefined,
    firstActivity,
    transfers,
  });

  return {
    address,
    identity: identity || undefined,
    fundingSource: fundingSource || undefined,
    balances,
    activitySummary: {
      totalTransactions: history.length,
      firstActivity,
      lastActivity,
      topTransactionTypes,
    },
    riskAssessment,
  };
}

export function formatReport(report: InvestigationReport): string {
  const lines: string[] = [];

  lines.push(`# Wallet Investigation: ${report.address}`);
  lines.push('');

  // Identity
  if (report.identity?.name) {
    lines.push(`## Identity`);
    lines.push(`- **Name:** ${report.identity.name}`);
    if (report.identity.type) lines.push(`- **Type:** ${report.identity.type}`);
    if (report.identity.tags?.length) lines.push(`- **Tags:** ${report.identity.tags.join(', ')}`);
    lines.push('');
  } else {
    lines.push(`## Identity`);
    lines.push(`- No known identity`);
    lines.push('');
  }

  // Funding Source
  lines.push(`## Funding Source`);
  if (report.fundingSource) {
    const label = report.fundingSource.identity?.name || 'Unknown';
    lines.push(`- **Funded by:** ${report.fundingSource.address}`);
    lines.push(`- **Label:** ${label}`);
    if (report.fundingSource.amount) {
      lines.push(`- **Amount:** ${report.fundingSource.amount} SOL`);
    }
    if (report.fundingSource.timestamp) {
      lines.push(`- **Date:** ${new Date(report.fundingSource.timestamp * 1000).toISOString()}`);
    }
  } else {
    lines.push(`- Unable to determine funding source`);
  }
  lines.push('');

  // Balances
  lines.push(`## Current Balances`);
  lines.push(`- **SOL:** ${(report.balances?.nativeBalance || 0) / 1e9} SOL`);
  if (report.balances?.nativeBalanceUsd) {
    lines.push(`- **SOL (USD):** $${report.balances.nativeBalanceUsd.toFixed(2)}`);
  }
  if (report.balances?.tokens?.length) {
    lines.push(`- **Tokens:** ${report.balances.tokens.length}`);
    for (const token of report.balances.tokens.slice(0, 10)) {
      const symbol = token.symbol || token.mint.slice(0, 8) + '...';
      const usd = token.usdValue ? ` ($${token.usdValue.toFixed(2)})` : '';
      lines.push(`  - ${symbol}: ${token.amount / Math.pow(10, token.decimals)}${usd}`);
    }
    if (report.balances.tokens.length > 10) {
      lines.push(`  - ... and ${report.balances.tokens.length - 10} more`);
    }
  }
  if (report.balances?.totalUsdValue) {
    lines.push(`- **Total Portfolio (USD):** $${report.balances.totalUsdValue.toFixed(2)}`);
  }
  lines.push('');

  // Activity
  lines.push(`## Activity Summary`);
  lines.push(`- **Total Transactions:** ${report.activitySummary.totalTransactions}`);
  if (report.activitySummary.firstActivity) {
    lines.push(`- **First Activity:** ${new Date(report.activitySummary.firstActivity * 1000).toISOString()}`);
  }
  if (report.activitySummary.lastActivity) {
    lines.push(`- **Last Activity:** ${new Date(report.activitySummary.lastActivity * 1000).toISOString()}`);
  }
  if (report.activitySummary.topTransactionTypes.length) {
    lines.push(`- **Top Transaction Types:**`);
    for (const { type, count } of report.activitySummary.topTransactionTypes) {
      lines.push(`  - ${type}: ${count}`);
    }
  }
  lines.push('');

  // Risk
  lines.push(`## Risk Assessment`);
  const riskEmoji = {
    low: '🟢',
    medium: '🟡',
    high: '🟠',
    critical: '🔴',
  };
  lines.push(`- **Score:** ${report.riskAssessment.score}/100 ${riskEmoji[report.riskAssessment.level]} ${report.riskAssessment.level.toUpperCase()}`);
  lines.push(`- **Factors:**`);
  for (const factor of report.riskAssessment.factors) {
    lines.push(`  - ${factor.name} (${factor.score}/100): ${factor.detail}`);
  }

  return lines.join('\n');
}
