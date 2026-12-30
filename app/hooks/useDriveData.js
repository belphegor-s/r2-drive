'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';

export default function useDriveData(scope, prefix) {
  const [data, setData] = useState({ folders: [], files: [], prefix });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const latest = useRef(0);
  const loaded = useRef(null); // the folder `data` belongs to

  const fetchList = useCallback(async () => {
    // Only the newest request may land, or a slow folder overwrites the one the
    // user has since moved to.
    const request = ++latest.current;
    const isCurrent = () => request === latest.current;
    const folder = `${scope}/${prefix}`;
    try {
      const url = new URL(`/api/drive/${scope}/list`, window.location.origin);
      if (prefix) url.searchParams.set('prefix', prefix);
      const res = await fetch(url.toString(), { cache: 'no-store' });
      if (!res.ok) throw new Error(await res.text());
      const json = await res.json();
      if (!isCurrent()) return;
      loaded.current = folder;
      setData(json);
      setError(null);
    } catch (err) {
      console.error(err);
      if (!isCurrent()) return;
      if (loaded.current === folder) {
        // A failed refresh is no reason to take away the listing on screen.
        toast.error('Could not refresh this folder', { id: 'refresh-failed' });
        return;
      }
      loaded.current = null;
      setData({ folders: [], files: [], prefix });
      setError(err);
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [scope, prefix]);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetchList();
  }, [fetchList]);

  return { data, loading, error, refresh: fetchList };
}
