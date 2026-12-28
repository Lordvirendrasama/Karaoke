import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

function extractVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (YOUTUBE_ID_REGEX.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const host = url.hostname.replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0];
      return id && YOUTUBE_ID_REGEX.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      const v = url.searchParams.get('v');
      if (v && YOUTUBE_ID_REGEX.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts.length >= 2 && ['embed', 'shorts', 'live'].includes(parts[0])) {
        return YOUTUBE_ID_REGEX.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function downloadWithYtDlp(videoId: string, outputPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const url = `https://www.youtube.com/watch?v=${videoId}`;
    const args = [
      '--no-playlist',
      '-f',
      'best[ext=mp4][height<=1080]/best[ext=mp4]/best',
      '-o',
      outputPath,
      url,
    ];

    const proc = spawn('yt-dlp', args, { windowsHide: true });
    let stderr = '';

    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    proc.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') {
        reject(
          new Error(
            'yt-dlp is not installed. Run "winget install yt-dlp.yt-dlp" in PowerShell and restart the dev server.'
          )
        );
      } else {
        reject(err);
      }
    });

    proc.on('close', (code) => {
      if (code === 0 && fs.existsSync(outputPath)) {
        resolve();
      } else {
        reject(new Error(stderr.trim() || `yt-dlp exited with code ${code}`));
      }
    });
  });
}

export function ytdlpPlugin(): Plugin {
  const downloadsDir = path.resolve(process.cwd(), 'downloads');

  return {
    name: 'karaoke-ytdlp-middleware',
    configureServer(server) {
      // Serve downloaded MP4s with HTTP Range support for smooth <video> playback
      server.middlewares.use('/downloads', (req, res, next) => {
        const rawName = (req.url || '').split('?')[0].replace(/^\/+/, '');
        if (!rawName || rawName.includes('..') || rawName.includes('/')) {
          next();
          return;
        }
        const filePath = path.join(downloadsDir, rawName);
        if (!fs.existsSync(filePath)) {
          res.statusCode = 404;
          res.end('Not found');
          return;
        }

        const stat = fs.statSync(filePath);
        const total = stat.size;
        const range = req.headers.range;

        res.setHeader('Content-Type', 'video/mp4');
        res.setHeader('Accept-Ranges', 'bytes');

        if (range) {
          const match = /bytes=(\d+)-(\d*)/.exec(range);
          const start = match ? parseInt(match[1], 10) : 0;
          const end = match && match[2] ? parseInt(match[2], 10) : total - 1;
          res.statusCode = 206;
          res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
          res.setHeader('Content-Length', String(end - start + 1));
          fs.createReadStream(filePath, { start, end }).pipe(res);
        } else {
          res.statusCode = 200;
          res.setHeader('Content-Length', String(total));
          fs.createReadStream(filePath).pipe(res);
        }
      });

      server.middlewares.use('/api/download-youtube', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }

        let body = '';
        req.on('data', (chunk: Buffer) => {
          body += chunk.toString();
        });

        req.on('end', async () => {
          res.setHeader('Content-Type', 'application/json');
          try {
            const parsed = JSON.parse(body || '{}') as { urlOrId?: string };
            const videoId = extractVideoId(parsed.urlOrId || '');
            if (!videoId) {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: 'Invalid YouTube URL or video ID.' }));
              return;
            }

            fs.mkdirSync(downloadsDir, { recursive: true });
            const fileName = `${videoId}.mp4`;
            const outputPath = path.join(downloadsDir, fileName);

            if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 0) {
              res.statusCode = 200;
              res.end(
                JSON.stringify({
                  ok: true,
                  videoId,
                  localUrl: `/downloads/${fileName}`,
                  fileName,
                  cached: true,
                })
              );
              return;
            }

            await downloadWithYtDlp(videoId, outputPath);

            res.statusCode = 200;
            res.end(
              JSON.stringify({
                ok: true,
                videoId,
                localUrl: `/downloads/${fileName}`,
                fileName,
                cached: false,
              })
            );
          } catch (err) {
            res.statusCode = 500;
            res.end(
              JSON.stringify({
                error: err instanceof Error ? err.message : 'Download failed',
              })
            );
          }
        });
      });
    },
  };
}
