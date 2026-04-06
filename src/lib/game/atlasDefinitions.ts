import { registerAtlas } from './atlas';
import grassTilemapUrl from '$lib/assets/GrassTilemap.png';
import bush1Url from '$lib/assets/Bushes/Bushe1.png';
import bush2Url from '$lib/assets/Bushes/Bushe2.png';
import bush3Url from '$lib/assets/Bushes/Bushe3.png';
import bush4Url from '$lib/assets/Bushes/Bushe4.png';
import rock1Url from '$lib/assets/Rocks/Rock1.png';
import rock2Url from '$lib/assets/Rocks/Rock2.png';
import rock3Url from '$lib/assets/Rocks/Rock3.png';
import rock4Url from '$lib/assets/Rocks/Rock4.png';
import tree1Url from '$lib/assets/Trees/Tree1.png';
import tree2Url from '$lib/assets/Trees/Tree2.png';
import tree3Url from '$lib/assets/Trees/Tree3.png';
import tree4Url from '$lib/assets/Trees/Tree4.png';
import blueTowerUrl from '$lib/assets/Blue Buildings/Tower.png';
import redTowerUrl from '$lib/assets/Red Buildings/Tower.png';

// --- Grass Tilemap ---

registerAtlas('grass', {
	kind: 'uniform-grid',
	imagePath: grassTilemapUrl,
	tileWidth: 64,
	tileHeight: 64,
	columns: 3,
	rows: 3,
	names: {
		tl: [0, 0],
		top: [1, 0],
		tr: [2, 0],
		left: [0, 1],
		mid: [1, 1],
		right: [2, 1],
		bl: [0, 2],
		bottom: [1, 2],
		br: [2, 2]
	}
});

// --- Elevation Tilemap (from GrassTilemap) ---

registerAtlas('elevation', {
	kind: 'uniform-grid',
	imagePath: grassTilemapUrl,
	tileWidth: 64,
	tileHeight: 64,
	columns: 9,
	rows: 5,
	names: {
		tl: [5, 0],
		top: [6, 0],
		tr: [7, 0],
		left: [5, 1],
		mid: [6, 1],
		right: [7, 1],
		bl: [5, 2],
		bottom: [6, 2],
		br: [7, 2]
	}
});

// --- Cliff Tilemap (from GrassTilemap) ---

registerAtlas('cliff', {
	kind: 'uniform-grid',
	imagePath: grassTilemapUrl,
	tileWidth: 64,
	tileHeight: 64,
	columns: 9,
	rows: 5,
	names: {
		left: [5, 4],
		mid: [6, 4],
		right: [7, 4]
	}
});

// --- Stairs (from GrassTilemap, 64x128 tiles) ---

registerAtlas('stairsRight', {
	kind: 'uniform-grid',
	imagePath: grassTilemapUrl,
	tileWidth: 64,
	tileHeight: 128,
	columns: 4,
	rows: 3,
	names: {
		default: [0, 2]
	}
});

registerAtlas('stairsLeft', {
	kind: 'uniform-grid',
	imagePath: grassTilemapUrl,
	tileWidth: 64,
	tileHeight: 128,
	columns: 4,
	rows: 3,
	names: {
		default: [3, 2]
	}
});

// --- Bush Sprites (animated, 128x128, 8 frames) ---

registerAtlas('bush1', {
	kind: 'sprite-strip',
	imagePath: bush1Url,
	frameWidth: 128,
	frameHeight: 128,
	frameCount: 8
});

registerAtlas('bush2', {
	kind: 'sprite-strip',
	imagePath: bush2Url,
	frameWidth: 128,
	frameHeight: 128,
	frameCount: 8
});

registerAtlas('bush3', {
	kind: 'sprite-strip',
	imagePath: bush3Url,
	frameWidth: 128,
	frameHeight: 128,
	frameCount: 8
});

registerAtlas('bush4', {
	kind: 'sprite-strip',
	imagePath: bush4Url,
	frameWidth: 128,
	frameHeight: 128,
	frameCount: 8
});

// --- Rock Sprites (static, 64x64, 1 frame) ---

registerAtlas('rock1', {
	kind: 'sprite-strip',
	imagePath: rock1Url,
	frameWidth: 64,
	frameHeight: 64,
	frameCount: 1
});

registerAtlas('rock2', {
	kind: 'sprite-strip',
	imagePath: rock2Url,
	frameWidth: 64,
	frameHeight: 64,
	frameCount: 1
});

registerAtlas('rock3', {
	kind: 'sprite-strip',
	imagePath: rock3Url,
	frameWidth: 64,
	frameHeight: 64,
	frameCount: 1
});

registerAtlas('rock4', {
	kind: 'sprite-strip',
	imagePath: rock4Url,
	frameWidth: 64,
	frameHeight: 64,
	frameCount: 1
});

// --- Tree Sprites (animated, 8 frames) ---

registerAtlas('tree1', {
	kind: 'sprite-strip',
	imagePath: tree1Url,
	frameWidth: 192,
	frameHeight: 256,
	frameCount: 8
});

registerAtlas('tree2', {
	kind: 'sprite-strip',
	imagePath: tree2Url,
	frameWidth: 192,
	frameHeight: 256,
	frameCount: 8
});

registerAtlas('tree3', {
	kind: 'sprite-strip',
	imagePath: tree3Url,
	frameWidth: 192,
	frameHeight: 192,
	frameCount: 8
});

registerAtlas('tree4', {
	kind: 'sprite-strip',
	imagePath: tree4Url,
	frameWidth: 192,
	frameHeight: 192,
	frameCount: 8
});

// --- Tower Sprites (static, 128x256, 1 frame) ---

registerAtlas('blueTower', {
	kind: 'sprite-strip',
	imagePath: blueTowerUrl,
	frameWidth: 128,
	frameHeight: 256,
	frameCount: 1
});

registerAtlas('redTower', {
	kind: 'sprite-strip',
	imagePath: redTowerUrl,
	frameWidth: 128,
	frameHeight: 256,
	frameCount: 1
});

// --- Unit Sprite Strips ---

type AnimationDef = {
	readonly frames: number;
	readonly file: string;
};

type UnitDef = {
	readonly frameWidth: number;
	readonly frameHeight: number;
	readonly animations: Record<string, AnimationDef>;
};

const unitDefs: Record<string, UnitDef> = {
	Lancer: {
		frameWidth: 320,
		frameHeight: 320,
		animations: {
			Idle: { frames: 12, file: 'Lancer_Idle.png' },
			Attack: { frames: 3, file: 'Lancer_Attack.png' },
			Run: { frames: 6, file: 'Lancer_Run.png' }
		}
	},
	Archer: {
		frameWidth: 192,
		frameHeight: 192,
		animations: {
			Idle: { frames: 6, file: 'Archer_Idle.png' },
			Attack: { frames: 8, file: 'Archer_Attack.png' },
			Run: { frames: 4, file: 'Archer_Run.png' }
		}
	},
	Warrior: {
		frameWidth: 192,
		frameHeight: 192,
		animations: {
			Idle: { frames: 8, file: 'Warrior_Idle.png' },
			Attack: { frames: 4, file: 'Warrior_Attack.png' },
			Guard: { frames: 6, file: 'Warrior_Guard.png' },
			Run: { frames: 6, file: 'Warrior_Run.png' }
		}
	},
	Monk: {
		frameWidth: 192,
		frameHeight: 192,
		animations: {
			Heal: { frames: 11, file: 'Monk_Heal.png' },
			HealEffect: { frames: 11, file: 'Monk_Heal_Effect.png' },
			Idle: { frames: 6, file: 'Monk_Idle.png' },
			Run: { frames: 4, file: 'Monk_Run.png' }
		}
	},
	Pawn: {
		frameWidth: 192,
		frameHeight: 192,
		animations: {
			Idle: { frames: 8, file: 'Pawn_Idle.png' },
			Attack: { frames: 4, file: 'Pawn_Attack.png' },
			Run: { frames: 6, file: 'Pawn_Run.png' }
		}
	}
};

const blueSprites = import.meta.glob('../assets/Blue Units/**/*.png', {
	eager: true,
	query: '?url',
	import: 'default'
}) as Record<string, string>;

const redSprites = import.meta.glob('../assets/Red Units/**/*.png', {
	eager: true,
	query: '?url',
	import: 'default'
}) as Record<string, string>;

function findSpriteUrl(
	sprites: Record<string, string>,
	unitName: string,
	fileName: string
): string | undefined {
	const suffix = `/${unitName}/${fileName}`;
	const key = Object.keys(sprites).find((k) => k.endsWith(suffix));
	return key ? sprites[key] : undefined;
}

function registerTeamSprites(team: 'blue' | 'red', sprites: Record<string, string>) {
	for (const [unitName, unitDef] of Object.entries(unitDefs)) {
		for (const [animName, animDef] of Object.entries(unitDef.animations)) {
			const url = findSpriteUrl(sprites, unitName, animDef.file);
			if (!url) continue;

			const atlasName = `${team}${unitName}${animName}`;
			registerAtlas(atlasName, {
				kind: 'sprite-strip',
				imagePath: url,
				frameWidth: unitDef.frameWidth,
				frameHeight: unitDef.frameHeight,
				frameCount: animDef.frames
			});
		}
	}
}

registerTeamSprites('blue', blueSprites);
registerTeamSprites('red', redSprites);
