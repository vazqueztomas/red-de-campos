// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Markdown } from './markdown';

afterEach(cleanup);

describe('Markdown', () => {
  it('renderiza títulos, listas, negrita y reescribe los links legales', () => {
    render(
      <Markdown
        source={
          '# Título\n\nTexto **fuerte** y [Privacidad](./politica-de-privacidad.md).\n\n- uno\n- dos\n\n[x](javascript:alert(1))'
        }
      />,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Título' })).toBeTruthy();
    expect(screen.getByText('fuerte').tagName).toBe('STRONG');
    expect(screen.getByRole('link', { name: 'Privacidad' }).getAttribute('href')).toBe(
      '/privacidad',
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText('x').getAttribute('href')).toBe('#');
  });
});
