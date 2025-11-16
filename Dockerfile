FROM node:18-bullseye

RUN apt-get update && apt-get install -y python3 python3-pip ffmpeg && \
    pip3 install --upgrade yt-dlp && \
    apt-get clean && rm -rf /var/lib/apt/lists/*

WORKDIR /usr/src/app
COPY package.json package-lock.json* ./
RUN npm install --production
COPY . .
RUN mkdir -p /usr/src/app/temp

ENV PORT 3000
EXPOSE 3000
CMD ["node", "server.js"]