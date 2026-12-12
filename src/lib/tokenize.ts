/**
 * Cheap per-line tokenizer for the in-panel editor. The host textarea has no
 * tree-sitter integration, so editor colours are applied as extmarks built
 * from these tokens (same approach as other V2 editor plugins). Preview and
 * diff panes use the renderer's real highlighter; this only covers editing.
 */

export type TokenKind = "comment" | "string" | "number" | "keyword" | "function" | "type" | "punctuation"

export interface LineToken {
  start: number
  end: number
  kind: TokenKind
}

export interface TokenizeState {
  inBlockComment: boolean
}

const KEYWORDS = new Set([
  // JS/TS + general
  "const", "let", "var", "function", "return", "if", "else", "for", "while", "do",
  "switch", "case", "break", "continue", "new", "class", "extends", "implements",
  "import", "from", "export", "default", "async", "await", "yield", "try", "catch",
  "finally", "throw", "throws", "typeof", "instanceof", "in", "of", "void", "delete",
  "this", "super", "static", "public", "private", "protected", "abstract", "final",
  "interface", "type", "enum", "namespace", "using", "package", "func", "go", "defer",
  "chan", "map", "range", "struct", "impl", "trait", "fn", "pub", "mut", "ref", "move",
  "loop", "match", "where", "as", "alias", "module", "require", "def", "lambda",
  "pass", "with", "print", "raise", "except", "assert", "global", "nonlocal",
  "int", "string", "bool", "boolean", "float", "double", "char", "long", "short",
  "byte", "unsigned", "signed", "override", "virtual", "friend", "template",
  "typename", "true", "false", "null", "nil", "undefined", "None", "True", "False",
  "echo", "proc", "defer", "begin", "end", "var", "val", "object", "data", "newtype",
  "deriving", "let", "in", "where", "when", "unless", "until", "then",
])

const HASH_COMMENT_LANGS = new Set([
  "python", "bash", "yaml", "toml", "ruby", "perl", "sh", "r", "makefile", "dockerfile",
])
const DASH_COMMENT_LANGS = new Set(["sql", "lua", "haskell"])
const PUNCTUATION = new Set(["(", ")", "{", "}", "[", "]", ";", ",", ".", ":"])

const WORD = /^[A-Za-z_$][A-Za-z0-9_$]*/
const NUMBER = /^(?:0[xX][0-9a-fA-F_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)/

function isIdentStart(ch: string): boolean {
  return /[A-Za-z_$]/.test(ch)
}

function isDigit(ch: string): boolean {
  return ch >= "0" && ch <= "9"
}

/**
 * Tokenize one line. `state.inBlockComment` carries /* ... *\/ state across
 * lines and is mutated in place. Strings do not span lines (template
 * literals included) — acceptable for editor colouring.
 */
export function tokenizeLine(line: string, lang: string | undefined, state: TokenizeState): LineToken[] {
  const tokens: LineToken[] = []
  const allowHash = lang !== undefined && HASH_COMMENT_LANGS.has(lang)
  const allowDash = lang !== undefined && DASH_COMMENT_LANGS.has(lang)
  let i = 0
  while (i < line.length) {
    if (state.inBlockComment) {
      const end = line.indexOf("*/", i)
      if (end < 0) {
        tokens.push({ start: i, end: line.length, kind: "comment" })
        i = line.length
      } else {
        tokens.push({ start: i, end: end + 2, kind: "comment" })
        state.inBlockComment = false
        i = end + 2
      }
      continue
    }
    const ch = line[i]
    if (ch === "/" && line[i + 1] === "*") {
      state.inBlockComment = true
      continue
    }
    if (ch === "/" && line[i + 1] === "/") {
      tokens.push({ start: i, end: line.length, kind: "comment" })
      break
    }
    if (allowHash && ch === "#") {
      tokens.push({ start: i, end: line.length, kind: "comment" })
      break
    }
    if (allowDash && ch === "-" && line[i + 1] === "-") {
      tokens.push({ start: i, end: line.length, kind: "comment" })
      break
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      const quote = ch
      let j = i + 1
      while (j < line.length) {
        if (line[j] === "\\") {
          j += 2
          continue
        }
        if (line[j] === quote) {
          j++
          break
        }
        j++
      }
      tokens.push({ start: i, end: Math.min(j, line.length), kind: "string" })
      i = j
      continue
    }
    if (isDigit(ch) && (i === 0 || !/[A-Za-z0-9_$]/.test(line[i - 1]))) {
      const match = NUMBER.exec(line.slice(i))
      if (match) {
        tokens.push({ start: i, end: i + match[0].length, kind: "number" })
        i += match[0].length
        continue
      }
    }
    if (isIdentStart(ch)) {
      const match = WORD.exec(line.slice(i))
      if (match) {
        const word = match[0]
        const end = i + word.length
        if (KEYWORDS.has(word)) {
          tokens.push({ start: i, end, kind: "keyword" })
        } else if (/^[A-Z]/.test(word)) {
          tokens.push({ start: i, end, kind: "type" })
        } else {
          let k = end
          while (k < line.length && (line[k] === " " || line[k] === "\t")) k++
          if (line[k] === "(") tokens.push({ start: i, end, kind: "function" })
        }
        i = end
        continue
      }
    }
    if (PUNCTUATION.has(ch)) {
      tokens.push({ start: i, end: i + 1, kind: "punctuation" })
    }
    i++
  }
  return tokens
}
