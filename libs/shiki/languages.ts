// Pure static Shiki language metadata (zero runtime shiki/WASM imports)
export type ShikiLanguage = {
  id: string
  name?: string
}

export const SHIKI_SUPPORTED_LANGUAGES: ReadonlyArray<ShikiLanguage> = [
  {
    id: 'abap',
    name: 'ABAP'
  },
  {
    id: 'abnf',
    name: 'ABNF'
  },
  {
    id: 'actionscript-3',
    name: 'ActionScript'
  },
  {
    id: 'ada',
    name: 'Ada'
  },
  {
    id: 'agda',
    name: 'Agda'
  },
  {
    id: 'ahk',
    name: 'AutoHotkey'
  },
  {
    id: 'ahk2',
    name: 'AutoHotkey2'
  },
  {
    id: 'al',
    name: 'AL'
  },
  {
    id: 'angular-html',
    name: 'Angular HTML'
  },
  {
    id: 'angular-ts',
    name: 'Angular TypeScript'
  },
  {
    id: 'apache',
    name: 'Apache Conf'
  },
  {
    id: 'apex',
    name: 'Apex'
  },
  {
    id: 'apl',
    name: 'APL'
  },
  {
    id: 'applescript',
    name: 'AppleScript'
  },
  {
    id: 'ara',
    name: 'Ara'
  },
  {
    id: 'asciidoc',
    name: 'AsciiDoc'
  },
  {
    id: 'asm',
    name: 'Assembly'
  },
  {
    id: 'astro',
    name: 'Astro'
  },
  {
    id: 'awk',
    name: 'AWK'
  },
  {
    id: 'ballerina',
    name: 'Ballerina'
  },
  {
    id: 'baml',
    name: 'BAML'
  },
  {
    id: 'bat',
    name: 'Batch File'
  },
  {
    id: 'beancount',
    name: 'Beancount'
  },
  {
    id: 'berry',
    name: 'Berry'
  },
  {
    id: 'bibtex',
    name: 'BibTeX'
  },
  {
    id: 'bicep',
    name: 'Bicep'
  },
  {
    id: 'bird2',
    name: 'BIRD2 Configuration'
  },
  {
    id: 'blade',
    name: 'Blade'
  },
  {
    id: 'bsl',
    name: '1C (Enterprise)'
  },
  {
    id: 'c',
    name: 'C'
  },
  {
    id: 'c3',
    name: 'C3'
  },
  {
    id: 'cadence',
    name: 'Cadence'
  },
  {
    id: 'cairo',
    name: 'Cairo'
  },
  {
    id: 'chapel',
    name: 'Chapel'
  },
  {
    id: 'clarity',
    name: 'Clarity'
  },
  {
    id: 'clojure',
    name: 'Clojure'
  },
  {
    id: 'cmake',
    name: 'CMake'
  },
  {
    id: 'cobol',
    name: 'COBOL'
  },
  {
    id: 'codeowners',
    name: 'CODEOWNERS'
  },
  {
    id: 'codeql',
    name: 'CodeQL'
  },
  {
    id: 'coffee',
    name: 'CoffeeScript'
  },
  {
    id: 'common-lisp',
    name: 'Common Lisp'
  },
  {
    id: 'coq',
    name: 'Rocq'
  },
  {
    id: 'cpp',
    name: 'C++'
  },
  {
    id: 'crystal',
    name: 'Crystal'
  },
  {
    id: 'csharp',
    name: 'C#'
  },
  {
    id: 'css',
    name: 'CSS'
  },
  {
    id: 'csv',
    name: 'CSV'
  },
  {
    id: 'cue',
    name: 'CUE'
  },
  {
    id: 'cypher',
    name: 'Cypher'
  },
  {
    id: 'd',
    name: 'D'
  },
  {
    id: 'd2',
    name: 'D2'
  },
  {
    id: 'dart',
    name: 'Dart'
  },
  {
    id: 'dax',
    name: 'DAX'
  },
  {
    id: 'desktop',
    name: 'Desktop'
  },
  {
    id: 'diff',
    name: 'Diff'
  },
  {
    id: 'docker',
    name: 'Dockerfile'
  },
  {
    id: 'dotenv',
    name: 'dotEnv'
  },
  {
    id: 'dream-maker',
    name: 'Dream Maker'
  },
  {
    id: 'edge',
    name: 'Edge'
  },
  {
    id: 'elixir',
    name: 'Elixir'
  },
  {
    id: 'elm',
    name: 'Elm'
  },
  {
    id: 'emacs-lisp',
    name: 'Emacs Lisp'
  },
  {
    id: 'env-spec',
    name: '@env-spec'
  },
  {
    id: 'erb',
    name: 'ERB'
  },
  {
    id: 'erlang',
    name: 'Erlang'
  },
  {
    id: 'fennel',
    name: 'Fennel'
  },
  {
    id: 'fish',
    name: 'Fish'
  },
  {
    id: 'fluent',
    name: 'Fluent'
  },
  {
    id: 'fortran-fixed-form',
    name: 'Fortran (Fixed Form)'
  },
  {
    id: 'fortran-free-form',
    name: 'Fortran (Free Form)'
  },
  {
    id: 'fsharp',
    name: 'F#'
  },
  {
    id: 'gdresource',
    name: 'GDResource'
  },
  {
    id: 'gdscript',
    name: 'GDScript'
  },
  {
    id: 'gdshader',
    name: 'GDShader'
  },
  {
    id: 'genie',
    name: 'Genie'
  },
  {
    id: 'gherkin',
    name: 'Gherkin'
  },
  {
    id: 'git-commit',
    name: 'Git Commit Message'
  },
  {
    id: 'git-rebase',
    name: 'Git Rebase Message'
  },
  {
    id: 'gleam',
    name: 'Gleam'
  },
  {
    id: 'glimmer-js',
    name: 'Glimmer JS'
  },
  {
    id: 'glimmer-ts',
    name: 'Glimmer TS'
  },
  {
    id: 'glsl',
    name: 'GLSL'
  },
  {
    id: 'gn',
    name: 'GN'
  },
  {
    id: 'gnuplot',
    name: 'Gnuplot'
  },
  {
    id: 'go',
    name: 'Go'
  },
  {
    id: 'go-template',
    name: 'Go Template'
  },
  {
    id: 'graphql',
    name: 'GraphQL'
  },
  {
    id: 'groovy',
    name: 'Groovy'
  },
  {
    id: 'hack',
    name: 'Hack'
  },
  {
    id: 'haml',
    name: 'Ruby Haml'
  },
  {
    id: 'handlebars',
    name: 'Handlebars'
  },
  {
    id: 'haskell',
    name: 'Haskell'
  },
  {
    id: 'haxe',
    name: 'Haxe'
  },
  {
    id: 'hcl',
    name: 'HashiCorp HCL'
  },
  {
    id: 'heex',
    name: 'HEEx'
  },
  {
    id: 'hjson',
    name: 'Hjson'
  },
  {
    id: 'hlsl',
    name: 'HLSL'
  },
  {
    id: 'html',
    name: 'HTML'
  },
  {
    id: 'html-derivative',
    name: 'HTML (Derivative)'
  },
  {
    id: 'http',
    name: 'HTTP'
  },
  {
    id: 'hurl',
    name: 'Hurl'
  },
  {
    id: 'hxml',
    name: 'HXML'
  },
  {
    id: 'hy',
    name: 'Hy'
  },
  {
    id: 'imba',
    name: 'Imba'
  },
  {
    id: 'ini',
    name: 'INI'
  },
  {
    id: 'janet',
    name: 'Janet'
  },
  {
    id: 'java',
    name: 'Java'
  },
  {
    id: 'javascript',
    name: 'JavaScript'
  },
  {
    id: 'jinja',
    name: 'Jinja'
  },
  {
    id: 'jison',
    name: 'Jison'
  },
  {
    id: 'jq',
    name: 'jq'
  },
  {
    id: 'json',
    name: 'JSON'
  },
  {
    id: 'json5',
    name: 'JSON5'
  },
  {
    id: 'jsonc',
    name: 'JSON with Comments'
  },
  {
    id: 'jsonl',
    name: 'JSON Lines'
  },
  {
    id: 'jsonnet',
    name: 'Jsonnet'
  },
  {
    id: 'jssm',
    name: 'JSSM'
  },
  {
    id: 'jsx',
    name: 'JSX'
  },
  {
    id: 'julia',
    name: 'Julia'
  },
  {
    id: 'just',
    name: 'Just'
  },
  {
    id: 'kdl',
    name: 'KDL'
  },
  {
    id: 'kotlin',
    name: 'Kotlin'
  },
  {
    id: 'kusto',
    name: 'Kusto'
  },
  {
    id: 'latex',
    name: 'LaTeX'
  },
  {
    id: 'lean',
    name: 'Lean 4'
  },
  {
    id: 'less',
    name: 'Less'
  },
  {
    id: 'liquid',
    name: 'Liquid'
  },
  {
    id: 'llvm',
    name: 'LLVM IR'
  },
  {
    id: 'log',
    name: 'Log file'
  },
  {
    id: 'logo',
    name: 'Logo'
  },
  {
    id: 'lua',
    name: 'Lua'
  },
  {
    id: 'luau',
    name: 'Luau'
  },
  {
    id: 'macaulay2',
    name: 'Macaulay2'
  },
  {
    id: 'make',
    name: 'Makefile'
  },
  {
    id: 'markdown',
    name: 'Markdown'
  },
  {
    id: 'marko',
    name: 'Marko'
  },
  {
    id: 'matlab',
    name: 'MATLAB'
  },
  {
    id: 'mdc',
    name: 'MDC'
  },
  {
    id: 'mdx',
    name: 'MDX'
  },
  {
    id: 'mermaid',
    name: 'Mermaid'
  },
  {
    id: 'mipsasm',
    name: 'MIPS Assembly'
  },
  {
    id: 'mojo',
    name: 'Mojo'
  },
  {
    id: 'moonbit',
    name: 'MoonBit'
  },
  {
    id: 'move',
    name: 'Move'
  },
  {
    id: 'narrat',
    name: 'Narrat Language'
  },
  {
    id: 'nextflow',
    name: 'Nextflow'
  },
  {
    id: 'nextflow-groovy',
    name: 'Nextflow Groovy'
  },
  {
    id: 'nginx',
    name: 'Nginx'
  },
  {
    id: 'nim',
    name: 'Nim'
  },
  {
    id: 'nix',
    name: 'Nix'
  },
  {
    id: 'nsis',
    name: 'NSIS'
  },
  {
    id: 'nushell',
    name: 'nushell'
  },
  {
    id: 'objective-c',
    name: 'Objective-C'
  },
  {
    id: 'objective-cpp',
    name: 'Objective-C++'
  },
  {
    id: 'ocaml',
    name: 'OCaml'
  },
  {
    id: 'odin',
    name: 'Odin'
  },
  {
    id: 'openscad',
    name: 'OpenSCAD'
  },
  {
    id: 'org',
    name: 'Org Markup'
  },
  {
    id: 'pascal',
    name: 'Pascal'
  },
  {
    id: 'perl',
    name: 'Perl'
  },
  {
    id: 'php',
    name: 'PHP'
  },
  {
    id: 'pkl',
    name: 'Pkl'
  },
  {
    id: 'plsql',
    name: 'PL/SQL'
  },
  {
    id: 'po',
    name: 'Gettext PO'
  },
  {
    id: 'polar',
    name: 'Polar'
  },
  {
    id: 'postcss',
    name: 'PostCSS'
  },
  {
    id: 'powerquery',
    name: 'PowerQuery'
  },
  {
    id: 'powershell',
    name: 'PowerShell'
  },
  {
    id: 'prisma',
    name: 'Prisma'
  },
  {
    id: 'prolog',
    name: 'Prolog'
  },
  {
    id: 'proto',
    name: 'Protocol Buffers'
  },
  {
    id: 'pug',
    name: 'Pug'
  },
  {
    id: 'puppet',
    name: 'Puppet'
  },
  {
    id: 'purescript',
    name: 'PureScript'
  },
  {
    id: 'python',
    name: 'Python'
  },
  {
    id: 'qml',
    name: 'QML'
  },
  {
    id: 'qmldir',
    name: 'QML Directory'
  },
  {
    id: 'qss',
    name: 'Qt Style Sheets'
  },
  {
    id: 'r',
    name: 'R'
  },
  {
    id: 'racket',
    name: 'Racket'
  },
  {
    id: 'raku',
    name: 'Raku'
  },
  {
    id: 'razor',
    name: 'ASP.NET Razor'
  },
  {
    id: 'rbs',
    name: 'RBS'
  },
  {
    id: 'reg',
    name: 'Windows Registry Script'
  },
  {
    id: 'regexp',
    name: 'RegExp'
  },
  {
    id: 'rel',
    name: 'Rel'
  },
  {
    id: 'rescript',
    name: 'ReScript'
  },
  {
    id: 'rhai',
    name: 'Rhai'
  },
  {
    id: 'riscv',
    name: 'RISC-V'
  },
  {
    id: 'ron',
    name: 'RON'
  },
  {
    id: 'rosmsg',
    name: 'ROS Interface'
  },
  {
    id: 'routeros',
    name: 'RouterOS Script'
  },
  {
    id: 'rst',
    name: 'reStructuredText'
  },
  {
    id: 'ruby',
    name: 'Ruby'
  },
  {
    id: 'rust',
    name: 'Rust'
  },
  {
    id: 'sas',
    name: 'SAS'
  },
  {
    id: 'sass',
    name: 'Sass'
  },
  {
    id: 'scala',
    name: 'Scala'
  },
  {
    id: 'scheme',
    name: 'Scheme'
  },
  {
    id: 'scss',
    name: 'SCSS'
  },
  {
    id: 'sdbl',
    name: '1C (Query)'
  },
  {
    id: 'shaderlab',
    name: 'ShaderLab'
  },
  {
    id: 'shellscript',
    name: 'Shell'
  },
  {
    id: 'shellsession',
    name: 'Shell Session'
  },
  {
    id: 'slim',
    name: 'Slim'
  },
  {
    id: 'smalltalk',
    name: 'GNU Smalltalk'
  },
  {
    id: 'smithy',
    name: 'Smithy'
  },
  {
    id: 'solidity',
    name: 'Solidity'
  },
  {
    id: 'soy',
    name: 'Closure Templates'
  },
  {
    id: 'sparql',
    name: 'SPARQL'
  },
  {
    id: 'splunk',
    name: 'Splunk Query Language'
  },
  {
    id: 'sql',
    name: 'SQL'
  },
  {
    id: 'ssh-config',
    name: 'SSH Config'
  },
  {
    id: 'stata',
    name: 'Stata'
  },
  {
    id: 'stylus',
    name: 'Stylus'
  },
  {
    id: 'surrealql',
    name: 'SurrealQL'
  },
  {
    id: 'svelte',
    name: 'Svelte'
  },
  {
    id: 'swift',
    name: 'Swift'
  },
  {
    id: 'system-verilog',
    name: 'SystemVerilog'
  },
  {
    id: 'systemd',
    name: 'Systemd Units'
  },
  {
    id: 'talonscript',
    name: 'TalonScript'
  },
  {
    id: 'tasl',
    name: 'Tasl'
  },
  {
    id: 'tcl',
    name: 'Tcl'
  },
  {
    id: 'templ',
    name: 'Templ'
  },
  {
    id: 'terraform',
    name: 'Terraform'
  },
  {
    id: 'tex',
    name: 'TeX'
  },
  {
    id: 'toml',
    name: 'TOML'
  },
  {
    id: 'ts-tags',
    name: 'TypeScript with Tags'
  },
  {
    id: 'tsrx',
    name: 'TSRX'
  },
  {
    id: 'tsv',
    name: 'TSV'
  },
  {
    id: 'tsx',
    name: 'TSX'
  },
  {
    id: 'tsx-tags',
    name: 'TSX with Tags'
  },
  {
    id: 'turtle',
    name: 'Turtle'
  },
  {
    id: 'twig',
    name: 'Twig'
  },
  {
    id: 'typescript',
    name: 'TypeScript'
  },
  {
    id: 'typespec',
    name: 'TypeSpec'
  },
  {
    id: 'typst',
    name: 'Typst'
  },
  {
    id: 'v',
    name: 'V'
  },
  {
    id: 'vala',
    name: 'Vala'
  },
  {
    id: 'vb',
    name: 'Visual Basic'
  },
  {
    id: 'verilog',
    name: 'Verilog'
  },
  {
    id: 'verse',
    name: 'Verse'
  },
  {
    id: 'veryl',
    name: 'Veryl'
  },
  {
    id: 'vhdl',
    name: 'VHDL'
  },
  {
    id: 'viml',
    name: 'Vim Script'
  },
  {
    id: 'vue',
    name: 'Vue'
  },
  {
    id: 'vue-html',
    name: 'Vue HTML'
  },
  {
    id: 'vue-vine',
    name: 'Vue Vine'
  },
  {
    id: 'vyper',
    name: 'Vyper'
  },
  {
    id: 'wasm',
    name: 'WebAssembly'
  },
  {
    id: 'wenyan',
    name: 'Wenyan'
  },
  {
    id: 'wgsl',
    name: 'WGSL'
  },
  {
    id: 'wikitext',
    name: 'Wikitext'
  },
  {
    id: 'wit',
    name: 'WebAssembly Interface Types'
  },
  {
    id: 'wolfram',
    name: 'Wolfram'
  },
  {
    id: 'xml',
    name: 'XML'
  },
  {
    id: 'xsl',
    name: 'XSL'
  },
  {
    id: 'yaml',
    name: 'YAML'
  },
  {
    id: 'zenscript',
    name: 'ZenScript'
  },
  {
    id: 'zig',
    name: 'Zig'
  }
]

const shikiLanguageMap = new Map<string, ShikiLanguage>(
  SHIKI_SUPPORTED_LANGUAGES.map((lang) => [lang.id, lang])
)

export function isSupportedShikiLanguage(id: string): boolean {
  return shikiLanguageMap.has(id)
}

export function getDisplayNameByLanguageID(id: string): string {
  const lang = shikiLanguageMap.get(id)
  return lang ? lang.name || lang.id : id.charAt(0).toUpperCase() + id.slice(1)
}

export function getShikiAllSupportedLanguages(): Array<ShikiLanguage> {
  return [...SHIKI_SUPPORTED_LANGUAGES]
}

/**
 * convert attrs into line numbers:
 *    {4,7-13,16,23-27,40} -> [4,7,8,9,10,11,12,13,16,23,24,25,26,27,40]
 */
export const attrsToLines = (attrs: string): Array<number> => {
  const lines = new Set<number>()
  attrs.split(',').forEach((attr) => {
    if (attr.includes('-')) {
      const [start, end] = attr.split('-')
      for (let i = parseInt(start); i <= parseInt(end); i++) {
        lines.add(i)
      }
    } else {
      lines.add(parseInt(attr))
    }
  })
  return Array.from(lines)
}

const extensions = new Map(
  Object.entries({
    js: 'javascript',
    mjs: 'javascript',
    cjs: 'javascript',
    ts: 'typescript',
    mts: 'typescript',
    cts: 'typescript',
    yml: 'yaml',
    md: 'markdown',
    py: 'python',
    rs: 'rust',
    rb: 'ruby',
    sh: 'shellscript',
    bash: 'shellscript',
    zsh: 'shellscript',
    ps1: 'powershell',
    cs: 'csharp',
    h: 'c',
    hpp: 'cpp',
    cc: 'cpp',
    kt: 'kotlin',
    env: 'dotenv',
    conf: 'ini',
    dockerfile: 'docker',
    makefile: 'make'
  })
)

export function detectSyntax(filename: string) {
  const name = filename.trim().toLowerCase()
  if (name === 'nginx.conf') return 'nginx'
  const ext = name.split('.').pop() ?? ''
  const syntax = extensions.get(ext) ?? ext
  return isSupportedShikiLanguage(syntax) ? syntax : 'text'
}

export function defaultFilename(syntax: string, index = 1) {
  const ext =
    [...extensions].find(([, lang]) => lang === syntax)?.[0] ??
    (syntax === 'text' ? 'txt' : syntax)
  return `file${index}.${ext}`
}
