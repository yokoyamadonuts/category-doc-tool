#!/bin/sh
# Reads all of stdin, then dies with a non-zero exit code.
cat > /dev/null
echo "fake catdoc-verify crashed" >&2
exit 3
