import { leave } from '../app/login';
import { MenuButton } from '../kit/react/kit';
import { useLogin } from '../storage/login';

/** Who is logged in has no name, as all share one password; this is where to log out. Not there without a login. */
export function UserMenu() {
  const hasLogin = useLogin((s) => s.hasLogin);
  if (!hasLogin) return null;
  return <MenuButton icon="user" label="Logged in" items={[{ label: 'Log out', run: () => void leave() }]} />;
}
