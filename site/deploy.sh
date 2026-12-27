#!/bin/bash
# 一键部署 story.shipei.wang：Mac 经 SSH 发布到 V1（8.133.23.166，Apache）；服务器上直接复制。
set -euo pipefail
cd "$(dirname "$0")"
node build.js
if [ "$(uname -s)" = Darwin ]; then
  rsync -az --delete \
    --exclude='.well-known' \
    -e 'ssh -o BatchMode=yes -o ConnectTimeout=15' \
    index.html book.html stories.js film-data.js media \
    "${STORY_DEPLOY_HOST:-v1}:/var/www/story/"
  echo "已部署到 V1 /var/www/story"
else
  mkdir -p /var/www/story
  cp index.html book.html stories.js film-data.js /var/www/story/
  rsync -a --delete media/ /var/www/story/media/
  echo "已部署到 /var/www/story"
fi
