import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AlertIcon } from './icons';

describe('icons', () => {
  it('are 16px by default, also when other classes are given', () => {
    const { container } = render(<AlertIcon className="mt-0.5" />);
    expect(container.querySelector('svg')?.getAttribute('class')).toContain('size-4');
  });

  it('use the size the caller chose', () => {
    const { container } = render(<AlertIcon className="size-5" />);
    const classes = container.querySelector('svg')?.getAttribute('class') ?? '';
    expect(classes).toContain('size-5');
    expect(classes).not.toContain('size-4');
  });
});
