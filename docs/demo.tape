# Demo GIF for the README.
#
# Requirements: brew install vhs, and a throwaway git repo with a few staged,
# unstaged, and untracked changes open in the terminal. Adjust the keystrokes to
# your keybinds if you changed the default <leader>r.
#
#   vhs docs/demo.tape

Output docs/demo.gif

Set FontSize 16
Set Width 1200
Set Height 700
Set Padding 20
Set Theme "Catppuccin Mocha"

Type "opencode"
Enter
Sleep 3s

# Open the panel (leader is ctrl+x by default).
Ctrl+X
Type "r"
Sleep 1s

# Browse the Explorer.
Type "j"
Sleep 400ms
Type "j"
Sleep 400ms
Enter
Sleep 1s

# Switch to Changes and open a diff.
Tab
Sleep 800ms
Type "j"
Sleep 400ms
Enter
Sleep 1s

# Split view, then jump between hunks.
Type "v"
Sleep 800ms
Type "]"
Sleep 600ms

# Edit a file and save it.
Esc
Sleep 500ms
Type "e"
Sleep 800ms
Type "// small demo edit"
Sleep 500ms
Ctrl+S
Sleep 1s

# Close back to the prompt.
Esc
Sleep 2s
