// Client-side store for real-time chat and challenge notifications
// Manages SSE connections and provides reactive state for UI components

import type { ChatMessage } from '$lib/server/chat.js';
import type { DbChallenge } from '$lib/server/challenge/dbChallenges.js';

export type RealTimeState = {
	chatMessages: Map<string, ChatMessage[]>;
	pendingChallenges: { incoming: DbChallenge[]; outgoing: DbChallenge[] };
	unreadCount: number;
	connected: boolean;
};

let state = $state<RealTimeState>({
	chatMessages: new Map(),
	pendingChallenges: { incoming: [], outgoing: [] },
	unreadCount: 0,
	connected: false
});

let chatSource: EventSource | null = null;
let challengeSource: EventSource | null = null;
let onChatMessage: ((msg: ChatMessage) => void) | null = null;
let onChallengeEvent:
	| ((event: {
			type: string;
			challengeId?: string;
			matchId?: string;
			challenge?: DbChallenge;
	  }) => void)
	| null = null;

export function getRealTimeState(): RealTimeState {
	return state;
}

export function setOnChatMessage(callback: (msg: ChatMessage) => void) {
	onChatMessage = callback;
}

export function setOnChallengeEvent(
	callback: (event: {
		type: string;
		challengeId?: string;
		matchId?: string;
		challenge?: DbChallenge;
	}) => void
) {
	onChallengeEvent = callback;
}

export function connectChat(): void {
	if (chatSource) return;
	chatSource = new EventSource('/api/chat/stream');

	chatSource.addEventListener('connected', () => {
		state.connected = true;
	});

	chatSource.addEventListener('message', (e) => {
		const data = JSON.parse(e.data) as { type: string; message: ChatMessage };
		if (data.type === 'message' && data.message) {
			const convId = data.message.conversationId;
			const existing = state.chatMessages.get(convId) ?? [];
			state.chatMessages.set(convId, [...existing, data.message]);
			state.unreadCount++;
			onChatMessage?.(data.message);
		}
	});

	chatSource.onerror = () => {
		state.connected = false;
		chatSource?.close();
		chatSource = null;
		setTimeout(connectChat, 5000);
	};
}

export function disconnectChat(): void {
	chatSource?.close();
	chatSource = null;
	state.connected = false;
}

export function connectChallenges(): void {
	if (challengeSource) return;
	challengeSource = new EventSource('/api/challenge/stream');

	const handleEvent = (eventType: string) => (e: MessageEvent) => {
		const data = JSON.parse(e.data) as {
			type: string;
			challengeId?: string;
			matchId?: string;
			challenge?: DbChallenge;
		};
		onChallengeEvent?.({ ...data, type: eventType });

		if (eventType === 'challenge_received' && data.challenge) {
			state.pendingChallenges.incoming = [...state.pendingChallenges.incoming, data.challenge];
		} else if (
			[
				'challenge_accepted',
				'challenge_declined',
				'challenge_expired',
				'challenge_cancelled'
			].includes(eventType)
		) {
			state.pendingChallenges.incoming = state.pendingChallenges.incoming.filter(
				(c) => c.id !== data.challengeId
			);
			state.pendingChallenges.outgoing = state.pendingChallenges.outgoing.filter(
				(c) => c.id !== data.challengeId
			);
		}
	};

	challengeSource.addEventListener('challenge_received', handleEvent('challenge_received'));
	challengeSource.addEventListener('challenge_accepted', handleEvent('challenge_accepted'));
	challengeSource.addEventListener('challenge_declined', handleEvent('challenge_declined'));
	challengeSource.addEventListener('challenge_expired', handleEvent('challenge_expired'));
	challengeSource.addEventListener('challenge_cancelled', handleEvent('challenge_cancelled'));

	challengeSource.onerror = () => {
		challengeSource?.close();
		challengeSource = null;
		setTimeout(connectChallenges, 5000);
	};
}

export function disconnectChallenges(): void {
	challengeSource?.close();
	challengeSource = null;
}

export function addMessageToConversation(convId: string, message: ChatMessage): void {
	const existing = state.chatMessages.get(convId) ?? [];
	state.chatMessages.set(convId, [...existing, message]);
}

export function getMessagesForConversation(convId: string): ChatMessage[] {
	return state.chatMessages.get(convId) ?? [];
}

export function clearUnread(): void {
	state.unreadCount = 0;
}

export function setPendingChallenges(challenges: {
	incoming: DbChallenge[];
	outgoing: DbChallenge[];
}): void {
	state.pendingChallenges = challenges;
}
