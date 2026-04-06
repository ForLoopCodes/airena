import { supabaseAdmin } from '$lib/server/supabase.js';

type UserRow = {
	id: string;
	display_name: string | null;
	avatar_url: string | null;
	bio: string | null;
	public_profile: boolean | null;
};

type FollowRow = {
	follower_id: string;
	following_id: string;
};

type FriendRequestRow = {
	id: string;
	requester_id: string;
	addressee_id: string;
	status: 'pending' | 'accepted' | 'declined' | 'cancelled';
	message: string | null;
	created_at: string;
	responded_at: string | null;
};

type MatchRow = {
	player_a_id: string;
	player_b_id: string | null;
};

type ActiveMatchRow = {
	id: string;
	status: 'lobby' | 'running' | 'finished';
	player_a_id: string;
	player_b_id: string | null;
};

type MatchTerminalRow = {
	match_id: string;
};

export type SocialUser = {
	id: string;
	displayName: string;
	avatarUrl: string | null;
	bio: string;
	publicProfile: boolean;
};

export type SocialStats = {
	followers: number;
	following: number;
	friends: number;
};

export type SocialRelationship = {
	isFollowing: boolean;
	followedBy: boolean;
	friendStatus: 'none' | 'pending' | 'accepted' | 'declined' | 'cancelled';
	friendRequestId: string | null;
	friendRequestDirection: 'incoming' | 'outgoing' | null;
};

export type SocialProfileView = {
	profile: SocialUser;
	stats: SocialStats;
	relationship: SocialRelationship | null;
	isPrivate: boolean;
	isSelf: boolean;
};

export type FriendRequestView = {
	id: string;
	status: FriendRequestRow['status'];
	message: string | null;
	createdAt: string;
	respondedAt: string | null;
	requester: SocialUser;
	addressee: SocialUser;
};

export type SocialBuckets = {
	followers: SocialUser[];
	following: SocialUser[];
	friends: SocialUser[];
};

export type MutualsView = {
	mutualFollowers: SocialUser[];
	mutualFollowing: SocialUser[];
	commonOpponents: SocialUser[];
};

function toSocialUser(row: UserRow): SocialUser {
	return {
		id: row.id,
		displayName: row.display_name?.trim() || row.id.slice(0, 8),
		avatarUrl: row.avatar_url,
		bio: row.bio ?? '',
		publicProfile: row.public_profile ?? true
	};
}

async function getUserRowsByIds(userIds: string[]): Promise<UserRow[]> {
	const deduped = [...new Set(userIds.filter((id) => id.length > 0))];
	if (deduped.length === 0) return [];

	const { data, error } = await supabaseAdmin
		.from('users')
		.select('id,display_name,avatar_url,bio,public_profile')
		.in('id', deduped);

	if (error) throw new Error(error.message);
	return (data ?? []) as UserRow[];
}

async function getLatestFriendRequestPair(
	userA: string,
	userB: string
): Promise<FriendRequestRow | null> {
	const { data, error } = await supabaseAdmin
		.from('friend_requests')
		.select('id,requester_id,addressee_id,status,message,created_at,responded_at')
		.or(
			`and(requester_id.eq.${userA},addressee_id.eq.${userB}),and(requester_id.eq.${userB},addressee_id.eq.${userA})`
		)
		.order('created_at', { ascending: false })
		.limit(1);

	if (error) throw new Error(error.message);
	return ((data ?? [])[0] ?? null) as FriendRequestRow | null;
}

function intersectIds(left: Set<string>, right: Set<string>): string[] {
	const result: string[] = [];
	for (const id of left) {
		if (right.has(id)) result.push(id);
	}
	return result;
}

function getOpponents(rows: MatchRow[], userId: string): Set<string> {
	const opponents = new Set<string>();
	for (const row of rows) {
		if (row.player_a_id === userId && row.player_b_id) opponents.add(row.player_b_id);
		if (row.player_b_id === userId && row.player_a_id) opponents.add(row.player_a_id);
	}
	return opponents;
}

export async function getSocialStats(userId: string): Promise<SocialStats> {
	const [followersRes, followingRes, friendsRes] = await Promise.all([
		supabaseAdmin
			.from('user_follows')
			.select('follower_id', { count: 'exact', head: true })
			.eq('following_id', userId),
		supabaseAdmin
			.from('user_follows')
			.select('following_id', { count: 'exact', head: true })
			.eq('follower_id', userId),
		supabaseAdmin
			.from('friend_requests')
			.select('id', { count: 'exact', head: true })
			.eq('status', 'accepted')
			.or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)
	]);

	return {
		followers: followersRes.count ?? 0,
		following: followingRes.count ?? 0,
		friends: friendsRes.count ?? 0
	};
}

export async function getSocialRelationship(
	viewerId: string,
	targetUserId: string
): Promise<SocialRelationship> {
	if (viewerId === targetUserId) {
		return {
			isFollowing: false,
			followedBy: false,
			friendStatus: 'none',
			friendRequestId: null,
			friendRequestDirection: null
		};
	}

	const [iFollowRes, followsMeRes, friendPair] = await Promise.all([
		supabaseAdmin
			.from('user_follows')
			.select('follower_id')
			.eq('follower_id', viewerId)
			.eq('following_id', targetUserId)
			.maybeSingle(),
		supabaseAdmin
			.from('user_follows')
			.select('follower_id')
			.eq('follower_id', targetUserId)
			.eq('following_id', viewerId)
			.maybeSingle(),
		getLatestFriendRequestPair(viewerId, targetUserId)
	]);

	const direction = friendPair
		? friendPair.requester_id === viewerId
			? 'outgoing'
			: 'incoming'
		: null;

	return {
		isFollowing: !!iFollowRes.data,
		followedBy: !!followsMeRes.data,
		friendStatus: friendPair?.status ?? 'none',
		friendRequestId: friendPair?.id ?? null,
		friendRequestDirection: direction
	};
}

export async function getSocialProfileView(
	viewerId: string | null,
	targetUserId: string
): Promise<SocialProfileView | null> {
	const { data, error } = await supabaseAdmin
		.from('users')
		.select('id,display_name,avatar_url,bio,public_profile')
		.eq('id', targetUserId)
		.maybeSingle();

	if (error) throw new Error(error.message);
	if (!data) return null;

	const row = data as UserRow;
	const isSelf = viewerId === row.id;
	const isPrivate = !isSelf && (row.public_profile ?? true) === false;
	const stats = await getSocialStats(row.id);
	const relationship = viewerId ? await getSocialRelationship(viewerId, row.id) : null;

	return {
		profile: toSocialUser(row),
		stats,
		relationship,
		isPrivate,
		isSelf
	};
}

export async function setFollowState(
	viewerId: string,
	targetUserId: string,
	shouldFollow: boolean
): Promise<void> {
	if (viewerId === targetUserId) throw new Error('Cannot follow yourself');

	if (shouldFollow) {
		const { error } = await supabaseAdmin.from('user_follows').upsert(
			{
				follower_id: viewerId,
				following_id: targetUserId,
				created_at: new Date().toISOString()
			},
			{ onConflict: 'follower_id,following_id' }
		);
		if (error) throw new Error(error.message);
		return;
	}

	const { error } = await supabaseAdmin
		.from('user_follows')
		.delete()
		.eq('follower_id', viewerId)
		.eq('following_id', targetUserId);

	if (error) throw new Error(error.message);
}

export async function sendFriendRequest(
	requesterId: string,
	addresseeId: string,
	message?: string
): Promise<FriendRequestRow> {
	if (requesterId === addresseeId) throw new Error('Cannot friend yourself');

	const reversePending = await supabaseAdmin
		.from('friend_requests')
		.select('id,requester_id,addressee_id,status,message,created_at,responded_at')
		.eq('requester_id', addresseeId)
		.eq('addressee_id', requesterId)
		.eq('status', 'pending')
		.maybeSingle();

	if (reversePending.error) throw new Error(reversePending.error.message);
	if (reversePending.data) {
		const update = await supabaseAdmin
			.from('friend_requests')
			.update({ status: 'accepted', responded_at: new Date().toISOString() })
			.eq('id', reversePending.data.id)
			.select('id,requester_id,addressee_id,status,message,created_at,responded_at')
			.single();
		if (update.error) throw new Error(update.error.message);
		return update.data as FriendRequestRow;
	}

	const payload = {
		requester_id: requesterId,
		addressee_id: addresseeId,
		status: 'pending' as const,
		message: message?.trim() || null,
		responded_at: null
	};

	const { data, error } = await supabaseAdmin
		.from('friend_requests')
		.upsert(payload, { onConflict: 'requester_id,addressee_id' })
		.select('id,requester_id,addressee_id,status,message,created_at,responded_at')
		.single();

	if (error) throw new Error(error.message);
	return data as FriendRequestRow;
}

export async function updateFriendRequestStatus(
	userId: string,
	requestId: string,
	action: 'accept' | 'decline' | 'cancel'
): Promise<FriendRequestRow> {
	const lookup = await supabaseAdmin
		.from('friend_requests')
		.select('id,requester_id,addressee_id,status,message,created_at,responded_at')
		.eq('id', requestId)
		.maybeSingle();

	if (lookup.error) throw new Error(lookup.error.message);
	if (!lookup.data) throw new Error('Friend request not found');

	const row = lookup.data as FriendRequestRow;
	if (row.requester_id !== userId && row.addressee_id !== userId) {
		throw new Error('Unauthorized');
	}

	if (action === 'cancel' && row.requester_id !== userId) {
		throw new Error('Only the requester can cancel');
	}

	if ((action === 'accept' || action === 'decline') && row.addressee_id !== userId) {
		throw new Error('Only the recipient can respond');
	}

	const nextStatus =
		action === 'accept' ? 'accepted' : action === 'decline' ? 'declined' : 'cancelled';
	const respondedAt =
		nextStatus === 'accepted' || nextStatus === 'declined'
			? new Date().toISOString()
			: row.responded_at;

	const update = await supabaseAdmin
		.from('friend_requests')
		.update({ status: nextStatus, responded_at: respondedAt })
		.eq('id', requestId)
		.select('id,requester_id,addressee_id,status,message,created_at,responded_at')
		.single();

	if (update.error) throw new Error(update.error.message);
	return update.data as FriendRequestRow;
}

export async function listFriendRequests(
	userId: string
): Promise<{ incoming: FriendRequestView[]; outgoing: FriendRequestView[] }> {
	const { data, error } = await supabaseAdmin
		.from('friend_requests')
		.select('id,requester_id,addressee_id,status,message,created_at,responded_at')
		.eq('status', 'pending')
		.or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)
		.order('created_at', { ascending: false });

	if (error) throw new Error(error.message);

	const rows = (data ?? []) as FriendRequestRow[];
	const ids = [...new Set(rows.flatMap((row) => [row.requester_id, row.addressee_id]))];
	const users = await getUserRowsByIds(ids);
	const usersById = new Map(users.map((row) => [row.id, toSocialUser(row)]));

	const incoming: FriendRequestView[] = [];
	const outgoing: FriendRequestView[] = [];

	for (const row of rows) {
		const requester = usersById.get(row.requester_id);
		const addressee = usersById.get(row.addressee_id);
		if (!requester || !addressee) continue;

		const request = {
			id: row.id,
			status: row.status,
			message: row.message,
			createdAt: row.created_at,
			respondedAt: row.responded_at,
			requester,
			addressee
		};

		if (row.addressee_id === userId) incoming.push(request);
		if (row.requester_id === userId) outgoing.push(request);
	}

	return { incoming, outgoing };
}

export async function listSocialBuckets(userId: string): Promise<SocialBuckets> {
	const [followersRes, followingRes, friendsRes] = await Promise.all([
		supabaseAdmin
			.from('user_follows')
			.select('follower_id,following_id')
			.eq('following_id', userId),
		supabaseAdmin.from('user_follows').select('follower_id,following_id').eq('follower_id', userId),
		supabaseAdmin
			.from('friend_requests')
			.select('requester_id,addressee_id,status')
			.eq('status', 'accepted')
			.or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)
	]);

	if (followersRes.error) throw new Error(followersRes.error.message);
	if (followingRes.error) throw new Error(followingRes.error.message);
	if (friendsRes.error) throw new Error(friendsRes.error.message);

	const followerIds = ((followersRes.data ?? []) as FollowRow[]).map((row) => row.follower_id);
	const followingIds = ((followingRes.data ?? []) as FollowRow[]).map((row) => row.following_id);
	const friendIds = (
		(friendsRes.data ?? []) as Array<{ requester_id: string; addressee_id: string; status: string }>
	).map((row) => (row.requester_id === userId ? row.addressee_id : row.requester_id));

	const users = await getUserRowsByIds([
		...new Set([...followerIds, ...followingIds, ...friendIds])
	]);
	const usersById = new Map(users.map((row) => [row.id, toSocialUser(row)]));

	return {
		followers: followerIds
			.map((id) => usersById.get(id))
			.filter((user): user is SocialUser => !!user),
		following: followingIds
			.map((id) => usersById.get(id))
			.filter((user): user is SocialUser => !!user),
		friends: friendIds.map((id) => usersById.get(id)).filter((user): user is SocialUser => !!user)
	};
}

export async function listMutualsAndOpponents(
	viewerId: string,
	targetUserId: string
): Promise<MutualsView> {
	const [
		viewerFollowersRes,
		viewerFollowingRes,
		targetFollowersRes,
		targetFollowingRes,
		viewerMatchesRes,
		targetMatchesRes
	] = await Promise.all([
		supabaseAdmin.from('user_follows').select('follower_id').eq('following_id', viewerId),
		supabaseAdmin.from('user_follows').select('following_id').eq('follower_id', viewerId),
		supabaseAdmin.from('user_follows').select('follower_id').eq('following_id', targetUserId),
		supabaseAdmin.from('user_follows').select('following_id').eq('follower_id', targetUserId),
		supabaseAdmin
			.from('matches')
			.select('player_a_id,player_b_id')
			.eq('status', 'finished')
			.or(`player_a_id.eq.${viewerId},player_b_id.eq.${viewerId}`)
			.limit(500),
		supabaseAdmin
			.from('matches')
			.select('player_a_id,player_b_id')
			.eq('status', 'finished')
			.or(`player_a_id.eq.${targetUserId},player_b_id.eq.${targetUserId}`)
			.limit(500)
	]);

	for (const result of [
		viewerFollowersRes,
		viewerFollowingRes,
		targetFollowersRes,
		targetFollowingRes,
		viewerMatchesRes,
		targetMatchesRes
	]) {
		if (result.error) throw new Error(result.error.message);
	}

	const viewerFollowers = new Set(
		(viewerFollowersRes.data ?? []).map((row) => row.follower_id as string)
	);
	const viewerFollowing = new Set(
		(viewerFollowingRes.data ?? []).map((row) => row.following_id as string)
	);
	const targetFollowers = new Set(
		(targetFollowersRes.data ?? []).map((row) => row.follower_id as string)
	);
	const targetFollowing = new Set(
		(targetFollowingRes.data ?? []).map((row) => row.following_id as string)
	);

	const mutualFollowerIds = intersectIds(viewerFollowers, targetFollowers).filter(
		(id) => id !== viewerId && id !== targetUserId
	);
	const mutualFollowingIds = intersectIds(viewerFollowing, targetFollowing).filter(
		(id) => id !== viewerId && id !== targetUserId
	);

	const viewerOpponents = getOpponents((viewerMatchesRes.data ?? []) as MatchRow[], viewerId);
	const targetOpponents = getOpponents((targetMatchesRes.data ?? []) as MatchRow[], targetUserId);
	const commonOpponentIds = intersectIds(viewerOpponents, targetOpponents).filter(
		(id) => id !== viewerId && id !== targetUserId
	);

	const userRows = await getUserRowsByIds([
		...new Set([...mutualFollowerIds, ...mutualFollowingIds, ...commonOpponentIds])
	]);
	const usersById = new Map(userRows.map((row) => [row.id, toSocialUser(row)]));

	return {
		mutualFollowers: mutualFollowerIds
			.map((id) => usersById.get(id))
			.filter((user): user is SocialUser => !!user),
		mutualFollowing: mutualFollowingIds
			.map((id) => usersById.get(id))
			.filter((user): user is SocialUser => !!user),
		commonOpponents: commonOpponentIds
			.map((id) => usersById.get(id))
			.filter((user): user is SocialUser => !!user)
	};
}

export async function listActiveMatchesByUser(userIds: string[]): Promise<Record<string, string>> {
	const deduped = [...new Set(userIds.filter((id) => id.length > 0))];
	if (deduped.length === 0) return {};

	const idList = deduped.join(',');
	const { data, error } = await supabaseAdmin
		.from('matches')
		.select('id,status,player_a_id,player_b_id')
		.in('status', ['running'])
		.or(`player_a_id.in.(${idList}),player_b_id.in.(${idList})`);

	if (error) throw new Error(error.message);

	const runningRows = (data ?? []) as ActiveMatchRow[];
	if (runningRows.length === 0) return {};

	const runningMatchIds = runningRows.map((row) => row.id);
	const [resultsRes, matchEndRes] = await Promise.all([
		supabaseAdmin.from('match_results').select('match_id').in('match_id', runningMatchIds),
		supabaseAdmin
			.from('match_events')
			.select('match_id')
			.eq('event_type', 'matchEnd')
			.in('match_id', runningMatchIds)
	]);

	if (resultsRes.error) throw new Error(resultsRes.error.message);
	if (matchEndRes.error) throw new Error(matchEndRes.error.message);

	const terminalMatchIds = new Set<string>([
		...((resultsRes.data ?? []) as MatchTerminalRow[]).map((row) => row.match_id),
		...((matchEndRes.data ?? []) as MatchTerminalRow[]).map((row) => row.match_id)
	]);

	const activeRows = runningRows
		.filter((row) => !terminalMatchIds.has(row.id))
		.sort((a, b) => (a.status === b.status ? 0 : a.status === 'running' ? -1 : 1));
	const byUser: Record<string, string> = {};

	for (const row of activeRows) {
		if (!byUser[row.player_a_id]) byUser[row.player_a_id] = row.id;
		if (row.player_b_id && !byUser[row.player_b_id]) byUser[row.player_b_id] = row.id;
	}

	return byUser;
}

export async function removeFriend(userId: string, friendId: string): Promise<void> {
	const { error } = await supabaseAdmin
		.from('friend_requests')
		.delete()
		.or(
			`and(requester_id.eq.${userId},addressee_id.eq.${friendId}),and(requester_id.eq.${friendId},addressee_id.eq.${userId})`
		)
		.eq('status', 'accepted');

	if (error) throw new Error(error.message);
}
