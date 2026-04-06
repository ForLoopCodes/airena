export type WalletStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

type WalletProvider = {
	kind?: 'solana' | 'evm';
	name?: string;
	publicKey: unknown;
	connect: (options?: unknown) => Promise<unknown>;
	disconnect: () => Promise<void>;
	signMessage?: (message: Uint8Array) => Promise<Uint8Array | string>;
	sendTransaction?: (tx: unknown, connection: unknown) => Promise<string>;
	signTransaction?: (tx: unknown) => Promise<unknown>;
	signAndSendTransaction?: (tx: unknown, options?: unknown) => Promise<unknown>;
	[key: string]: unknown;
};

type EvmProvider = {
	request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
	name?: string;
	isMetaMask?: boolean;
	isBraveWallet?: boolean;
	isCoinbaseWallet?: boolean;
	isRabby?: boolean;
	[key: string]: unknown;
};

export type WalletState = {
	readonly status: WalletStatus;
	readonly publicKey: string | null;
	readonly error: string | null;
	readonly availableWallets: string[];
	readonly paymentMethods: string[];
	connect: (walletName: string) => Promise<void>;
	disconnect: () => Promise<void>;
	refreshWallets: () => Promise<void>;
	signMessage: (message: string) => Promise<string>;
	sendSol: (toAddress: string, lamports: number) => Promise<string>;
};

function asRecord(value: unknown): Record<string, unknown> | null {
	if (!value || typeof value !== 'object') return null;
	return value as Record<string, unknown>;
}

function isWalletProvider(value: unknown): value is WalletProvider {
	const record = asRecord(value);
	return (
		!!record && typeof record.connect === 'function' && typeof record.disconnect === 'function'
	);
}

function isEvmProvider(value: unknown): value is EvmProvider {
	const record = asRecord(value);
	return !!record && typeof record.request === 'function';
}

function getNestedValue(base: Record<string, unknown>, path: string[]): unknown {
	let current: unknown = base;
	for (const segment of path) {
		const record = asRecord(current);
		if (!record || !(segment in record)) return undefined;
		current = record[segment];
	}
	return current;
}

function resolvePublicKey(provider: WalletProvider): string | null {
	const record = asRecord(provider.publicKey);
	if (!record) return null;

	const toBase58 = record.toBase58;
	if (typeof toBase58 === 'function') {
		const value = toBase58.call(provider.publicKey);
		if (typeof value === 'string' && value.length > 0) return value;
	}

	const toString = record.toString;
	if (typeof toString === 'function') {
		const value = toString.call(provider.publicKey);
		if (typeof value === 'string' && value !== '[object Object]' && value.length > 0) {
			return value;
		}
	}

	return null;
}

function walletNameFromProvider(provider: WalletProvider, index: number): string {
	const flags: Array<[string, string]> = [
		['isPhantom', 'Phantom'],
		['isSolflare', 'Solflare'],
		['isBackpack', 'Backpack'],
		['isGlow', 'Glow'],
		['isMetaMask', 'MetaMask'],
		['isCoin98', 'Coin98'],
		['isCoinbaseWallet', 'Coinbase Wallet'],
		['isRabby', 'Rabby'],
		['isExodus', 'Exodus'],
		['isTrust', 'Trust'],
		['isMathWallet', 'MathWallet'],
		['isTorus', 'Torus'],
		['isBraveWallet', 'Brave Wallet']
	];

	for (const [flag, label] of flags) {
		if (provider[flag] === true) return label;
	}

	if (typeof provider.name === 'string' && provider.name.trim().length > 0) {
		return provider.name.trim();
	}

	const ctorName = asRecord(provider.constructor)?.name;
	if (typeof ctorName === 'string' && ctorName.trim().length > 0) {
		return ctorName.trim();
	}

	return `Wallet ${index + 1}`;
}

function collectInjectedProviders(): WalletProvider[] {
	if (typeof window === 'undefined') return [];

	const win = window as unknown as Record<string, unknown>;
	const candidates: unknown[] = [
		win.solana,
		getNestedValue(win, ['phantom', 'solana']),
		win.braveSolana,
		getNestedValue(win, ['brave', 'solana']),
		win.solflare,
		win.backpack,
		getNestedValue(win, ['coin98', 'sol']),
		win.glowSolana,
		getNestedValue(win, ['nufi', 'solana'])
	];

	const providerArray = asRecord(win.solana)?.providers;
	if (Array.isArray(providerArray)) {
		for (const provider of providerArray) candidates.push(provider);
	}

	const uniqueProviders = new Set<WalletProvider>();
	for (const candidate of candidates) {
		if (!isWalletProvider(candidate)) continue;
		uniqueProviders.add(candidate);
	}

	return [...uniqueProviders];
}

function getPreferredInjectedProvider(walletName: string): WalletProvider | null {
	if (typeof window === 'undefined') return null;
	const win = window as unknown as Record<string, unknown>;

	if (walletName === 'Phantom') {
		const phantom = getNestedValue(win, ['phantom', 'solana']);
		if (isWalletProvider(phantom)) return phantom;
	}

	if (walletName === 'Brave Wallet') {
		const brave = win.braveSolana ?? getNestedValue(win, ['brave', 'solana']);
		if (isWalletProvider(brave)) return brave;
	}

	if (walletName === 'Solflare') {
		const solflare = win.solflare;
		if (isWalletProvider(solflare)) return solflare;
	}

	return null;
}

function toHex(bytes: Uint8Array): string {
	return `0x${Array.from(bytes)
		.map((value) => value.toString(16).padStart(2, '0'))
		.join('')}`;
}

function normalizeEvmAddress(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const trimmed = value.trim();
	if (!/^0x[a-fA-F0-9]{40}$/.test(trimmed)) return null;
	return trimmed;
}

function walletNameFromEvmProvider(provider: EvmProvider, index: number): string {
	if (provider.isBraveWallet) return 'Brave Wallet';
	if (provider.isMetaMask) return 'MetaMask';
	if (provider.isCoinbaseWallet) return 'Coinbase Wallet';
	if (provider.isRabby) return 'Rabby';
	if (typeof provider.name === 'string' && provider.name.trim().length > 0)
		return provider.name.trim();
	return `EVM Wallet ${index + 1}`;
}

function createEvmWalletAdapter(provider: EvmProvider, index: number): WalletProvider {
	const name = walletNameFromEvmProvider(provider, index);
	let address: string | null = null;

	const adapter: WalletProvider = {
		kind: 'evm',
		name,
		publicKey: null,
		connect: async () => {
			const response = await provider.request({ method: 'eth_requestAccounts' });
			const account = Array.isArray(response) ? normalizeEvmAddress(response[0]) : null;
			if (!account) throw new Error(`${name} did not return an account`);
			address = account;
			adapter.publicKey = {
				toString: () => address ?? '',
				toBase58: () => address ?? ''
			};
		},
		disconnect: async () => {
			address = null;
			adapter.publicKey = null;
		},
		signMessage: async (message: Uint8Array) => {
			const accounts = await provider.request({ method: 'eth_accounts' });
			const currentAddress =
				address ?? (Array.isArray(accounts) ? normalizeEvmAddress(accounts[0]) : null);
			if (!currentAddress) throw new Error(`${name} is not connected`);

			address = currentAddress;
			adapter.publicKey = {
				toString: () => address ?? '',
				toBase58: () => address ?? ''
			};

			const payload = toHex(message);
			const firstAttempt = await provider
				.request({ method: 'personal_sign', params: [payload, currentAddress] })
				.catch(() => null);
			if (typeof firstAttempt === 'string' && firstAttempt.length > 0) return firstAttempt;

			const fallbackAttempt = await provider
				.request({ method: 'personal_sign', params: [currentAddress, payload] })
				.catch(() => null);
			if (typeof fallbackAttempt === 'string' && fallbackAttempt.length > 0) {
				return fallbackAttempt;
			}

			throw new Error(`${name} could not sign this login message`);
		}
	};

	return adapter;
}

function collectInjectedEvmAdapters(): WalletProvider[] {
	if (typeof window === 'undefined') return [];

	const win = window as unknown as Record<string, unknown>;
	const candidates: unknown[] = [win.ethereum, getNestedValue(win, ['brave', 'ethereum'])];
	const ethereumProviders = asRecord(win.ethereum)?.providers;
	if (Array.isArray(ethereumProviders)) {
		for (const provider of ethereumProviders) candidates.push(provider);
	}

	const uniqueProviders = new Set<EvmProvider>();
	for (const candidate of candidates) {
		if (!isEvmProvider(candidate)) continue;
		uniqueProviders.add(candidate);
	}

	return [...uniqueProviders].map((provider, index) => createEvmWalletAdapter(provider, index));
}

function getPaymentMethods(provider: WalletProvider | null): string[] {
	if (!provider) return ['Message signing'];

	if (provider.kind === 'evm') return ['EVM message signing'];

	const methods = ['SOL transfer'];
	if (typeof provider.signAndSendTransaction === 'function') methods.push('Sign & send');
	if (typeof provider.sendTransaction === 'function') methods.push('Adapter send');
	if (typeof provider.signTransaction === 'function') methods.push('Sign then submit');
	return methods;
}

export function createWalletState(): WalletState {
	let status = $state<WalletStatus>('disconnected');
	let publicKey = $state<string | null>(null);
	let error = $state<string | null>(null);
	let paymentMethods = $state<string[]>(['SOL transfer']);
	let availableWallets = $state<string[]>([]);
	let currentAdapter: WalletProvider | null = null;
	let providersByName = new Map<string, WalletProvider>();

	async function buildAvailableProviders(): Promise<Map<string, WalletProvider>> {
		const providers = new Map<string, WalletProvider>();

		collectInjectedProviders().forEach((provider, index) => {
			provider.kind = 'solana';
			providers.set(walletNameFromProvider(provider, index), provider);
		});

		for (const evmProvider of collectInjectedEvmAdapters()) {
			const key = String(evmProvider.name ?? 'EVM Wallet');
			providers.set(providers.has(key) ? `${key} (EVM)` : key, evmProvider);
		}

		if (typeof window !== 'undefined') {
			try {
				const [{ PhantomWalletAdapter }, { SolflareWalletAdapter }, { WalletReadyState }] =
					await Promise.all([
						import('@solana/wallet-adapter-phantom'),
						import('@solana/wallet-adapter-solflare'),
						import('@solana/wallet-adapter-base')
					]);

				for (const adapter of [new PhantomWalletAdapter(), new SolflareWalletAdapter()]) {
					const adapterRecord = adapter as unknown as Record<string, unknown>;
					if (adapterRecord.readyState !== WalletReadyState.Installed) continue;
					(adapter as unknown as WalletProvider).kind = 'solana';
					const name = String(adapterRecord.name ?? 'Wallet');
					if (!providers.has(name) && isWalletProvider(adapter)) {
						providers.set(name, adapter);
					}
				}
			} catch {}
		}

		return providers;
	}

	async function refreshWallets(): Promise<void> {
		providersByName = await buildAvailableProviders();
		availableWallets = [...providersByName.keys()].sort((a, b) => a.localeCompare(b));
	}

	$effect(() => {
		if (typeof window === 'undefined') return;

		void refreshWallets();
		const refreshOnFocus = () => {
			void refreshWallets();
		};

		window.addEventListener('focus', refreshOnFocus);
		window.addEventListener('wallet-standard:app-ready', refreshOnFocus as EventListener);

		return () => {
			window.removeEventListener('focus', refreshOnFocus);
			window.removeEventListener('wallet-standard:app-ready', refreshOnFocus as EventListener);
		};
	});

	async function connect(walletName: string): Promise<void> {
		try {
			status = 'connecting';
			error = null;

			if (!providersByName.size) {
				await refreshWallets();
			}

			const selected = providersByName.get(walletName);
			const preferred = getPreferredInjectedProvider(walletName);
			const target = preferred ?? selected;
			if (!target) {
				error = `Wallet ${walletName} not detected`;
				status = 'error';
				return;
			}

			if (currentAdapter && currentAdapter !== target) {
				await currentAdapter.disconnect().catch(() => {});
			}

			await target.connect();
			currentAdapter = target;
			publicKey = resolvePublicKey(target);
			paymentMethods = getPaymentMethods(target);
			status = publicKey ? 'connected' : 'error';
			if (!publicKey) error = 'Wallet connected but no public key';
		} catch (err) {
			error = err instanceof Error ? err.message : 'Connection failed';
			status = 'error';
		}
	}

	async function disconnect(): Promise<void> {
		if (currentAdapter) {
			await currentAdapter.disconnect();
		}
		currentAdapter = null;
		publicKey = null;
		paymentMethods = ['SOL transfer'];
		status = 'disconnected';
		error = null;
	}

	async function extractSignature(result: unknown): Promise<string | null> {
		if (typeof result === 'string') return result;

		const record = asRecord(result);
		if (!record || !('signature' in record)) return null;
		const signature = record.signature;

		if (typeof signature === 'string') return signature;
		if (signature instanceof Uint8Array) {
			const { default: bs58 } = await import('bs58');
			return bs58.encode(signature);
		}

		return null;
	}

	async function sendSol(toAddress: string, lamports: number): Promise<string> {
		if (!currentAdapter || !currentAdapter.publicKey) {
			throw new Error('Wallet not connected');
		}

		const { Connection, PublicKey, Transaction, SystemProgram } = await import('@solana/web3.js');

		const network =
			(typeof import.meta !== 'undefined' &&
				(import.meta as unknown as Record<string, Record<string, string>>).env
					?.VITE_SOLANA_NETWORK) ||
			'mainnet-beta';
		const rpcUrl =
			network === 'mainnet-beta'
				? 'https://api.mainnet-beta.solana.com'
				: 'https://api.devnet.solana.com';

		const connection = new Connection(rpcUrl, 'confirmed');

		const tx = new Transaction().add(
			SystemProgram.transfer({
				fromPubkey: currentAdapter.publicKey as InstanceType<typeof PublicKey>,
				toPubkey: new PublicKey(toAddress),
				lamports
			})
		);

		tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;
		tx.feePayer = currentAdapter.publicKey as InstanceType<typeof PublicKey>;

		if (typeof currentAdapter.signAndSendTransaction === 'function') {
			const signature = await extractSignature(
				await currentAdapter.signAndSendTransaction(tx, { preflightCommitment: 'confirmed' })
			);
			if (!signature) throw new Error('Wallet did not return a transaction signature');
			await connection.confirmTransaction(signature, 'confirmed');
			return signature;
		}

		if (typeof currentAdapter.sendTransaction === 'function') {
			const signature = await currentAdapter.sendTransaction(tx, connection);
			await connection.confirmTransaction(signature, 'confirmed');
			return signature;
		}

		if (typeof currentAdapter.signTransaction === 'function') {
			const signedTx = await currentAdapter.signTransaction(tx);
			const serializer = asRecord(signedTx)?.serialize;
			if (typeof serializer !== 'function') {
				throw new Error('Wallet returned an invalid signed transaction');
			}
			const raw = serializer.call(signedTx) as Uint8Array;
			const signature = await connection.sendRawTransaction(raw);
			await connection.confirmTransaction(signature, 'confirmed');
			return signature;
		}

		throw new Error('Selected wallet does not support SOL transfers');
	}

	async function signMessage(message: string): Promise<string> {
		if (!currentAdapter || typeof currentAdapter.signMessage !== 'function') {
			throw new Error('Selected wallet does not support message signing');
		}

		const messageBytes = new TextEncoder().encode(message);
		const signature = await currentAdapter.signMessage(messageBytes);

		if (typeof signature === 'string') return signature;
		if (signature instanceof Uint8Array) {
			const { default: bs58 } = await import('bs58');
			return bs58.encode(signature);
		}

		throw new Error('Wallet returned an invalid message signature');
	}

	return {
		get status() {
			return status;
		},
		get publicKey() {
			return publicKey;
		},
		get error() {
			return error;
		},
		get availableWallets() {
			return availableWallets;
		},
		get paymentMethods() {
			return paymentMethods;
		},
		connect,
		disconnect,
		refreshWallets,
		signMessage,
		sendSol
	};
}
