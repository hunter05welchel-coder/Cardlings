#!/bin/sh
# The ONLY way a build reaches the live site: checks must pass first.
# usage: ./ship.sh "what changed"
set -e
[ -n "$1" ] || { echo "need a message"; exit 1; }
npm run check
rm -rf docs && mkdir docs && cp -r dist/* docs/ && touch docs/.nojekyll
git add -A
git -c user.name="Claude" -c user.email="noreply@anthropic.com" commit -q -m "$1

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" || echo "nothing new to commit"
git -c push.negotiate=true push origin main
git branch -D gh-pages -q 2>/dev/null || true
git subtree split --prefix docs -b gh-pages >/dev/null
git push -f origin gh-pages
echo "SHIPPED v$(node -p "require('./package.json').version")"
