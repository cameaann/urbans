import {
  calendarDateText,
  isOutOfSeason,
  outdoorSeasonText,
  pastMeetupsText,
  seasonOf,
  type PastMeetup,
  type Place,
} from '@/lib/place-library';

type TileState = 'yes' | 'no' | 'unknown';

type Tile = {
  icon: string;
  state: TileState;
  /** What the tile says: the fact for yes and no, the attribute's name when not known yet. */
  text: string;
};

function yesNoTile(value: boolean | null, icon: string, name: string, yes: string, no: string): Tile {
  if (value === null) return { icon, state: 'unknown', text: name };
  return { icon, state: value ? 'yes' : 'no', text: value ? yes : no };
}

function tilesFor(place: Place): Tile[] {
  const { indoorOutdoor, rainShelter, seating, toiletOrCafe, transportStop } = place.attributes;
  const season = seasonOf(indoorOutdoor);
  return [
    indoorOutdoor === null
      ? { icon: '🏛️', state: 'unknown', text: 'Indoor or outdoor' }
      : { icon: '🏛️', state: 'yes', text: indoorOutdoor === 'indoor' ? 'Indoor' : 'Outdoor' },
    yesNoTile(rainShelter, '☂️', 'Rain shelter', 'Rain shelter', 'No rain shelter'),
    yesNoTile(seating, '🪑', 'Somewhere to sit', 'Somewhere to sit', 'Nowhere to sit'),
    yesNoTile(toiletOrCafe, '☕', 'Toilet or cafe nearby', 'Toilet or cafe nearby', 'No toilet or cafe nearby'),
    yesNoTile(transportStop, '🚋', 'Transport stop', 'Transport stop nearby', 'No transport stop nearby'),
    // Season is derived from indoor/outdoor (ADR-0007), so it is never "no".
    season === null
      ? { icon: '📅', state: 'unknown', text: 'Season' }
      : { icon: '📅', state: 'yes', text: season === 'all-year' ? 'All year (indoors)' : `${outdoorSeasonText()} only` },
  ];
}

function AttributeTile({ tile }: { tile: Tile }) {
  return (
    <li className={`tile tile-${tile.state}`}>
      {tile.state === 'unknown' && (
        <span className="tile-badge" aria-hidden="true">
          ?
        </span>
      )}
      <span className="tile-icon" aria-hidden="true">
        <span className="tile-emoji">{tile.icon}</span>
      </span>
      {tile.state === 'unknown' ? (
        <>
          <span aria-hidden="true">{tile.text}</span>
          <span className="visually-hidden">{tile.text}: not known yet</span>
        </>
      ) : (
        <span>{tile.text}</span>
      )}
    </li>
  );
}

/** The Place card (prototype variant A): image slot, name, attribute tiles, legend, description. */
export function PlaceCard({ place, today }: { place: Place; today: Date }) {
  return (
    <article className="place-card">
      <div className="place-image place-image-empty">
        <span className="place-image-icon" aria-hidden="true">
          📷
        </span>
        <span>No image yet</span>
      </div>

      <h1>{place.name}</h1>

      {isOutOfSeason(place.attributes.indoorOutdoor, today) && (
        <p className="season-note">Out of season now — outdoor meetups run {outdoorSeasonText()}.</p>
      )}

      <ul className="tiles" aria-label="Place attributes">
        {tilesFor(place).map((tile) => (
          <AttributeTile key={tile.icon} tile={tile} />
        ))}
      </ul>
      <p className="legend">
        <span className="legend-yes">yes</span>
        <span className="legend-no">no</span>
        <span className="legend-unknown">not known yet</span>
      </p>

      {place.description && <p className="description">{place.description}</p>}

      <PastMeetups pastMeetups={place.pastMeetups} />
    </article>
  );
}

/** The club's history at the Place: how many times, when last, and every date. */
function PastMeetups({ pastMeetups }: { pastMeetups: PastMeetup[] }) {
  return (
    <section className="past-meetups" aria-labelledby="past-meetups-heading">
      <h2 id="past-meetups-heading">Past meetups</h2>
      {/* The library gives them newest first. */}
      <p>{pastMeetupsText(pastMeetups.length, pastMeetups[0]?.date ?? null)}</p>
      {pastMeetups.length > 0 && (
        <ul aria-label="Past meetups">
          {pastMeetups.map((meetup) => {
            const date = <time dateTime={meetup.date}>{calendarDateText(meetup.date)}</time>;
            return (
              <li key={meetup.date}>
                {meetup.instagramUrl ? (
                  <a href={meetup.instagramUrl} target="_blank" rel="noopener noreferrer">
                    {date} on Instagram
                  </a>
                ) : (
                  date
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
