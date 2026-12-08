import { ChevronLeftIcon, ChevronRightIcon } from './icons';

type Props = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  onPageChange: (page: number) => void;
};

const arrowClass =
  'grid size-10 place-items-center rounded-full transition-colors duration-150 hover:bg-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-focus disabled:pointer-events-none disabled:text-disabled-ink';

// "21–40 of 57" with previous / next buttons.
export function Pagination({ page, pageSize, total, totalPages, onPageChange }: Props) {
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);

  return (
    <nav
      aria-label="Pages"
      className="flex items-center justify-between border-t border-line px-4 py-2 text-sm text-muted"
    >
      <span className="tabular-nums">
        {first}–{last} of {total}
      </span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label="Previous page"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className={arrowClass}
        >
          <ChevronLeftIcon />
        </button>
        <span className="tabular-nums">
          Page {page} of {totalPages}
        </span>
        <button
          type="button"
          aria-label="Next page"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className={arrowClass}
        >
          <ChevronRightIcon />
        </button>
      </div>
    </nav>
  );
}
