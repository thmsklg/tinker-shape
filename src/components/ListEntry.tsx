import type { ReactNode } from 'react';
import { show } from '../app/showing';
import { IconButton } from '../kit/react/kit';

/** A row of the list with an eye at its end, which shows or hides the row's thing in the view. */
export function ListEntry({ id, name, isOn, children }: { id: string; name: string; isOn: boolean; children: ReactNode }) {
  return (
    <div className={isOn ? 'ts-entry' : 'ts-entry ts-unseen'}>
      {children}
      <IconButton icon={isOn ? 'eye' : 'eyeOff'} label={`${isOn ? 'Hide' : 'Show'} ${name}`} onClick={() => show([id], !isOn)} />
    </div>
  );
}

/** A name with the letters marked that the filter found. */
export function Found({ name, filter }: { name: string; filter: string }) {
  const at = filter ? name.toLowerCase().indexOf(filter.toLowerCase()) : -1;
  if (at < 0) return <b>{name}</b>;
  const end = at + filter.length;
  return (
    <b>
      {name.slice(0, at)}
      <mark>{name.slice(at, end)}</mark>
      {name.slice(end)}
    </b>
  );
}
