import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { RequestHandler } from './$types.js';

const MUSIC_FILE_CANDIDATES = [
  join(process.cwd(), 'src', 'lib', 'assets', 'Music', 'music.mp3'),
  join(process.cwd(), 'static', 'Music', 'music.mp3')
];

async function loadMusicBytes(): Promise<Uint8Array | null> {
  for (const filePath of MUSIC_FILE_CANDIDATES) {
    try {
      return await readFile(filePath);
    } catch {
    }
  }
  return null;
}

export const GET: RequestHandler = async () => {
  const bytes = await loadMusicBytes();
  if (!bytes) {
    return new Response('music.mp3 not found', { status: 404 });
  }

  return new Response(Uint8Array.from(bytes), {
    headers: {
      'Content-Type': 'audio/mpeg',
      'Cache-Control': 'no-store, max-age=0, must-revalidate'
    }
  });
};
