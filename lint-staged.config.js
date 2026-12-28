module.exports = {
  '**.{mts,ts,tsx}': [
    'prettier --write',
    'eslint',
    () => 'tsc -p tsconfig.json --noEmit'
  ],
  '**.{js,jsx,mjs}': ['prettier --write', 'eslint'],
  '*.css': ['prettier --write']
}
