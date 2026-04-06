import type { SpriteAnimation } from './types';

type AnimationOptions = {
	frameDurationMs?: number;
	loop?: boolean;
};

export function createAnimation(
	atlasName: string,
	frameCount: number,
	options?: AnimationOptions
): SpriteAnimation {
	return {
		atlasName,
		frameCount,
		frameDurationMs: options?.frameDurationMs ?? 100,
		loop: options?.loop ?? true,
		currentFrame: 0,
		elapsedMs: 0,
		finished: false
	};
}

export function updateAnimation(anim: SpriteAnimation, deltaMs: number): SpriteAnimation {
	if (anim.finished) return anim;

	const elapsedMs = anim.elapsedMs + deltaMs;
	const totalFrameTime = anim.frameDurationMs * anim.frameCount;

	if (anim.loop) {
		const loopedElapsed = elapsedMs % totalFrameTime;
		return {
			...anim,
			elapsedMs: loopedElapsed,
			currentFrame: Math.floor(loopedElapsed / anim.frameDurationMs)
		};
	}

	if (elapsedMs >= totalFrameTime) {
		return {
			...anim,
			elapsedMs: totalFrameTime,
			currentFrame: anim.frameCount - 1,
			finished: true
		};
	}

	return {
		...anim,
		elapsedMs,
		currentFrame: Math.floor(elapsedMs / anim.frameDurationMs)
	};
}

export function resetAnimation(anim: SpriteAnimation): SpriteAnimation {
	return {
		...anim,
		currentFrame: 0,
		elapsedMs: 0,
		finished: false
	};
}
