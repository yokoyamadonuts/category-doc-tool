#!/bin/sh
# Never answers. exec keeps the same pid, so killing that pid stops the hang.
exec sleep 60
