import type { RiskAssessment, RiskFactor, WalletIdentity, FundingSource, Transfer } from './types.js';

const MIXER_KEYWORDS = ['tornado', 'mixer', 'tumbler', 'blender', 'wasabi', 'privacy'];
const HIGH_RISK_KEYWORDS = ['exploit', 'hack', 'scam', 'phish', 'drain', 'malicious'];
const LOW_RISK_KEYWORDS = ['exchange', 'coinbase', 'binance', 'kraken', 'ftx', 'gemini', 'okx', 'bybit'];

function scoreFundingSource(funding?: FundingSource): RiskFactor {
  if (!funding) {
    return { name: 'funding_source', score: 40, detail: 'Unable to determine funding source' };
  }

  const label = (funding.identity?.name || '').toLowerCase();
  const tags = (funding.identity?.tags || []).map(t => t.toLowerCase());
  const allText = [label, ...tags].join(' ');

  if (MIXER_KEYWORDS.some(k => allText.includes(k))) {
    return { name: 'funding_source', score: 90, detail: `Funded by mixer/privacy service: ${funding.identity?.name || funding.address}` };
  }

  if (HIGH_RISK_KEYWORDS.some(k => allText.includes(k))) {
    return { name: 'funding_source', score: 85, detail: `Funded by flagged entity: ${funding.identity?.name || funding.address}` };
  }

  if (LOW_RISK_KEYWORDS.some(k => allText.includes(k))) {
    return { name: 'funding_source', score: 10, detail: `Funded by known exchange: ${funding.identity?.name || funding.address}` };
  }

  if (funding.identity?.name) {
    return { name: 'funding_source', score: 20, detail: `Funded by identified entity: ${funding.identity.name}` };
  }

  return { name: 'funding_source', score: 50, detail: `Funded by unknown wallet: ${funding.address}` };
}

function scoreWalletAge(firstActivity?: number): RiskFactor {
  if (!firstActivity) {
    return { name: 'wallet_age', score: 30, detail: 'Unable to determine wallet age' };
  }

  const ageMs = Date.now() - firstActivity * 1000;
  const ageDays = ageMs / (1000 * 60 * 60 * 24);

  if (ageDays < 1) {
    return { name: 'wallet_age', score: 80, detail: `Wallet is less than 1 day old` };
  }
  if (ageDays < 7) {
    return { name: 'wallet_age', score: 60, detail: `Wallet is ${Math.floor(ageDays)} days old` };
  }
  if (ageDays < 30) {
    return { name: 'wallet_age', score: 40, detail: `Wallet is ${Math.floor(ageDays)} days old` };
  }
  if (ageDays < 180) {
    return { name: 'wallet_age', score: 20, detail: `Wallet is ${Math.floor(ageDays)} days old` };
  }

  return { name: 'wallet_age', score: 5, detail: `Wallet is ${Math.floor(ageDays)} days old` };
}

function scoreTransferPatterns(transfers: Transfer[]): RiskFactor {
  if (transfers.length === 0) {
    return { name: 'transfer_patterns', score: 10, detail: 'No transfer activity' };
  }

  // Check for rapid in/out patterns (wash trading / laundering indicator)
  const sorted = [...transfers].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
  let rapidCycles = 0;

  for (let i = 0; i < sorted.length - 1; i++) {
    const curr = sorted[i];
    const next = sorted[i + 1];
    if (!curr.timestamp || !next.timestamp) continue;

    const timeDiff = next.timestamp - curr.timestamp;
    // Funds in then out within 5 minutes
    if (timeDiff < 300 && curr.to !== next.to) {
      rapidCycles++;
    }
  }

  const rapidRatio = rapidCycles / transfers.length;

  if (rapidRatio > 0.5) {
    return { name: 'transfer_patterns', score: 80, detail: `High rapid in/out activity: ${rapidCycles} cycles detected` };
  }
  if (rapidRatio > 0.2) {
    return { name: 'transfer_patterns', score: 50, detail: `Moderate rapid transfer activity: ${rapidCycles} cycles detected` };
  }

  // Check unique counterparties vs transaction count
  const counterparties = new Set<string>();
  for (const t of transfers) {
    counterparties.add(t.from);
    counterparties.add(t.to);
  }

  if (counterparties.size > transfers.length * 0.8) {
    return { name: 'transfer_patterns', score: 40, detail: `High counterparty diversity: ${counterparties.size} unique addresses` };
  }

  return { name: 'transfer_patterns', score: 15, detail: `Normal transfer patterns: ${transfers.length} transfers, ${counterparties.size} counterparties` };
}

function scoreIdentity(identity?: WalletIdentity): RiskFactor {
  if (!identity?.name) {
    return { name: 'identity', score: 30, detail: 'Wallet has no known identity' };
  }

  const label = identity.name.toLowerCase();
  const tags = (identity.tags || []).map(t => t.toLowerCase());
  const allText = [label, ...tags].join(' ');

  if (HIGH_RISK_KEYWORDS.some(k => allText.includes(k))) {
    return { name: 'identity', score: 90, detail: `Wallet flagged as: ${identity.name}` };
  }

  if (LOW_RISK_KEYWORDS.some(k => allText.includes(k))) {
    return { name: 'identity', score: 5, detail: `Known exchange wallet: ${identity.name}` };
  }

  return { name: 'identity', score: 10, detail: `Identified as: ${identity.name}` };
}

export function calculateRiskScore(params: {
  identity?: WalletIdentity;
  fundingSource?: FundingSource;
  firstActivity?: number;
  transfers: Transfer[];
}): RiskAssessment {
  const factors: RiskFactor[] = [
    scoreIdentity(params.identity),
    scoreFundingSource(params.fundingSource),
    scoreWalletAge(params.firstActivity),
    scoreTransferPatterns(params.transfers),
  ];

  // Weighted average — funding source matters most
  const weights = {
    identity: 0.15,
    funding_source: 0.40,
    wallet_age: 0.15,
    transfer_patterns: 0.30,
  };

  let weightedSum = 0;
  let totalWeight = 0;

  for (const factor of factors) {
    const weight = weights[factor.name as keyof typeof weights] || 0.25;
    weightedSum += factor.score * weight;
    totalWeight += weight;
  }

  const score = Math.round(weightedSum / totalWeight);

  let level: RiskAssessment['level'];
  if (score >= 75) level = 'critical';
  else if (score >= 50) level = 'high';
  else if (score >= 25) level = 'medium';
  else level = 'low';

  return { score, level, factors };
}
