# Video Downloader Backend (Whitelist-enabled)

This backend only allows downloads from configured allowed hosts or extractors.
Files:
- server.js
- package.json
- Dockerfile
- allowed_hosts.json

Deploy: Push to GitHub and connect to Render (Docker environment recommended).

Frontend example (replace URL):
```js
await fetch("https://YOUR_BACKEND_URL/download", {
  method: "POST",
  headers: {"Content-Type":"application/json"},
  body: JSON.stringify({ url: videoURL, quality: "mp4_720p" })
});
```