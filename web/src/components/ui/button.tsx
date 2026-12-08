import type { ComponentProps } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost';

// - active:scale: a small press effect, so a click feels like it did something.
// - hover: Tailwind only applies it on devices that can hover, so taps on phones don't
//   leave a button stuck in its hover color.
// - focus-visible: a neutral ring for keyboard users only, not after a mouse click.
const BASE =
  'inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-medium transition-[background-color,color,box-shadow,transform] duration-150 ease-out active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:pointer-events-none disabled:bg-disabled disabled:text-disabled-ink disabled:shadow-none';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-forest text-lime hover:bg-forest-hover', // one per screen: the main action
  secondary: 'bg-panel shadow-elev hover:bg-hover',
  ghost: 'text-muted hover:bg-hover hover:text-ink',
};

// type="button" by default: an HTML button inside a form is a submit button unless told
// otherwise, which submits forms by accident.
export function Button({
  variant = 'secondary',
  type = 'button',
  className = '',
  ...props
}: ComponentProps<'button'> & { variant?: Variant }) {
  return <button type={type} className={`${BASE} ${VARIANTS[variant]} ${className}`} {...props} />;
}
