// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { prepareLegal } from './legal';
import { Markdown } from './markdown';

describe('textos legales', () => {
  it('saca el aviso de borrador, usa el nombre Tranquera y marca lo pendiente con discreción', () => {
    const src = prepareLegal(
      '# Términos de Red de Campos\n\n> **BORRADOR: x**\n\nOperado por [COMPLETAR: razón social], ver `código`.',
    );
    render(<Markdown source={src} />);
    expect(screen.getByRole('heading', { name: 'Términos de Tranquera' })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/BORRADOR|COMPLETAR|`/);
    expect(screen.getByText('(a definir)')).toBeTruthy();
  });
});
