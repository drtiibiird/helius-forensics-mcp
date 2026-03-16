import type { HeliusClient } from '../helius/client.js';
import type { RiskAssessment } from '../utils/types.js';
import { calculateRiskScore } from '../utils/risk.js';

export async function walletRiskScore(
  client: HeliusClient,
  address: string
): Promise<RiskAssessment> {
  const [identity, fundingSource, transfers, history] = await Promise.all([
    client.getIdentity(address).catch(() => null),
    client.getFundedBy(address).catch(() => null),
    client.getTransfers(address, 100).catch(() => []),
    client.getHistory(address, 50).catch(() => []),
  ]);

  const timestamps = history
    .map(h => h.timestamp)
    .filter((t): t is number => t !== undefined && t !== null)
    .sort((a, b) => a - b);

  return calculateRiskScore({
    identity: identity || undefined,
    fundingSource: fundingSource || undefined,
    firstActivity: timestamps[0],
    transfers,
  });
}

export function formatRiskScore(address: string, risk: RiskAssessment): string {
  const lines: string[] = [];

  const emoji = {
    low: '🟢',
    medium: '🟡',
    high: '🟠',
    critical: '🔴',
  };

  lines.push(`# Risk Score: ${address}`);
  lines.push('');
  lines.push(`## ${emoji[risk.level]} ${risk.score}/100 — ${risk.level.toUpperCase()}`);
  lines.push('');
  lines.push(`### Risk Factors`);
  lines.push('');

  for (const factor of risk.factors) {
    const barLength = Math.round(factor.score / 5);
    const bar = '█'.repeat(barLength) + '░'.repeat(20 - barLength);
    lines.push(`**${factor.name}** (${factor.score}/100)`);
    lines.push(`\`${bar}\``);
    lines.push(`${factor.detail}`);
    lines.push('');
  }

  return lines.join('\n');
}
