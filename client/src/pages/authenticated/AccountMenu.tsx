import { Link } from 'react-router-dom';
import { useContext, useState, useRef, useEffect } from 'react';
import { AuthContext } from '../../context/auth-context';
import Avatar from '../../components/Avatar';
import { ChevronDown, User, LogOut, Sun, Moon, Monitor } from 'lucide-react';
import { useTheme, type Theme } from '../../hooks/useTheme';

const THEME_LABEL: Record<Theme, string> = { system: 'System', light: 'Light', dark: 'Dark' };
const THEME_ICON = { system: Monitor, light: Sun, dark: Moon };

function AccountMenu() {
	const auth = useContext(AuthContext);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const { theme, cycle } = useTheme();
  const ThemeIcon = THEME_ICON[theme];

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  if (!auth.isLoggedIn) return null;

  const linkClasses =
    'w-full flex items-center gap-2 px-4 py-2 text-sm text-relay-ink-muted hover:bg-relay-hover no-underline';
	return (
		<div className="relative " ref={menuRef}>
      <button
        onClick={() => setMenuOpen((open) => !open)}
        className="flex items-center gap-1 px-2 py-1.5 rounded-full hover:bg-relay-hover transition-colors"
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
      >
        <div className="w-8 h-8">
          <Avatar image={auth.image ?? undefined} alt="Profile" name={auth.name ?? undefined} width="32px" />
        </div>
        <ChevronDown size={16} className="text-relay-ink-subtle" />
      </button>

      {menuOpen && (
        <div className="absolute left-0 bottom-full mb-2 w-48 bg-relay-surface rounded-lg shadow-lg border border-relay-border py-1 z-20">
          <Link to="/profile" onClick={() => setMenuOpen(false)} className={linkClasses}>
            <User size={16} /> Profile
          </Link>
          {/* Stays open so you see the change; cycles System, Light, Dark. */}
          <button onClick={cycle} className={linkClasses}>
            <ThemeIcon size={16} /> Theme: {THEME_LABEL[theme]}
          </button>
          <button
            onClick={() => {
              setMenuOpen(false);
              auth.logout();
            }}
            aria-label="Logout"
            className="w-full flex items-center gap-2 px-4 py-2 text-sm text-relay-danger hover:bg-relay-danger-soft"
          >
            <LogOut size={16} /> Logout
          </button>
        </div>
      )}
    </div>
	);
}

export default AccountMenu;