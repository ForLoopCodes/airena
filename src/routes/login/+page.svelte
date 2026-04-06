<script lang="ts">
	import { enhance } from '$app/forms';
	import { browser } from '$app/environment';
	import { createBrowserClient } from '@supabase/ssr';
	import { PUBLIC_SUPABASE_ANON_KEY, PUBLIC_SUPABASE_URL } from '$env/static/public';
	import '$lib/game/atlasDefinitions';
	import TileMapCanvas from '$lib/components/TileMapCanvas.svelte';
	import UIButton from '$lib/components/ui/UIButton.svelte';
	import UIBanner from '$lib/components/ui/UIBanner.svelte';
	import UIInputField from '$lib/components/ui/UIInputField.svelte';
	import WalletButton from '$lib/components/WalletButton.svelte';
	import { createWalletState } from '$lib/game/walletState.svelte.js';
	import { buildSceneFromMapState } from '$lib/game/mapData';
	import { createAnimation } from '$lib/game/spriteAnimator';
	import { createAnimationController } from '$lib/game/animationController.svelte.js';
	import { createMatchState } from '$lib/game/matchState.svelte.js';
	import type { PageProps } from './$types.js';
	import type { PlacedSprite } from '$lib/game/types';
	import '$lib/game/atlasDefinitions';

	let mode = $state<'login' | 'register'>('login');
	const wallet = createWalletState();

	let { data, form }: PageProps = $props();
	const matchState = createMatchState();
	const controller = createAnimationController(matchState);

	const demoScene = $derived(buildSceneFromMapState(data.map, data.seed));

	let viewportWidth = $state(1280);

	$effect(() => {
		if (typeof window === 'undefined') return;
		const updateWidth = () => {
			viewportWidth = window.innerWidth;
		};
		updateWidth();
		window.addEventListener('resize', updateWidth);
		return () => window.removeEventListener('resize', updateWidth);
	});

	function centeredSprite(
		atlasName: string,
		frameCount: number,
		frameSize: number,
		tileCol: number,
		tileRow: number
	): PlacedSprite {
		const tileCenterX = tileCol * 64 + 32;
		const tileCenterY = tileRow * 64 + 32;
		return {
			animation: createAnimation(atlasName, frameCount),
			x: tileCenterX - frameSize / 2,
			y: tileCenterY - frameSize / 2,
			width: frameSize,
			height: frameSize
		};
	}

	const demoSprites: PlacedSprite[] = [
		centeredSprite('redWarriorIdle', 8, 192, 1, 1),
		centeredSprite('blueArcherAttack', 8, 192, 2, 2),
		centeredSprite('redMonkRun', 4, 192, 3, 3)
	];

	let xLoading = $state(false);
	let walletLoading = $state(false);
	let walletError = $state<string | null>(null);

	const isPhone = $derived(viewportWidth <= 640);
	const isTablet = $derived(viewportWidth <= 1024);
	const authBannerWidth = $derived(isPhone ? 360 : isTablet ? 560 : 600);
	const authBannerHeight = $derived(isPhone ? 1200 : isTablet ? 980 : 780);
	const oauthButtonWidth = $derived(isPhone ? 320 : 430);
	const oauthButtonScale = $derived(isPhone ? 0.5 : 0.6);
	const oauthButtonHeight = $derived(isPhone ? 46 : 50);
	const walletConnectButtonScale = $derived(isPhone ? 0.42 : 0.5);
	const walletConnectButtonWidth = $derived(isPhone ? 132 : 160);
	const walletConnectButtonHeight = $derived(isPhone ? 36 : 40);
	const formInputWidth = $derived(isPhone ? 320 : 430);
	const submitButtonScale = $derived(isPhone ? 0.5 : 0.6);
	const submitButtonHeight = $derived(isPhone ? 46 : 50);

	const redirectTarget = $derived(data.redirect?.startsWith('/') ? data.redirect : '/');

	async function handleXLogin() {
		if (!browser) {
			walletError = 'X login is only available in the browser';
			return;
		}

		xLoading = true;
		walletError = null;

		const supabase = createBrowserClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY);
		const callbackUrl = `${window.location.origin}/auth/callback?next=${encodeURIComponent(redirectTarget)}`;
		const { error } = await supabase.auth.signInWithOAuth({
			provider: 'x',
			options: {
				redirectTo: callbackUrl
			}
		});

		if (error) {
			walletError = error.message;
			xLoading = false;
		}
	}

	async function handleWalletLogin() {
		walletError = null;
		if (!wallet.publicKey) {
			walletError = 'Connect wallet first';
			return;
		}

		walletLoading = true;
		try {
			const nonceRes = await fetch('/api/auth/wallet/nonce');
			const nonceJson = (await nonceRes.json()) as { nonce?: string; messagePrefix?: string };
			if (!nonceRes.ok || !nonceJson.nonce) {
				throw new Error('Failed to get wallet login nonce');
			}

			const message = `${nonceJson.messagePrefix ?? 'AIRENA wallet login'}\nnonce:${nonceJson.nonce}`;
			const signature = await wallet.signMessage(message);

			const loginRes = await fetch('/api/auth/wallet/login', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					walletAddress: wallet.publicKey,
					message,
					signature,
					displayName: wallet.publicKey.slice(0, 8),
					redirect: redirectTarget
				})
			});

			const loginJson = (await loginRes.json()) as { error?: string; redirectTo?: string };
			if (!loginRes.ok || loginJson.error) {
				throw new Error(loginJson.error ?? 'Wallet login failed');
			}

			window.location.href = loginJson.redirectTo ?? redirectTarget;
		} catch (error) {
			walletError = error instanceof Error ? error.message : 'Wallet login failed';
		} finally {
			walletLoading = false;
		}
	}
</script>

<svelte:head>
	<title>AIRENA — {mode === 'login' ? 'Log In' : 'Sign Up'}</title>
</svelte:head>

<div class="pointer-events-none fixed inset-0 h-full w-full overflow-hidden bg-slate-900">
	<TileMapCanvas
		scene={demoScene}
		sprites={demoSprites}
		autoPan={true}
		getFocusPosition={() => controller.focusPosition}
	/>
</div>

<!-- Backdrop blur and dark overlay for readability -->
<div class="pointer-events-none fixed inset-0 z-0 bg-black/60 backdrop-blur-sm"></div>

<main class="relative z-10 flex min-h-screen items-center justify-center px-4">
	<div class="flex w-full max-w-sm flex-col items-center space-y-4">
		{#if form?.confirmEmail}
			<div
				class="flex h-full flex-col justify-center px-6 pt-4 text-center font-alagard text-black"
			>
				<p class="text-sm font-bold">Check your email!</p>
				<p class="mt-1 text-[10px] leading-tight opacity-80">
					Confirmation link sent to {form.email}.
				</p>
			</div>
		{/if}

		{#if walletError}
			<div
				class="flex h-full items-center justify-center px-4 text-center font-alagard text-xs text-red-900"
			>
				{walletError}
			</div>
		{/if}

		<UIBanner width={authBannerWidth} height={authBannerHeight} scale={2} minHeight={750}>
			<div class="flex h-full flex-col space-y-6 p-2 py-12">
				<div class="space-y-3">
					<div class="text-center">
						<a href="/" class="inline-block">
							<h1 class="font-alagard text-5xl text-black drop-shadow-lg sm:text-6xl">AIRENA</h1>
						</a>
						<p class="mt-2 font-alagard text-base text-neutral-800 drop-shadow sm:text-lg">
							{mode === 'login' ? 'Sign in to your account' : 'Create a new account'}
						</p>
					</div>
					<UIButton
						variant="big"
						width={oauthButtonWidth}
						height={oauthButtonHeight}
						scale={oauthButtonScale}
						color="blue"
						onclick={handleXLogin}
						disabled={xLoading}
					>
						<span class="font-alagard text-sm text-white"
							>{xLoading ? 'CONNECTING X...' : 'CONTINUE WITH X'}</span
						>
					</UIButton>

					<div class="flex w-full items-center justify-between gap-2 sm:w-107.5">
						<div class="mt-2 origin-left">
							<WalletButton {wallet} />
						</div>
						<UIButton
							variant="big"
							width={walletConnectButtonWidth}
							height={walletConnectButtonHeight}
							scale={walletConnectButtonScale}
							color="blue"
							onclick={handleWalletLogin}
							disabled={walletLoading || wallet.status !== 'connected' || !wallet.publicKey}
						>
							<span class="font-alagard text-xs whitespace-nowrap text-white">
								{walletLoading ? 'VERIFYING...' : 'CONNECT'}
							</span>
						</UIButton>
					</div>
				</div>

				<div class="relative flex w-full items-center sm:w-107.5">
					<div class="grow border-t border-black/10"></div>
					<span class="mx-3 shrink font-alagard text-xs text-black/40">OR EMAIL</span>
					<div class="grow border-t border-black/10"></div>
				</div>

				<form
					method="POST"
					action={(mode === 'login' ? '?/login' : '?/register') +
						(data.redirect ? `&redirect=${encodeURIComponent(data.redirect)}` : '')}
					use:enhance
				>
					<div class="space-y-1">
						<label for="email" class="ml-1 block font-alagard text-xs text-black/60">Email</label>
						<UIInputField
							name="email"
							type="email"
							required
							value={form?.email ?? ''}
							placeholder="you@example.com"
							width={formInputWidth}
							scale={1}
						/>
					</div>

					<div class="space-y-1">
						<label for="password" class="ml-1 block font-alagard text-xs text-black/60"
							>Password</label
						>
						<UIInputField
							name="password"
							type="password"
							required
							minlength={mode === 'register' ? 6 : undefined}
							placeholder="••••••••"
							width={formInputWidth}
							scale={1}
						/>
					</div>

					<div class="pt-2">
						<UIButton
							type="submit"
							variant="big"
							width={formInputWidth}
							height={submitButtonHeight}
							scale={submitButtonScale}
							color="blue"
						>
							<span class="font-alagard text-lg text-white drop-shadow">
								{mode === 'login' ? 'LOG IN' : 'SIGN UP'}
							</span>
						</UIButton>
					</div>

					{#if form?.message}
						<p class="mt-2 text-center font-alagard text-xs text-red-900">
							{form.message}
						</p>
					{/if}
				</form>

				<div class="flex w-full items-center justify-between pt-2 text-center sm:w-107.5">
					<button
						onclick={() => (mode = mode === 'login' ? 'register' : 'login')}
						class="font-alagard text-xs tracking-wider text-blue-600 uppercase transition-colors hover:text-blue-800"
					>
						{mode === 'login' ? 'New account? Sign Up' : 'Have an account? Log In'}
					</button><a href="/" class="group flex items-center gap-2">
						<span
							class="font-alagard text-xs tracking-wider text-amber-900/60 uppercase transition-colors hover:text-amber-900"
							>Return to Outpost</span
						>
					</a>
				</div>
			</div>
		</UIBanner>
	</div>
</main>
