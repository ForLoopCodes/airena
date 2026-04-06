// Server-side chat logic for real-time messaging between friends
// Handles conversation management, message sending, and unread counts

import { supabaseAdmin } from '$lib/server/supabase.js';

export type ChatMessage = {
	id: string;
	conversationId: string;
	senderId: string;
	senderName: string;
	content: string;
	readAt: string | null;
	createdAt: string;
};

export type Conversation = {
	id: string;
	partnerId: string;
	partnerName: string;
	partnerAvatar: string | null;
	lastMessageAt: string;
	unreadCount: number;
	lastMessage: string | null;
};

type ConversationRow = {
	id: string;
	participant_a: string;
	participant_b: string;
	last_message_at: string;
};

type MessageRow = {
	id: string;
	conversation_id: string;
	sender_id: string;
	content: string;
	read_at: string | null;
	created_at: string;
};

type UserRow = { id: string; display_name: string | null; avatar_url: string | null };

async function areFriends(userA: string, userB: string): Promise<boolean> {
	const { data } = await supabaseAdmin
		.from('friend_requests')
		.select('id')
		.eq('status', 'accepted')
		.or(
			`and(requester_id.eq.${userA},addressee_id.eq.${userB}),and(requester_id.eq.${userB},addressee_id.eq.${userA})`
		)
		.limit(1);
	return (data?.length ?? 0) > 0;
}

export async function getOrCreateConversation(userId: string, partnerId: string): Promise<string> {
	if (userId === partnerId) throw new Error('Cannot chat with yourself');
	if (!(await areFriends(userId, partnerId))) throw new Error('Can only chat with friends');

	const { data, error } = await supabaseAdmin.rpc('get_or_create_conversation', {
		user_a: userId,
		user_b: partnerId
	});
	if (error) throw new Error(error.message);
	return data as string;
}

export async function listConversations(userId: string): Promise<Conversation[]> {
	const { data, error } = await supabaseAdmin
		.from('chat_conversations')
		.select('id,participant_a,participant_b,last_message_at')
		.or(`participant_a.eq.${userId},participant_b.eq.${userId}`)
		.order('last_message_at', { ascending: false })
		.limit(50);

	if (error) throw new Error(error.message);
	const rows = (data ?? []) as ConversationRow[];
	if (rows.length === 0) return [];

	const partnerIds = rows.map((r) =>
		r.participant_a === userId ? r.participant_b : r.participant_a
	);
	const convIds = rows.map((r) => r.id);

	const [usersRes, unreadRes, lastMsgRes] = await Promise.all([
		supabaseAdmin.from('users').select('id,display_name,avatar_url').in('id', partnerIds),
		supabaseAdmin
			.from('chat_messages')
			.select('conversation_id')
			.in('conversation_id', convIds)
			.neq('sender_id', userId)
			.is('read_at', null),
		supabaseAdmin
			.from('chat_messages')
			.select('conversation_id,content')
			.in('conversation_id', convIds)
			.order('created_at', { ascending: false })
	]);

	const usersById = new Map((usersRes.data ?? []).map((u) => [(u as UserRow).id, u as UserRow]));
	const unreadByConv = new Map<string, number>();
	for (const msg of (unreadRes.data ?? []) as Array<{ conversation_id: string }>) {
		unreadByConv.set(msg.conversation_id, (unreadByConv.get(msg.conversation_id) ?? 0) + 1);
	}
	const lastMsgByConv = new Map<string, string>();
	for (const msg of (lastMsgRes.data ?? []) as Array<{
		conversation_id: string;
		content: string;
	}>) {
		if (!lastMsgByConv.has(msg.conversation_id))
			lastMsgByConv.set(msg.conversation_id, msg.content);
	}

	return rows.map((row) => {
		const partnerId = row.participant_a === userId ? row.participant_b : row.participant_a;
		const partner = usersById.get(partnerId);
		return {
			id: row.id,
			partnerId,
			partnerName: partner?.display_name?.trim() || partnerId.slice(0, 8),
			partnerAvatar: partner?.avatar_url ?? null,
			lastMessageAt: row.last_message_at,
			unreadCount: unreadByConv.get(row.id) ?? 0,
			lastMessage: lastMsgByConv.get(row.id) ?? null
		};
	});
}

export async function getMessages(
	userId: string,
	conversationId: string,
	limit = 50,
	before?: string
): Promise<ChatMessage[]> {
	const { data: conv } = await supabaseAdmin
		.from('chat_conversations')
		.select('participant_a,participant_b')
		.eq('id', conversationId)
		.maybeSingle();

	if (!conv) throw new Error('Conversation not found');
	const c = conv as { participant_a: string; participant_b: string };
	if (c.participant_a !== userId && c.participant_b !== userId)
		throw new Error('Not a participant');

	let query = supabaseAdmin
		.from('chat_messages')
		.select('id,conversation_id,sender_id,content,read_at,created_at')
		.eq('conversation_id', conversationId)
		.order('created_at', { ascending: false })
		.limit(limit);

	if (before) query = query.lt('created_at', before);

	const { data, error } = await query;
	if (error) throw new Error(error.message);

	const rows = (data ?? []) as MessageRow[];
	const senderIds = [...new Set(rows.map((r) => r.sender_id))];
	const { data: users } = await supabaseAdmin
		.from('users')
		.select('id,display_name')
		.in('id', senderIds);
	const usersById = new Map((users ?? []).map((u) => [(u as UserRow).id, u as UserRow]));

	return rows.reverse().map((row) => ({
		id: row.id,
		conversationId: row.conversation_id,
		senderId: row.sender_id,
		senderName: usersById.get(row.sender_id)?.display_name?.trim() || row.sender_id.slice(0, 8),
		content: row.content,
		readAt: row.read_at,
		createdAt: row.created_at
	}));
}

export async function sendMessage(
	userId: string,
	conversationId: string,
	content: string
): Promise<ChatMessage> {
	const trimmed = content.trim();
	if (!trimmed || trimmed.length > 2000) throw new Error('Invalid message length');

	const { data: conv } = await supabaseAdmin
		.from('chat_conversations')
		.select('participant_a,participant_b')
		.eq('id', conversationId)
		.maybeSingle();

	if (!conv) throw new Error('Conversation not found');
	const c = conv as { participant_a: string; participant_b: string };
	if (c.participant_a !== userId && c.participant_b !== userId)
		throw new Error('Not a participant');

	const { data, error } = await supabaseAdmin
		.from('chat_messages')
		.insert({ conversation_id: conversationId, sender_id: userId, content: trimmed })
		.select('id,conversation_id,sender_id,content,read_at,created_at')
		.single();

	if (error) throw new Error(error.message);
	const row = data as MessageRow;

	const { data: user } = await supabaseAdmin
		.from('users')
		.select('display_name')
		.eq('id', userId)
		.maybeSingle();

	return {
		id: row.id,
		conversationId: row.conversation_id,
		senderId: row.sender_id,
		senderName: (user as UserRow | null)?.display_name?.trim() || userId.slice(0, 8),
		content: row.content,
		readAt: row.read_at,
		createdAt: row.created_at
	};
}

export async function markMessagesRead(userId: string, conversationId: string): Promise<number> {
	const { data } = await supabaseAdmin
		.from('chat_messages')
		.update({ read_at: new Date().toISOString() })
		.eq('conversation_id', conversationId)
		.neq('sender_id', userId)
		.is('read_at', null)
		.select('id');

	return data?.length ?? 0;
}

export async function getUnreadCount(userId: string): Promise<number> {
	const { data: convs } = await supabaseAdmin
		.from('chat_conversations')
		.select('id')
		.or(`participant_a.eq.${userId},participant_b.eq.${userId}`);

	if (!convs?.length) return 0;
	const convIds = (convs as Array<{ id: string }>).map((c) => c.id);

	const { count } = await supabaseAdmin
		.from('chat_messages')
		.select('id', { count: 'exact', head: true })
		.in('conversation_id', convIds)
		.neq('sender_id', userId)
		.is('read_at', null);

	return count ?? 0;
}
