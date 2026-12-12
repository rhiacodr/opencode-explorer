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
Sleep 4s

# Open the panel (leader is ctrl+x by default).
Ctrl+X
Type "r"
Sleep 2s

# Explorer: move around and preview a file.
Type "j"
Sleep 400ms
Type "j"
Sleep 400ms
Enter
Sleep 1500ms

# Changes view: open a diff.
Tab
Sleep 1s
Type "j"
Sleep 400ms
Enter
Sleep 1500ms

# Split view, then jump to the next hunk.
Type "v"
Sleep 1s
Type "]"
Sleep 1s

# Edit the selected file and save it (Esc closes the panel, not the diff,
# so enter edit mode directly with `e`).
Type "e"
Sleep 1s
Type "// demo edit"
Sleep 500ms
Ctrl+S
Sleep 1500ms

# Back to the prompt.
Escape
Sleep 2s
