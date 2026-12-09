#!/bin/sh
# check, then copy the build into docs/ (the live site)
set -e
npm run check
rm -rf docs && mkdir docs && cp -r dist/* docs/ && touch docs/.nojekyll
