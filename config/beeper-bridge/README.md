# Beeper bridge

Small local proxy that lets Claude reach Beeper Desktop's MCP server through a Tailscale Funnel.
It listens on 127.0.0.1:8787 only and forwards to Beeper Desktop at 127.0.0.1:23373.

Secrets are **not** in this repo. They live in `~/.config/beeper-bridge` (`secret` and `token`, readable only by you). Keep a copy in 1Password.

## Restore on a new Mac

```sh
mkdir -p ~/code/beeper-bridge ~/.config/beeper-bridge
cp ~/.dotfiles/config/beeper-bridge/bridge.py ~/code/beeper-bridge/
cp ~/.dotfiles/config/beeper-bridge/com.francescoronel.beeper-bridge.plist ~/Library/LaunchAgents/
# add the secret and token files from 1Password, then:
chmod 600 ~/.config/beeper-bridge/*
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.francescoronel.beeper-bridge.plist
```
