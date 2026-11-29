#!/bin/sh
# Reads all of stdin, then reports an unreadable input like the real one.
cat > /dev/null
printf '%s' '{"error":"categories[0].morphisms[0].identity: expected boolean"}'
