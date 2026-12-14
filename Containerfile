FROM docker.io/library/node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server.js auth.js network.js ./
COPY public ./public
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3174 DATA_DIR=/data
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3174
CMD ["node", "server.js"]
