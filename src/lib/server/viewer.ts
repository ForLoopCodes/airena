// Track and manage active viewers for each match
type ViewerSession = {
  id: string;
  matchId: string;
  userId: string | null;
  joinedAt: number;
};

const viewers = new Map<string, Set<ViewerSession>>();
const sessions = new Map<string, ViewerSession>();

export function addViewer(matchId: string, sessionId: string, userId: string | null): ViewerSession {
  const session: ViewerSession = {
    id: sessionId,
    matchId,
    userId,
    joinedAt: Date.now()
  };
  sessions.set(sessionId, session);

  if (!viewers.has(matchId)) {
    viewers.set(matchId, new Set());
  }
  viewers.get(matchId)!.add(session);
  return session;
}

export function removeViewer(sessionId: string): void {
  const session = sessions.get(sessionId);
  if (!session) return;

  const matchViewers = viewers.get(session.matchId);
  if (matchViewers) {
    matchViewers.delete(session);
    if (matchViewers.size === 0) {
      viewers.delete(session.matchId);
    }
  }
  sessions.delete(sessionId);
}

export function getViewerCount(matchId: string): number {
  return viewers.get(matchId)?.size ?? 0;
}

export function getViewers(matchId: string): ViewerSession[] {
  return Array.from(viewers.get(matchId) ?? []);
}

export function cleanupStaleSessions(maxAgeMs: number = 30 * 60 * 1000): void {
  const now = Date.now();
  const staleSessionIds: string[] = [];

  sessions.forEach((session, id) => {
    if (now - session.joinedAt > maxAgeMs) {
      staleSessionIds.push(id);
    }
  });

  staleSessionIds.forEach((id) => removeViewer(id));
}
