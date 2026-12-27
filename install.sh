#!/bin/bash
# Copies the plugin into Resolve's plugin folder. That folder belongs to the system, so the first time macOS asks for your password.
set -e
id=com.shotbyben.soundlibrary
bmd="/Library/Application Support/Blackmagic Design/DaVinci Resolve"
src="$(cd "$(dirname "$0")" && pwd)/plugin/$id"; dst="$bmd/Workflow Integration Plugins/$id"
node="$bmd/Developer/Workflow Integrations/Examples/SamplePlugin/WorkflowIntegration.node"
[ -f "$node" ] || { echo "Blackmagic's connector was not found. This plugin needs DaVinci Resolve Studio 19.0.2 or later."; exit 1; }
if [ ! -d "$dst" ]; then sudo mkdir -p "$dst"; sudo chown "$(id -un)":staff "$dst"; fi   # yours afterwards, so updates need no password
rsync -a --delete --exclude .DS_Store --exclude WorkflowIntegration.node "$src/" "$dst/"
cp "$node" "$dst/"
echo "Installed. Restart Resolve, then open Workspace > Workflow Integrations > Sound Library."
