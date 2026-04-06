// WebSocket-like SSE hub for real-time chat message delivery
// Manages user connections and broadcasts messages to conversation participants

import type { ChatMessage } from '$lib/server/chat.js';

type ChatConnection = {
	userId: string;
	controller: ReadableStreamDefaultController<string>;
	conversationIds: Set<string>;
	connectedAt: number;
};

export type ChatEvent =
	| { type: 'message'; message: ChatMessage }
	| { type: 'typing'; conversationId: string; userId: string; userName: string }
	| { type: 'read'; conversationId: string; userId: string; messageIds: string[] }
	| { type: 'connected'; conversationIds: string[] };

const userConnections = new Map<string, Set<ChatConnection>>();
const conversationSubscribers = new Map<string, Set<ChatConnection>>();

function sendToConnection(conn: ChatConnection, event: ChatEvent): boolean {
	try {
		conn.controller.enqueue(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
		return true;
	} catch {
		return false;
	}
}

export function addChatConnection(
	userId: string,
	controller: ReadableStreamDefaultController<string>,
	conversationIds: string[]
): ChatConnection {
	const conn: ChatConnection = {
		userId,
		controller,
		conversationIds: new Set(conversationIds),
		connectedAt: Date.now()
	};

	let userConns = userConnections.get(userId);
	if (!userConns) {
		userConns = new Set();
		userConnections.set(userId, userConns);
	}
	userConns.add(conn);

	for (const convId of conversationIds) {
		let subs = conversationSubscribers.get(convId);
		if (!subs) {
			subs = new Set();
			conversationSubscribers.set(convId, subs);
		}
		subs.add(conn);
	}

	sendToConnection(conn, { type: 'connected', conversationIds });
	return conn;
}

export function removeChatConnection(conn: ChatConnection): void {
	const userConns = userConnections.get(conn.userId);
	if (userConns) {
		userConns.delete(conn);
		if (userConns.size === 0) userConnections.delete(conn.userId);
	}

	for (const convId of conn.conversationIds) {
		const subs = conversationSubscribers.get(convId);
		if (subs) {
			subs.delete(conn);
			if (subs.size === 0) conversationSubscribers.delete(convId);
		}
	}
}

export function subscribeToConversation(conn: ChatConnection, conversationId: string): void {
	if (conn.conversationIds.has(conversationId)) return;
	conn.conversationIds.add(conversationId);

	let subs = conversationSubscribers.get(conversationId);
	if (!subs) {
		subs = new Set();
		conversationSubscribers.set(conversationId, subs);
	}
	subs.add(conn);
}

export function broadcastMessage(message: ChatMessage): void {
	const subs = conversationSubscribers.get(message.conversationId);
	if (!subs) return;

	const event: ChatEvent = { type: 'message', message };
	const dead: ChatConnection[] = [];

	for (const conn of subs) {
		if (!sendToConnection(conn, event)) dead.push(conn);
	}

	for (const conn of dead) removeChatConnection(conn);
}

export function broadcastTyping(conversationId: string, userId: string, userName: string): void {
	const subs = conversationSubscribers.get(conversationId);
	if (!subs) return;

	const event: ChatEvent = { type: 'typing', conversationId, userId, userName };
	const dead: ChatConnection[] = [];

	for (const conn of subs) {
		if (conn.userId === userId) continue;
		if (!sendToConnection(conn, event)) dead.push(conn);
	}

	for (const conn of dead) removeChatConnection(conn);
}

export function broadcastRead(conversationId: string, userId: string, messageIds: string[]): void {
	const subs = conversationSubscribers.get(conversationId);
	if (!subs) return;

	const event: ChatEvent = { type: 'read', conversationId, userId, messageIds };
	const dead: ChatConnection[] = [];

	for (const conn of subs) {
		if (conn.userId === userId) continue;
		if (!sendToConnection(conn, event)) dead.push(conn);
	}

	for (const conn of dead) removeChatConnection(conn);
}

export function isUserOnline(userId: string): boolean {
	const conns = userConnections.get(userId);
	return !!conns && conns.size > 0;
}

export function getOnlineUsersInConversation(conversationId: string): string[] {
	const subs = conversationSubscribers.get(conversationId);
	if (!subs) return [];
	return [...new Set([...subs].map((c) => c.userId))];
}
