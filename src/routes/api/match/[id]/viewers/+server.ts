import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { addViewer, removeViewer, getViewerCount } from '$lib/server/viewer';

let sessionCookieValue = '';

export const POST: RequestHandler = async ({ params, locals, request, cookies }) => {
  const matchId = params.id;
  const action = new URL(request.url).searchParams.get('action');

  if (action === 'join') {
    const sessionId = crypto.randomUUID();
    const userId = locals.user?.id ?? null;
    addViewer(matchId, sessionId, userId);

    // Set secure session cookie
    cookies.set('viewer_session', sessionId, {
      path: `/match/${matchId}`,
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      maxAge: 30 * 60 // 30 minutes
    });

    return json({ sessionId, viewerCount: getViewerCount(matchId) });
  }

  if (action === 'leave') {
    const sessionId = cookies.get('viewer_session');
    if (sessionId) {
      removeViewer(sessionId);
      cookies.delete('viewer_session', { path: `/match/${matchId}` });
    }
    return json({ success: true });
  }

  if (action === 'count') {
    const count = getViewerCount(matchId);
    return json({ viewerCount: count });
  }

  return json({ error: 'Invalid action' }, { status: 400 });
};
