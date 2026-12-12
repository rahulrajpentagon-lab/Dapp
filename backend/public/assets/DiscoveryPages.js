export function useDiscoveryPages(React, fetchPage, setProfiles, setError) {
  const page = React.useRef(null);
  const sentinel = React.useRef(null);
  const [cursor, setCursor] = React.useState(null);
  const [loading, setLoading] = React.useState(false);
  const [expired, setExpired] = React.useState(false);

  function reset() {
    page.current = null;
    setCursor(null);
    setLoading(false);
    setExpired(false);
  }

  function start(query, response) {
    page.current = { query, cursor: response.nextCursor, pending: false };
    setCursor(response.nextCursor);
  }

  async function more() {
    const request = page.current;
    if (!request?.cursor || request.pending) return;
    request.pending = true;
    setLoading(true);
    try {
      const result = await fetchPage({ ...request.query, cursor: request.cursor });
      if (page.current !== request) return;
      request.cursor = result.nextCursor;
      setCursor(result.nextCursor);
      setProfiles(rows => {
        const ids = new Set(rows.map(row => row.id));
        return [...rows, ...result.profiles.filter(row => !ids.has(row.id))];
      });
    } catch (error) {
      if (page.current === request) {
        setExpired(error.status === 409);
        setError(error.message || 'Could not load more profiles.');
      }
    } finally {
      request.pending = false;
      if (page.current === request) setLoading(false);
    }
  }

  React.useEffect(() => {
    if (!sentinel.current || !cursor || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) void more();
    }, { rootMargin: '350px' });
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [cursor]);

  React.useEffect(() => {
    let active = true;
    let pending = false;
    const timer = window.setInterval(async () => {
      if (pending || document.visibilityState !== 'visible') return;
      const cards = [...document.querySelectorAll('[data-discovery-member]')].filter(element => {
        const rect = element.getBoundingClientRect();
        return rect.bottom >= 0 && rect.top <= window.innerHeight;
      });
      const ids = cards.slice(0, 100).map(element => element.dataset.discoveryMember);
      if (!ids.length) return;
      pending = true;
      const request = page.current;
      try {
        const result = await fetchPage({ paginate: 1, presence: ids.join(',') });
        if (!active || request !== page.current) return;
        const presence = new Map(result.presence.map(row => [row.id, row]));
        setProfiles(rows => rows.map(row => presence.has(row.id) ? { ...row, ...presence.get(row.id) } : row));
      } catch {
        // Keep the last displayed status until the next successful check.
      } finally {
        pending = false;
      }
    }, 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, [fetchPage, setProfiles]);

  return { reset, start, sentinel, cursor, loading, expired, more };
}

export function discoveryHighlights(profile) {
  return [
    profile.busy && 'Busy',
    profile.availableToCall && 'Available to call',
    profile.sameLanguage && profile.compatibility >= 75 && 'Best match',
    profile.newMember && 'New member',
    profile.sameLanguage && 'Same language',
    profile.sharedInterests?.length && 'Common interests',
    profile.recentlyActive && 'Recently active',
  ].filter(Boolean).slice(0, 2);
}
