import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'node_modules'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: { ecmaVersion: 2023, globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-restricted-syntax': [
        'error',
        { selector: "Literal[value=/^#[0-9a-fA-F]{3,8}$/]", message: '색 값은 theme 토큰으로만 씁니다 (WEB-DESIGN.md §2).' },
        // 브라우저 기본 툴팁은 1초 남짓 늦게 뜬다 — HoverTip(shared/ui/HoverTip)으로 (일감 #1041)
        {
          selector: "JSXOpeningElement[name.name=/^([a-z][a-z0-9]*|Typography|Chip|Link|Box|Button|IconButton|TableCell|Avatar|Stack)$/] > JSXAttribute[name.name='title']",
          message: 'title 속성(브라우저 툴팁) 대신 HoverTip 을 씁니다 (WEB-DESIGN.md).',
        },
        { selector: "JSXOpeningElement[name.name='title']", message: 'SVG <title>(브라우저 툴팁) 대신 HoverTip 을 씁니다 (WEB-DESIGN.md).' },
      ],
    },
  },
  {
    files: ['src/theme/**'],
    rules: { 'no-restricted-syntax': 'off' },
  },
);
