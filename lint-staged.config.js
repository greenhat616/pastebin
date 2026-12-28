module.exports = {
  '**.{ts,tsx}': [
    'prettier --write',
    'eslint',
    () => 'tsc -p tsconfig.json --noEmit'
  ],
  '**.{js,jsx,mjs}': ['prettier --write', 'eslint'],
  '*.scss,*.css': ['stylelint --config .stylelintrc.js']
}
