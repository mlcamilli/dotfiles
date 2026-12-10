typeset -U path PATH
path=(/usr/local/go/bin $HOME/.local/bin $HOME/.local/share/mise/shims $path /snap/bin)
export PATH

# Machine/employer-specific values (not in this public repo), e.g.:
#   export HERDR_FEED_GH_ORG=...            # herdr-feed: GitHub org to scope PRs to
#   export HERDR_FEED_LINEAR_OP_REF=op://...  # herdr-feed: 1Password ref for the Linear key
#   export UG_CLAUDE_PROVIDER=...           # .zshrc claude(): Unity Gateway provider
[[ -r $HOME/.zshenv.local ]] && source $HOME/.zshenv.local
