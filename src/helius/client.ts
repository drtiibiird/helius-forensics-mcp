import type {
  WalletIdentity,
  FundingSource,
  WalletBalances,
  Transfer,
  HistoryEntry,
  EnhancedTransaction,
} from '../utils/types.js';

const WALLET_API_BASE = 'https://api.helius.xyz/v1/wallet';
const ENHANCED_API_BASE = 'https://api-mainnet.helius-rpc.com/v0';
const RPC_BASE = 'https://mainnet.helius-rpc.com';

export class HeliusClient {
  private apiKey: string;
  private requestCount = 0;
  private windowStart = Date.now();

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  private async rateLimit(): Promise<void> {
    this.requestCount++;
    const elapsed = Date.now() - this.windowStart;

    // Simple rate limiter: max 8 req/sec (staying under 10 limit)
    if (this.requestCount >= 8 && elapsed < 1000) {
      await new Promise(resolve => setTimeout(resolve, 1000 - elapsed));
      this.requestCount = 0;
      this.windowStart = Date.now();
    }

    if (elapsed >= 1000) {
      this.requestCount = 0;
      this.windowStart = Date.now();
    }
  }

  private async fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
    await this.rateLimit();

    const response = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options?.headers,
      },
    });

    if (!response.ok) {
      const text = await response.text().catch(() => 'Unknown error');
      throw new Error(`Helius API error ${response.status}: ${text}`);
    }

    return response.json() as Promise<T>;
  }

  // Wallet API endpoints

  async getIdentity(address: string): Promise<WalletIdentity | null> {
    try {
      const data = await this.fetchJson<any>(
        `${WALLET_API_BASE}/${address}/identity?api-key=${this.apiKey}`
      );
      if (!data || (!data.name && !data.type)) return null;
      return {
        address,
        name: data.name,
        type: data.type,
        description: data.description,
        tags: data.tags,
      };
    } catch (e: any) {
      if (e.message?.includes('404')) return null;
      throw e;
    }
  }

  async getBatchIdentity(addresses: string[]): Promise<Map<string, WalletIdentity>> {
    const results = new Map<string, WalletIdentity>();

    // Batch in chunks of 100
    for (let i = 0; i < addresses.length; i += 100) {
      const chunk = addresses.slice(i, i + 100);
      try {
        const data = await this.fetchJson<any[]>(
          `${WALLET_API_BASE}/batch-identity?api-key=${this.apiKey}`,
          {
            method: 'POST',
            body: JSON.stringify({ addresses: chunk }),
          }
        );

        if (Array.isArray(data)) {
          for (const item of data) {
            if (item && (item.name || item.type)) {
              results.set(item.address, {
                address: item.address,
                name: item.name,
                type: item.type,
                description: item.description,
                tags: item.tags,
              });
            }
          }
        }
      } catch {
        // Continue on batch errors
      }
    }

    return results;
  }

  async getFundedBy(address: string): Promise<FundingSource | null> {
    try {
      const data = await this.fetchJson<any>(
        `${WALLET_API_BASE}/${address}/funded-by?api-key=${this.apiKey}`
      );

      if (!data || !data.address) return null;

      // Try to identify the funding source
      let identity: WalletIdentity | undefined;
      try {
        const id = await this.getIdentity(data.address);
        if (id) identity = id;
      } catch {
        // Continue without identity
      }

      return {
        address: data.address,
        amount: data.amount,
        timestamp: data.timestamp,
        identity,
      };
    } catch (e: any) {
      if (e.message?.includes('404')) return null;
      throw e;
    }
  }

  async getBalances(address: string): Promise<WalletBalances> {
    try {
      const data = await this.fetchJson<any>(
        `${WALLET_API_BASE}/${address}/balances?api-key=${this.apiKey}`
      );

      return {
        nativeBalance: data.nativeBalance || 0,
        nativeBalanceUsd: data.nativeBalanceUsd,
        tokens: (data.tokens || []).map((t: any) => ({
          mint: t.mint,
          symbol: t.symbol,
          name: t.name,
          amount: t.amount || 0,
          decimals: t.decimals || 0,
          usdValue: t.usdValue,
        })),
        totalUsdValue: data.totalUsdValue,
      };
    } catch {
      return { nativeBalance: 0, tokens: [] };
    }
  }

  async getTransfers(address: string, limit = 50): Promise<Transfer[]> {
    try {
      const data = await this.fetchJson<any>(
        `${WALLET_API_BASE}/${address}/transfers?api-key=${this.apiKey}&limit=${limit}`
      );

      if (!Array.isArray(data?.transfers)) return [];

      return data.transfers.map((t: any) => ({
        signature: t.signature,
        timestamp: t.timestamp,
        from: t.from || t.fromUserAccount || '',
        to: t.to || t.toUserAccount || '',
        amount: t.amount || t.tokenAmount || 0,
        mint: t.mint,
        symbol: t.symbol,
        type: t.type || 'UNKNOWN',
      }));
    } catch {
      return [];
    }
  }

  async getHistory(address: string, limit = 50): Promise<HistoryEntry[]> {
    try {
      const data = await this.fetchJson<any>(
        `${WALLET_API_BASE}/${address}/history?api-key=${this.apiKey}&limit=${limit}`
      );

      if (!Array.isArray(data?.history)) return [];

      return data.history.map((h: any) => ({
        signature: h.signature,
        timestamp: h.timestamp,
        type: h.type,
        description: h.description,
        balanceChanges: h.balanceChanges,
      }));
    } catch {
      return [];
    }
  }

  // Enhanced Transactions API

  async parseTransactions(signatures: string[]): Promise<EnhancedTransaction[]> {
    try {
      const data = await this.fetchJson<any[]>(
        `${ENHANCED_API_BASE}/transactions?api-key=${this.apiKey}`,
        {
          method: 'POST',
          body: JSON.stringify({ transactions: signatures.slice(0, 100) }),
        }
      );

      if (!Array.isArray(data)) return [];
      return data as EnhancedTransaction[];
    } catch {
      return [];
    }
  }

  async getTransactionsByAddress(address: string, type?: string, limit = 50): Promise<EnhancedTransaction[]> {
    try {
      let url = `${ENHANCED_API_BASE}/addresses/${address}/transactions?api-key=${this.apiKey}&limit=${limit}`;
      if (type) url += `&type=${type}`;

      const data = await this.fetchJson<any[]>(url);
      if (!Array.isArray(data)) return [];
      return data as EnhancedTransaction[];
    } catch {
      return [];
    }
  }

  // DAS API (via RPC)

  async getAssetsByOwner(address: string, limit = 50): Promise<any> {
    try {
      const data = await this.fetchJson<any>(
        `${RPC_BASE}/?api-key=${this.apiKey}`,
        {
          method: 'POST',
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: '1',
            method: 'getAssetsByOwner',
            params: {
              ownerAddress: address,
              page: 1,
              limit,
              displayOptions: {
                showFungible: true,
                showNativeBalance: true,
              },
            },
          }),
        }
      );

      return data?.result || { items: [], total: 0 };
    } catch {
      return { items: [], total: 0 };
    }
  }
}
