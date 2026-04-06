// Glicko-2 rating system implementation (Mark Glickman, 2012)
// Pure math module — no external dependencies or DB access.

export type Glicko2Rating = {
	rating: number; // mu on display scale (default 1500)
	rd: number; // phi / rating deviation (default 350)
	volatility: number; // sigma (default 0.06)
};

export const INITIAL_RATING: Glicko2Rating = {
	rating: 1500,
	rd: 350,
	volatility: 0.06
};

// System constant controlling volatility change speed (recommended: 0.3–1.2)
const TAU = 0.5;
const CONVERGENCE_TOLERANCE = 1e-6;
const SCALE = 173.7178; // 400 / ln(10)

// ── Scale conversions ────���───────────────────────────────────────

function toGlicko2Scale(r: Glicko2Rating): { mu: number; phi: number; sigma: number } {
	return {
		mu: (r.rating - 1500) / SCALE,
		phi: r.rd / SCALE,
		sigma: r.volatility
	};
}

function toDisplayScale(mu: number, phi: number, sigma: number): Glicko2Rating {
	return {
		rating: Math.round(mu * SCALE + 1500),
		rd: Math.round(phi * SCALE * 100) / 100,
		volatility: Math.round(sigma * 1e6) / 1e6
	};
}

// ── Helper functions ─────────────────────────────────────────────

function g(phi: number): number {
	return 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
}

function E(mu: number, muJ: number, phiJ: number): number {
	return 1 / (1 + Math.exp(-g(phiJ) * (mu - muJ)));
}

// ── Core Glicko-2 update for a single opponent ───────────────────

function computeUpdatedRating(
	player: { mu: number; phi: number; sigma: number },
	opponent: { mu: number; phi: number },
	score: number // 1 = win, 0 = loss, 0.5 = draw
): { mu: number; phi: number; sigma: number } {
	const gPhiJ = g(opponent.phi);
	const eVal = E(player.mu, opponent.mu, opponent.phi);

	// Step 3: Estimated variance
	const v = 1 / (gPhiJ * gPhiJ * eVal * (1 - eVal));

	// Step 4: Estimated improvement
	const delta = v * gPhiJ * (score - eVal);

	// Step 5: New volatility (Illinois algorithm)
	const a = Math.log(player.sigma * player.sigma);
	const phiSq = player.phi * player.phi;
	const deltaSq = delta * delta;
	const tauSq = TAU * TAU;

	function f(x: number): number {
		const ex = Math.exp(x);
		const num1 = ex * (deltaSq - phiSq - v - ex);
		const den1 = 2 * (phiSq + v + ex) * (phiSq + v + ex);
		return num1 / den1 - (x - a) / tauSq;
	}

	let A = a;
	let B: number;
	if (deltaSq > phiSq + v) {
		B = Math.log(deltaSq - phiSq - v);
	} else {
		let k = 1;
		while (f(a - k * TAU) < 0) {
			k++;
		}
		B = a - k * TAU;
	}

	let fA = f(A);
	let fB = f(B);

	while (Math.abs(B - A) > CONVERGENCE_TOLERANCE) {
		const C = A + ((A - B) * fA) / (fB - fA);
		const fC = f(C);

		if (fC * fB <= 0) {
			A = B;
			fA = fB;
		} else {
			fA = fA / 2;
		}

		B = C;
		fB = fC;
	}

	const newSigma = Math.exp(A / 2);

	// Step 6: Update phi to pre-rating period value
	const phiStar = Math.sqrt(phiSq + newSigma * newSigma);

	// Step 7: Update rating and RD
	const newPhi = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
	const newMu = player.mu + newPhi * newPhi * gPhiJ * (score - eVal);

	return { mu: newMu, phi: newPhi, sigma: newSigma };
}

// ── Public API ────────────────���──────────────────────────────────

export function computeNewRatings(
	playerA: Glicko2Rating,
	playerB: Glicko2Rating,
	outcome: 'A' | 'B' | 'draw'
): { newA: Glicko2Rating; newB: Glicko2Rating } {
	const a = toGlicko2Scale(playerA);
	const b = toGlicko2Scale(playerB);

	const scoreA = outcome === 'A' ? 1 : outcome === 'B' ? 0 : 0.5;
	const scoreB = 1 - scoreA;

	const updatedA = computeUpdatedRating(a, { mu: b.mu, phi: b.phi }, scoreA);
	const updatedB = computeUpdatedRating(b, { mu: a.mu, phi: a.phi }, scoreB);

	return {
		newA: toDisplayScale(updatedA.mu, updatedA.phi, updatedA.sigma),
		newB: toDisplayScale(updatedB.mu, updatedB.phi, updatedB.sigma)
	};
}

/** Apply RD inflation for time since last rated game (Glicko-2 step 1). */
export function inflateRd(rating: Glicko2Rating, daysSinceLastGame: number): Glicko2Rating {
	if (daysSinceLastGame <= 0) return rating;
	const scaled = toGlicko2Scale(rating);
	// Increase phi based on time — 1 "period" per 7 days
	const periods = daysSinceLastGame / 7;
	const newPhiSq = scaled.phi * scaled.phi + periods * scaled.sigma * scaled.sigma;
	const newPhi = Math.min(Math.sqrt(newPhiSq), 350 / SCALE); // cap at initial RD
	return toDisplayScale(scaled.mu, newPhi, scaled.sigma);
}
