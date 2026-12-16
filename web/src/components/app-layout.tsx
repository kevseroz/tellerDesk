import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, NavLink, Outlet } from 'react-router';
import { endSession, logout, meQuery } from '../api/auth';
import { LogOutIcon } from './icons';
import { Logo } from './logo';
import { Toaster } from './toaster';
import { Button } from './ui/button';

const NAV_ITEMS = [
  { to: '/customers', label: 'Customers', adminOnly: false },
  { to: '/reports', label: 'Reports', adminOnly: false },
  { to: '/activity', label: 'Activity', adminOnly: true },
];

// Same font weight for active and inactive links: a bolder active link would be wider
// and make the menu jump. The active one is shown with color only.
const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-full px-3.5 py-2 font-medium transition-colors duration-150 ${
    isActive ? 'bg-lime-soft text-lime-ink' : 'text-muted hover:text-ink'
  }`;

// The frame around every page: header with navigation, and the page itself in <Outlet />.
export function AppLayout() {
  const queryClient = useQueryClient();
  const { data: user } = useQuery(meQuery); // RequireLogin made sure there is one
  // Tellers don't see links to pages they can't use. (The API checks the role anyway.)
  const navItems = NAV_ITEMS.filter((item) => !item.adminOnly || user?.role === 'ADMIN');

  async function handleLogout() {
    try {
      await logout();
    } catch {
      // The server couldn't be reached: leave anyway. The session still ends on the
      // server when it expires.
    }
    endSession(queryClient);
  }

  return (
    <div className="min-h-dvh">
      {/* Keyboard users can jump over the navigation straight to the page. */}
      <a
        href="#main"
        className="sr-only rounded-full bg-panel px-4 py-2 shadow-modal focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50"
      >
        Skip to content
      </a>
      <header className="bg-panel shadow-[0_1px_0_var(--color-line)]">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:gap-8 sm:px-6">
          <Link to="/" className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
            <Logo />
            TellerDesk
            <span className="hidden font-normal text-muted sm:inline">Back office</span>
          </Link>
          <nav aria-label="Main" className="flex gap-1 text-sm">
            {navItems.map((item) => (
              <NavLink key={item.to} to={item.to} className={navLinkClass}>
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <span className="hidden text-sm text-muted md:inline">{user?.fullName}</span>
            <Button variant="ghost" className="px-3" aria-label="Log out" onClick={handleLogout}>
              <LogOutIcon />
              <span className="hidden sm:inline">Log out</span>
            </Button>
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-6xl px-4 pt-6 pb-16 sm:px-6">
        <Outlet />
      </main>
      <Toaster />
    </div>
  );
}
