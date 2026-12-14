#!/bin/bash
# Instala comandos y agentes del loop en la configuracion global de OpenCode.
set -e
DEST="$HOME/.config/opencode"
mkdir -p "$DEST/commands" "$DEST/agents"
cp commands/*.md "$DEST/commands/"
cp agents/*.md "$DEST/agents/"
echo "Comandos y agentes instalados en $DEST"
echo "Falta: fusionar config/opencode.mac.json en $DEST/opencode.json"
echo "reemplazando TU_USUARIO por tu usuario, y reiniciar OpenCode."
