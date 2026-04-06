// Server-side logic for shared builds, voting, and friend visibility
// Handles CRUD operations, vote tallying, and privacy-aware queries

import { supabaseAdmin } from '$lib/server/supabase.js';
import type { Loadout, LoadoutUnit } from '$lib/types/loadout.js';

export type SharedBuild = {
	id: string;
	ownerId: string;
	ownerName: string;
	loadoutId: string;
	title: string;
	description: string;
	visibility: 'public' | 'friends' | 'private';
	voteCount: number;
	userVote: number | null;
	units: LoadoutUnit[];
	model: string;
	createdAt: string;
};

export type ShareBuildRequest = {
	loadoutId: string;
	title: string;
	description?: string;
	visibility?: 'public' | 'friends' | 'private';
};

type SharedBuildRow = {
	id: string;
	owner_id: string;
	loadout_id: string;
	title: string;
	description: string;
	visibility: string;
	vote_count: number;
	created_at: string;
};

type LoadoutRow = {
	id: string;
	user_id: string;
	name: string;
	model: string;
	units: Array<{
		slotIndex: number;
		unitClass: string;
		name: string;
		prompt: string;
		maxTokens: number;
	}>;
};

type VoteRow = { vote_type: number };
type UserRow = { id: string; display_name: string | null };

async function getFriendIds(userId: string): Promise<Set<string>> {
	const { data } = await supabaseAdmin
		.from('friend_requests')
		.select('requester_id,addressee_id')
		.eq('status', 'accepted')
		.or(`requester_id.eq.${userId},addressee_id.eq.${userId}`);

	const ids = new Set<string>();
	for (const row of (data ?? []) as Array<{ requester_id: string; addressee_id: string }>) {
		ids.add(row.requester_id === userId ? row.addressee_id : row.requester_id);
	}
	return ids;
}

export async function shareBuild(userId: string, req: ShareBuildRequest): Promise<SharedBuild> {
	const { data: loadout, error: loadoutErr } = await supabaseAdmin
		.from('loadouts')
		.select('id,user_id,name,model,units')
		.eq('id', req.loadoutId)
		.eq('user_id', userId)
		.maybeSingle();

	if (loadoutErr || !loadout) throw new Error('Loadout not found or not owned by user');

	const { data, error } = await supabaseAdmin
		.from('shared_builds')
		.insert({
			owner_id: userId,
			loadout_id: req.loadoutId,
			title: req.title.trim().slice(0, 100),
			description: (req.description ?? '').trim().slice(0, 500),
			visibility: req.visibility ?? 'friends'
		})
		.select('id,owner_id,loadout_id,title,description,visibility,vote_count,created_at')
		.single();

	if (error) throw new Error(error.message);
	const row = data as SharedBuildRow;
	const lr = loadout as LoadoutRow;

	const { data: userRow } = await supabaseAdmin
		.from('users')
		.select('id,display_name')
		.eq('id', userId)
		.maybeSingle();

	return {
		id: row.id,
		ownerId: row.owner_id,
		ownerName: (userRow as UserRow | null)?.display_name?.trim() || userId.slice(0, 8),
		loadoutId: row.loadout_id,
		title: row.title,
		description: row.description,
		visibility: row.visibility as SharedBuild['visibility'],
		voteCount: row.vote_count,
		userVote: null,
		units: lr.units as LoadoutUnit[],
		model: lr.model,
		createdAt: row.created_at
	};
}

export async function listSharedBuilds(
	viewerId: string | null,
	filter: 'public' | 'friends' | 'mine' = 'public',
	limit = 50,
	offset = 0
): Promise<SharedBuild[]> {
	let query = supabaseAdmin
		.from('shared_builds')
		.select('id,owner_id,loadout_id,title,description,visibility,vote_count,created_at');

	if (filter === 'public') {
		query = query.eq('visibility', 'public');
	} else if (filter === 'mine' && viewerId) {
		query = query.eq('owner_id', viewerId);
	} else if (filter === 'friends' && viewerId) {
		const friendIds = await getFriendIds(viewerId);
		if (friendIds.size === 0) return [];
		query = query.in('owner_id', [...friendIds]).eq('visibility', 'friends');
	} else {
		return [];
	}

	const { data, error } = await query
		.order('vote_count', { ascending: false })
		.range(offset, offset + limit - 1);
	if (error) throw new Error(error.message);

	const rows = (data ?? []) as SharedBuildRow[];
	if (rows.length === 0) return [];

	const loadoutIds = [...new Set(rows.map((r) => r.loadout_id))];
	const ownerIds = [...new Set(rows.map((r) => r.owner_id))];

	const [loadoutsRes, usersRes, votesRes] = await Promise.all([
		supabaseAdmin.from('loadouts').select('id,user_id,name,model,units').in('id', loadoutIds),
		supabaseAdmin.from('users').select('id,display_name').in('id', ownerIds),
		viewerId
			? supabaseAdmin
					.from('build_votes')
					.select('build_id,vote_type')
					.eq('voter_id', viewerId)
					.in(
						'build_id',
						rows.map((r) => r.id)
					)
			: Promise.resolve({ data: [] })
	]);

	const loadoutsById = new Map(
		(loadoutsRes.data ?? []).map((l) => [(l as LoadoutRow).id, l as LoadoutRow])
	);
	const usersById = new Map((usersRes.data ?? []).map((u) => [(u as UserRow).id, u as UserRow]));
	const votesById = new Map(
		(votesRes.data ?? []).map((v) => [
			(v as { build_id: string; vote_type: number }).build_id,
			(v as { build_id: string; vote_type: number }).vote_type
		])
	);

	return rows.map((row) => {
		const loadout = loadoutsById.get(row.loadout_id);
		const user = usersById.get(row.owner_id);
		return {
			id: row.id,
			ownerId: row.owner_id,
			ownerName: user?.display_name?.trim() || row.owner_id.slice(0, 8),
			loadoutId: row.loadout_id,
			title: row.title,
			description: row.description,
			visibility: row.visibility as SharedBuild['visibility'],
			voteCount: row.vote_count,
			userVote: votesById.get(row.id) ?? null,
			units: (loadout?.units ?? []) as LoadoutUnit[],
			model: loadout?.model ?? '',
			createdAt: row.created_at
		};
	});
}

export async function getSharedBuild(
	buildId: string,
	viewerId: string | null
): Promise<SharedBuild | null> {
	const { data, error } = await supabaseAdmin
		.from('shared_builds')
		.select('id,owner_id,loadout_id,title,description,visibility,vote_count,created_at')
		.eq('id', buildId)
		.maybeSingle();

	if (error || !data) return null;
	const row = data as SharedBuildRow;

	if (row.visibility === 'private' && row.owner_id !== viewerId) return null;
	if (row.visibility === 'friends' && viewerId) {
		const friendIds = await getFriendIds(viewerId);
		if (row.owner_id !== viewerId && !friendIds.has(row.owner_id)) return null;
	}

	const [loadoutRes, userRes, voteRes] = await Promise.all([
		supabaseAdmin
			.from('loadouts')
			.select('id,user_id,name,model,units')
			.eq('id', row.loadout_id)
			.maybeSingle(),
		supabaseAdmin.from('users').select('id,display_name').eq('id', row.owner_id).maybeSingle(),
		viewerId
			? supabaseAdmin
					.from('build_votes')
					.select('vote_type')
					.eq('build_id', buildId)
					.eq('voter_id', viewerId)
					.maybeSingle()
			: Promise.resolve({ data: null })
	]);

	const loadout = loadoutRes.data as LoadoutRow | null;
	const user = userRes.data as UserRow | null;
	const vote = voteRes.data as VoteRow | null;

	return {
		id: row.id,
		ownerId: row.owner_id,
		ownerName: user?.display_name?.trim() || row.owner_id.slice(0, 8),
		loadoutId: row.loadout_id,
		title: row.title,
		description: row.description,
		visibility: row.visibility as SharedBuild['visibility'],
		voteCount: row.vote_count,
		userVote: vote?.vote_type ?? null,
		units: (loadout?.units ?? []) as LoadoutUnit[],
		model: loadout?.model ?? '',
		createdAt: row.created_at
	};
}

export async function voteBuild(
	userId: string,
	buildId: string,
	voteType: 1 | -1 | 0
): Promise<number> {
	const { data: build } = await supabaseAdmin
		.from('shared_builds')
		.select('owner_id,visibility')
		.eq('id', buildId)
		.maybeSingle();

	if (!build) throw new Error('Build not found');
	if ((build as { owner_id: string }).owner_id === userId)
		throw new Error('Cannot vote on own build');

	if (voteType === 0) {
		await supabaseAdmin.from('build_votes').delete().eq('build_id', buildId).eq('voter_id', userId);
	} else {
		await supabaseAdmin
			.from('build_votes')
			.upsert(
				{ build_id: buildId, voter_id: userId, vote_type: voteType },
				{ onConflict: 'build_id,voter_id' }
			);
	}

	const { data: updated } = await supabaseAdmin
		.from('shared_builds')
		.select('vote_count')
		.eq('id', buildId)
		.single();
	return (updated as { vote_count: number } | null)?.vote_count ?? 0;
}

export async function deleteBuild(userId: string, buildId: string): Promise<void> {
	const { error } = await supabaseAdmin
		.from('shared_builds')
		.delete()
		.eq('id', buildId)
		.eq('owner_id', userId);
	if (error) throw new Error(error.message);
}

export async function updateBuild(
	userId: string,
	buildId: string,
	updates: { title?: string; description?: string; visibility?: 'public' | 'friends' | 'private' }
): Promise<void> {
	const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
	if (updates.title) payload.title = updates.title.trim().slice(0, 100);
	if (updates.description !== undefined)
		payload.description = updates.description.trim().slice(0, 500);
	if (updates.visibility) payload.visibility = updates.visibility;

	const { error } = await supabaseAdmin
		.from('shared_builds')
		.update(payload)
		.eq('id', buildId)
		.eq('owner_id', userId);
	if (error) throw new Error(error.message);
}
