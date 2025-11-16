import express from "express";
import cors from "cors";
import fs from "fs-extra";
import path from "path";
import { URL } from "url";
import ytdlpExec from "yt-dlp-exec";
import rateLimit from "express-rate-limit";
import { spawn } from "child_process";

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3000;
const tempDir = path.join(process.cwd(), "temp");
await fs.ensureDir(tempDir);

// load allowed hosts from file
let ALLOWED_HOSTS = [];
let ALLOWED_EXTRACTORS = [];
try {
  const cfg = await fs.readJson(path.join(process.cwd(), "allowed_hosts.json"));
  ALLOWED_HOSTS = cfg.allowed_hosts || [];
  ALLOWED_EXTRACTORS = cfg.allowed_extractors || [];
} catch (e) {
  console.warn("Could not read allowed_hosts.json, using empty lists");
}

function hostAllowed(hostname) {
  if (!hostname) return false;
  const h = hostname.toLowerCase();
  return ALLOWED_HOSTS.some(allowed => h === allowed || h.endsWith("." + allowed));
}

async function probeExtractor(url) {
  try {
    const out = await ytdlpExec.raw([url, "--no-playlist", "--dump-json", "--skip-download", "-o", "%(id)s"]);
    const lines = out.trim().split("\n").filter(Boolean);
    const last = lines[lines.length - 1];
    const obj = JSON.parse(last);
    return obj.extractor || null;
  } catch (e) {
    console.warn("yt-dlp probe failed:", e?.message || e);
    return null;
  }
}

// basic rate limit
app.use(rateLimit({
  windowMs: 60_000,
  max: 10,
  message: "Too many requests - try later"
}));

const formatMap = {
  low: 'best[height<=240]+bestaudio/best',
  mp4_360p: 'best[height<=360]+bestaudio/best',
  mp4_480p: 'best[height<=480]+bestaudio/best',
  mp4_720p: 'best[height<=720]+bestaudio/best',
  mp4_1080p: 'best[height<=1080]+bestaudio/best',
  mp4_4k: 'best[height<=2160]+bestaudio/best',
  mp4_8k: 'best[height<=4320]+bestaudio/best',
  best: 'bestvideo+bestaudio/best',
  mp3: 'bestaudio'
};

function sanitizeFilename(name) {
  return name.replace(/[<>:"/\\|?*]+/g, '_').slice(0,200);
}

app.post("/download", async (req, res) => {
  try {
    const { url, quality = "best" } = req.body;
    if (!url) return res.status(400).send("Missing url");

    let hostname;
    try {
      hostname = new URL(url).hostname;
    } catch (e) {
      return res.status(400).send("Invalid URL");
    }

    if (!hostAllowed(hostname)) {
      // try probe
      const extractor = await probeExtractor(url);
      if (!extractor || !ALLOWED_EXTRACTORS.includes(extractor)) {
        return res.status(403).send("Downloads from this site are not allowed.");
      }
    }

    const formatSelector = formatMap[quality] || formatMap.best;

    // attempt streaming
    let filename = `video_${Date.now()}.mp4`;
    try {
      const outName = await ytdlpExec.raw([url, '--no-playlist', '--get-filename', '-o', '%(title)s.%(ext)s']);
      filename = sanitizeFilename(outName.trim().split('\n').slice(-1)[0]);
    } catch (e) {}

    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Type', 'application/octet-stream');

    const args = ['--no-playlist', '-f', formatSelector, url, '-o', '-'];
    const child = spawn('yt-dlp', args, { stdio: ['ignore', 'pipe', 'pipe'] });

    child.stdout.pipe(res);
    let stderr = '';
    child.stderr.on('data', (d) => { stderr += d.toString(); });

    child.on('error', (err) => {
      console.error('yt-dlp spawn error', err);
      if (!res.headersSent) res.status(500).send('Download failed');
    });

    child.on('close', (code) => {
      if (code !== 0) {
        console.warn('yt-dlp exited non-zero', code, stderr.slice(-1000));
        if (!res.writableEnded) {
          try { res.end(); } catch(e){}
        }
      }
    });

    req.on('close', () => {
      if (!child.killed) child.kill('SIGTERM');
    });

  } catch (err) {
    console.error('Server error', err);
    res.status(500).send('Server error');
  }
});

app.get("/", (req,res) => res.send("Backend running with whitelist"));

app.listen(PORT, () => console.log(`Listening ${PORT}`));