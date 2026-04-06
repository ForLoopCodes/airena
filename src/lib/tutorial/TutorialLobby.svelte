<!--
  Static, non-interactive mockup of the lobby UI for the tutorial.
  All values are hardcoded — no API calls, no SSE, no event handlers.
-->
<div class="absolute inset-0 flex items-center justify-center overflow-y-auto py-4">
	<div class="w-full max-w-xl rounded-xl border border-white/10 bg-black/80 p-6 backdrop-blur-sm">
		<h2 class="mb-4 text-center font-alagard text-2xl text-white">LOBBY</h2>
		<p class="mb-4 text-center font-mono text-xs text-white/40">#demo-tutorial-match</p>

		<!-- Player slots -->
		<div class="mb-6 flex gap-4">
			<div class="flex-1 rounded-lg border border-blue-500/30 bg-blue-500/10 p-3">
				<div class="mb-1 font-alagard text-xs text-blue-300">PLAYER A</div>
				<div class="font-alagard text-sm text-white">You</div>
				<div class="mt-1 text-xs text-white/30">Configuring...</div>
			</div>
			<div class="flex-1 rounded-lg border border-red-500/30 bg-red-500/10 p-3">
				<div class="mb-1 font-alagard text-xs text-red-300">PLAYER B</div>
				<div class="font-alagard text-sm text-white">Opponent</div>
				<div class="mt-1 text-xs text-white/30">Configuring...</div>
			</div>
		</div>

		<!-- Squad config -->
		<div class="mb-4 flex flex-col gap-3">
			<!-- Model selector -->
			<div data-tutorial-region="lobby-model">
				<div class="mb-1 font-alagard text-xs text-white/60">MODEL (all units)</div>
				<div
					class="w-full rounded border border-white/20 bg-black/60 px-3 py-2 font-mono text-sm text-white"
				>
					google/gemini-2.5-flash-lite
				</div>
				<div
					class="mt-1 w-full rounded border border-white/20 bg-black/60 px-3 py-1.5 font-mono text-xs text-white/20"
				>
					or paste custom model ID...
				</div>
			</div>

			<!-- Loadout controls -->
			<div data-tutorial-region="lobby-loadouts" class="flex items-center justify-between">
				<div class="font-alagard text-xs text-white/60">SQUAD</div>
				<div class="flex gap-2">
					<div
						class="rounded border border-white/20 bg-black/40 px-3 py-1 font-alagard text-xs text-white/60"
					>
						LOAD PRESET
					</div>
					<div
						class="rounded border border-white/20 bg-black/40 px-3 py-1 font-alagard text-xs text-white/60"
					>
						SAVE PRESET
					</div>
				</div>
			</div>

			<!-- Squad builder -->
			<div data-tutorial-region="lobby-squad" class="flex flex-col gap-2">
				<div class="font-alagard text-xs text-white/60">SQUAD (5/5 units)</div>

				<!-- Slot 1: warrior (expanded) -->
				<div class="rounded-lg border border-white/10 bg-white/5 p-2">
					<div class="flex items-center gap-2">
						<span class="font-mono text-[10px] text-white/30">#1</span>
						<div
							class="rounded border border-white/20 bg-black/60 px-1.5 py-0.5 font-mono text-xs text-white"
						>
							warrior
						</div>
						<div
							class="w-20 rounded border border-white/20 bg-black/60 px-1.5 py-0.5 font-mono text-xs text-white"
						>
							Vanguard
						</div>
						<div class="flex gap-1.5 font-mono text-[9px] text-white/40">
							<span>80hp</span>
							<span>20dmg</span>
							<span>1rng</span>
							<span>4spd</span>
						</div>
						<span class="ml-auto font-mono text-[10px] text-white/30">v</span>
					</div>

					<!-- Expanded: prompt + tokens -->
					<div class="mt-2">
						<div class="mb-1 flex items-center justify-between">
							<span class="font-mono text-[10px] text-white/40">PROMPT (285/3000)</span>
							<span class="font-mono text-[10px] text-white/30">Reset Default</span>
						</div>
						<div
							data-tutorial-region="lobby-prompt"
							class="w-full resize-none rounded border border-white/20 bg-black/60 px-2 py-1.5 font-mono text-[11px] leading-tight text-white"
							style="min-height: 5.5rem"
						>
							You are the frontline tank. Priorities:<br />
							1. Move toward the enemy tower, engaging enemies that block your path.<br />
							2. Use DEFEND on low-HP allies (monk, archer) when they are nearby and threatened.<br
							/>
							3. Absorb damage — your 80 HP pool is your greatest asset.<br />
							4. Attack enemies in melee range, prioritizing scouts and archers (fragile targets).<br
							/>
							5. Stay between your squishier allies and the enemy when possible.
						</div>

						<div data-tutorial-region="lobby-tokens" class="mt-2 flex items-center gap-2">
							<span class="font-mono text-[10px] text-white/40">MAX TOKENS</span>
							<div class="h-1 flex-1 rounded-full bg-white/20">
								<div class="h-1 w-1/3 rounded-full bg-blue-400"></div>
							</div>
							<div
								class="w-16 rounded border border-white/20 bg-black/60 px-1.5 py-0.5 text-center font-mono text-[10px] text-white"
							>
								1024
							</div>
						</div>
					</div>
				</div>

				<!-- Slot 2: lancer (collapsed) -->
				<div class="rounded-lg border border-white/10 bg-white/5 p-2">
					<div class="flex items-center gap-2">
						<span class="font-mono text-[10px] text-white/30">#2</span>
						<div
							class="rounded border border-white/20 bg-black/60 px-1.5 py-0.5 font-mono text-xs text-white"
						>
							lancer
						</div>
						<div
							class="w-20 rounded border border-white/20 bg-black/60 px-1.5 py-0.5 font-mono text-xs text-white"
						>
							Piercer
						</div>
						<div class="flex gap-1.5 font-mono text-[9px] text-white/40">
							<span>50hp</span>
							<span>25dmg</span>
							<span>1rng</span>
							<span>5spd</span>
						</div>
						<span class="ml-auto font-mono text-[10px] text-white/30">&gt;</span>
					</div>
				</div>

				<!-- Slot 3: archer (collapsed) -->
				<div class="rounded-lg border border-white/10 bg-white/5 p-2">
					<div class="flex items-center gap-2">
						<span class="font-mono text-[10px] text-white/30">#3</span>
						<div
							class="rounded border border-white/20 bg-black/60 px-1.5 py-0.5 font-mono text-xs text-white"
						>
							archer
						</div>
						<div
							class="w-20 rounded border border-white/20 bg-black/60 px-1.5 py-0.5 font-mono text-xs text-white"
						>
							Hawkeye
						</div>
						<div class="flex gap-1.5 font-mono text-[9px] text-white/40">
							<span>35hp</span>
							<span>15dmg</span>
							<span>4rng</span>
							<span>4spd</span>
						</div>
						<span class="ml-auto font-mono text-[10px] text-white/30">&gt;</span>
					</div>
				</div>

				<!-- Slot 4: monk (collapsed) -->
				<div class="rounded-lg border border-white/10 bg-white/5 p-2">
					<div class="flex items-center gap-2">
						<span class="font-mono text-[10px] text-white/30">#4</span>
						<div
							class="rounded border border-white/20 bg-black/60 px-1.5 py-0.5 font-mono text-xs text-white"
						>
							monk
						</div>
						<div
							class="w-20 rounded border border-white/20 bg-black/60 px-1.5 py-0.5 font-mono text-xs text-white"
						>
							Lifebringer
						</div>
						<div class="flex gap-1.5 font-mono text-[9px] text-white/40">
							<span>40hp</span>
							<span>8dmg</span>
							<span>1rng</span>
							<span>4spd</span>
						</div>
						<span class="ml-auto font-mono text-[10px] text-white/30">&gt;</span>
					</div>
				</div>

				<!-- Slot 5: scout (collapsed) -->
				<div class="rounded-lg border border-white/10 bg-white/5 p-2">
					<div class="flex items-center gap-2">
						<span class="font-mono text-[10px] text-white/30">#5</span>
						<div
							class="rounded border border-white/20 bg-black/60 px-1.5 py-0.5 font-mono text-xs text-white"
						>
							scout
						</div>
						<div
							class="w-20 rounded border border-white/20 bg-black/60 px-1.5 py-0.5 font-mono text-xs text-white"
						>
							Ghost
						</div>
						<div class="flex gap-1.5 font-mono text-[9px] text-white/40">
							<span>30hp</span>
							<span>10dmg</span>
							<span>1rng</span>
							<span>7spd</span>
						</div>
						<span class="ml-auto font-mono text-[10px] text-white/30">&gt;</span>
					</div>
				</div>
			</div>

			<!-- Lock Squad button (disabled, decorative) -->
			<div class="text-center">
				<div
					class="inline-block cursor-not-allowed rounded-lg border border-red-400/30 bg-red-600 px-8 py-3 font-alagard text-sm text-white opacity-50 shadow-lg"
				>
					LOCK SQUAD
				</div>
			</div>
		</div>
	</div>
</div>
