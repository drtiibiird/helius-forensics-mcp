// Helius API response types

export interface WalletIdentity {
  address: string;
  name?: string;
  type?: string;
  description?: string;
  tags?: string[];
}

export interface FundingSource {
  address: string;
  amount?: number;
  timestamp?: number;
  identity?: WalletIdentity;
}

export interface TokenBalance {
  mint: string;
  symbol?: string;
  name?: string;
  amount: number;
  decimals: number;
  usdValue?: number;
}

export interface WalletBalances {
  nativeBalance: number;
  nativeBalanceUsd?: number;
  tokens: TokenBalance[];
  totalUsdValue?: number;
}

export interface Transfer {
  signature: string;
  timestamp?: number;
  from: string;
  to: string;
  amount: number;
  mint?: string;
  symbol?: string;
  type: string;
}

export interface EnhancedTransaction {
  signature: string;
  description: string;
  type: string;
  source: string;
  fee: number;
  feePayer: string;
  timestamp: number;
  nativeTransfers?: Array<{
    fromUserAccount: string;
    toUserAccount: string;
    amount: number;
  }>;
  tokenTransfers?: Array<{
    fromUserAccount: string;
    toUserAccount: string;
    fromTokenAccount: string;
    toTokenAccount: string;
    tokenAmount: number;
    mint: string;
    tokenStandard: string;
  }>;
  accountData?: Array<{
    account: string;
    nativeBalanceChange: number;
    tokenBalanceChanges: Array<{
      userAccount: string;
      tokenAccount: string;
      rawTokenAmount: {
        tokenAmount: string;
        decimals: number;
      };
      mint: string;
    }>;
  }>;
}

export interface HistoryEntry {
  signature: string;
  timestamp?: number;
  type?: string;
  description?: string;
  balanceChanges?: Array<{
    account: string;
    amount: number;
    mint?: string;
  }>;
}

// Forensics output types

export interface FundingNode {
  address: string;
  label?: string;
  type?: string;
  amount?: number;
  timestamp?: number;
  children: FundingNode[];
}

export interface RiskAssessment {
  score: number; // 0-100
  level: 'low' | 'medium' | 'high' | 'critical';
  factors: RiskFactor[];
}

export interface RiskFactor {
  name: string;
  score: number;
  detail: string;
}

export interface InvestigationReport {
  address: string;
  identity?: WalletIdentity;
  fundingSource?: FundingSource;
  balances?: WalletBalances;
  activitySummary: {
    totalTransactions: number;
    firstActivity?: number;
    lastActivity?: number;
    topTransactionTypes: Array<{ type: string; count: number }>;
  };
  riskAssessment: RiskAssessment;
}

export interface WalletComparison {
  wallets: string[];
  sharedCounterparties: string[];
  sharedTokens: string[];
  timingCorrelation: number; // 0-1
  likelySameOwner: boolean;
  confidence: number; // 0-1
}
