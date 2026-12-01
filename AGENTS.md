<!-- rex:codebase -->
## Codebase map

Run one of these commands before you search the tree by hand. Each one prints a tree of the working directory and skips the files that git ignores.

- `rex codebase`: every file.
- `rex codebase --only code`: only source files (Rust, Go, C, C++, Python, JavaScript, TypeScript, shell, Java, Kotlin, Scala, C#, Swift, Objective-C, Dart, PHP, Ruby, Lua, Haskell, Elixir, R, SQL, Zig, Perl).
- `rex codebase --only go`: only one language.
- `rex codebase --with-context`: adds the first sentence of each source file's opening comment to its line.
- `rex codebase --only code --with-context`: the source files and what each one is for. Start here.

Add `--for-human` to write the tree to `CODEBASE.md` instead of printing it, for example `rex codebase --for-human --only code --with-context`.

Every source file opens with a comment of one or two lines that says what the file is for. A file with no sentence after its name in the tree is missing that comment. When you create or change a file, write the comment or bring it up to date.

## Code smells

Run this command to find each known problem that was flagged and left in the code. It reads every `.rs` file and skips the files that git ignores.

- `rex smells`: one `path:line` for each `SMELL` flag comment in the Rust files, then the count of them all.

## Writing a rex command

Each `rex` command is one module of `src/commands/`. A command has an options struct that derives `clap::Args` and one `run(cwd, options)` that returns the command's own error type, which implements `crate::error::CommandError`. Let clap check what it can: a required flag, a value from a fixed list, the form of one value, and flags that need or exclude each other. A check that clap cannot make, such as one that spans several values, is the command's own, and its error says through `is_usage` whether the command line is at fault.

The doc comment of the options struct is the command's description in `rex --help` and `rex commands`, so it is one paragraph that says what the command does. Extra help goes in `#[command(after_help = "...")]` beside it.

Agents read the output, so every line costs tokens. stdout holds the result and nothing else, as plain text with one record on one line: `key=value` lines in a fixed order, the answer first. Warnings and errors go to stderr. Print through `stdout`, which treats a reader that closes the pipe early as success. Modules outside `src/commands/` never print.
