'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { searchTheMap } from '@/lib/map-search-client';
import { MIN_SEARCH_LENGTH, type MapSuggestion } from '@/lib/place-search';

/** How long typing has to pause before the search is asked, so each letter does not ask. */
const PAUSE_MS = 300;

type Answer =
  | { status: 'idle' }
  | { status: 'searching' }
  | { status: 'found'; suggestions: MapSuggestion[] }
  | { status: 'failed' };

/**
 * A search field that suggests places as the person types; picking one hands it to
 * `onPick`. A combobox with a list (WAI-ARIA): arrow keys move through the list, Enter
 * picks, Escape closes. It has no `name`, so it is not sent with the form around it.
 */
export function MapSearch({ onPick }: { onPick: (suggestion: MapSuggestion) => void }) {
  const [query, setQuery] = useState('');
  const [answer, setAnswer] = useState<Answer>({ status: 'idle' });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  // The name a pick just put in the field, which should not search again. Typing forgets
  // it, so typing the same name later does search.
  const picked = useRef<string | null>(null);
  // Answers arrive after a pause; by then the person may have moved on to another field,
  // and the list must not open over it.
  const focused = useRef(false);
  const listId = useId();
  const optionId = (index: number) => `${listId}-option-${index}`;

  useEffect(() => {
    const text = query.trim();
    if (text.length < MIN_SEARCH_LENGTH || query === picked.current) {
      setAnswer({ status: 'idle' });
      return;
    }
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      setAnswer({ status: 'searching' });
      try {
        const suggestions = await searchTheMap(text, { signal: stop.signal });
        setAnswer({ status: 'found', suggestions });
        setActive(-1);
        setOpen(focused.current);
      } catch {
        // A newer search took over: say nothing. Otherwise the service failed.
        if (!stop.signal.aborted) setAnswer({ status: 'failed' });
      }
    }, PAUSE_MS);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [query]);

  const suggestions = answer.status === 'found' ? answer.suggestions : [];
  const listShown = open && suggestions.length > 0;

  function pick(suggestion: MapSuggestion) {
    picked.current = suggestion.name;
    setQuery(suggestion.name);
    setOpen(false);
    setActive(-1);
    onPick(suggestion);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' && suggestions.length) {
      event.preventDefault();
      setOpen(true);
      setActive((index) => (index + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp' && suggestions.length) {
      event.preventDefault();
      setOpen(true);
      setActive((index) => (index <= 0 ? suggestions.length - 1 : index - 1));
    } else if (event.key === 'Enter') {
      // Enter in the search must never send the Place form around it.
      event.preventDefault();
      if (listShown) pick(suggestions[Math.max(active, 0)]);
    } else if (event.key === 'Escape' && listShown) {
      event.preventDefault();
      setOpen(false);
    }
  }

  return (
    <div className="map-search">
      <label htmlFor={`${listId}-input`}>Find it on the map</label>
      <div className="map-search-box">
        <input
          id={`${listId}-input`}
          type="search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={listShown}
          aria-controls={listShown ? listId : undefined}
          aria-activedescendant={listShown && active >= 0 ? optionId(active) : undefined}
          autoComplete="off"
          placeholder="A park, a street, a building…"
          value={query}
          onChange={(event) => {
            picked.current = null;
            setQuery(event.target.value);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          onFocus={() => {
            focused.current = true;
            setOpen(true);
          }}
          onBlur={() => {
            focused.current = false;
            setOpen(false);
          }}
        />
        {listShown && (
          <ul id={listId} role="listbox" className="map-search-list" aria-label="Places found">
            {suggestions.map((suggestion, index) => (
              <li
                key={suggestion.id}
                id={optionId(index)}
                role="option"
                aria-selected={index === active}
                // Mouse down would blur the field and close the list before the click lands.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => pick(suggestion)}
              >
                <span className="map-search-name">{suggestion.name}</span>
                <span className="map-search-detail">{suggestion.detail}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="form-hint" aria-live="polite">
        {answer.status === 'searching' && 'Searching…'}
        {answer.status === 'failed' && 'The map search is not answering. Find the place on the map and click it instead.'}
        {answer.status === 'found' && suggestions.length === 0 && 'Nothing found by that name. Find the place on the map and click it.'}
      </p>
      {/* Digitransit's terms ask for this, with the year the data was received. */}
      <p className="form-hint">Search data © Digitransit {new Date().getFullYear()}, © OpenStreetMap contributors</p>
    </div>
  );
}
