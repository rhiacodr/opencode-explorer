# Demo GIF for the README.
#
# Requirements: brew install vhs, and a throwaway git repo with staged,
# unstaged, and untracked changes plus an existing OpenCode session (the tape
# resumes it with `opencode -c`). The plugin keybind is set to ctrl+g for the
# recording; adjust the keystrokes if yours differs.
#
#   vhs docs/demo.tape

Output docs/demo.gif

Set FontSize 16
Set Width 1200
Set Height 700
Set Padding 20
Set Theme "Catppuccin Mocha"

Type "opencode -c"
Enter
Sleep 10s

# Open the panel.
Ctrl+G
Sleep 3s

# Changes view: select a changed file and open its diff.
Tab
Sleep 2s
Type "j"
Sleep 800ms
Enter
Sleep 3s

# Split diff, then jump to the next hunk.
Type "v"
Sleep 2s
Type "]"
Sleep 2s

# Close the panel.
Escape
Sleep 2s
