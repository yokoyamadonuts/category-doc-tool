#!/bin/sh
# Reads all of stdin, then is killed by SIGKILL without writing anything.
cat > /dev/null
kill -KILL $$
