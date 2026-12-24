if status is-interactive
    starship init fish | source
    zoxide init fish | source
    fzf --fish | source

    alias ls 'eza --icons'
    alias ll 'eza -l --icons --git'
    alias la 'eza -la --icons --git'
    alias cat 'bat'

    # Syntax colors (same palette as the bar and kitty)
end
