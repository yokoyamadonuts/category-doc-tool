#!/bin/sh
# Never answers and ignores SIGTERM. An ignored signal stays ignored across exec,
# so sleep (same pid) ignores it too; only SIGKILL stops it.
trap '' TERM
exec sleep 60
